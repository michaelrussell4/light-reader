import type {
  BookFrequency,
  CanonIndex,
  MatchRange,
  SearchHit,
  SearchOptions,
  SearchResult,
} from '../types';

export function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface ParsedLiteralQuery {
  include: string[];
  exclude: string[];
}

/**
 * Parses a non-regex query supporting:
 * - "exact phrases"
 * - -excluded terms
 * - multiple space-separated AND terms
 */
export function parseLiteralQuery(raw: string): ParsedLiteralQuery {
  const include: string[] = [];
  const exclude: string[] = [];
  const tokenRe = /(-?)"([^"]+)"|(-?)(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(raw)) !== null) {
    if (m[2] !== undefined) {
      const neg = m[1] === '-';
      const phrase = m[2].trim();
      if (phrase) (neg ? exclude : include).push(phrase);
    } else if (m[4] !== undefined) {
      const neg = m[3] === '-';
      const word = m[4].trim();
      if (word) (neg ? exclude : include).push(word);
    }
  }
  return { include, exclude };
}

function buildTermRegex(term: string, caseSensitive: boolean, wholeWord: boolean): RegExp {
  const escaped = escapeRegExp(term);
  const pattern = wholeWord ? `\\b${escaped}\\b` : escaped;
  return new RegExp(pattern, caseSensitive ? 'g' : 'gi');
}

function collectRanges(text: string, re: RegExp): MatchRange[] {
  const ranges: MatchRange[] = [];
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  let guard = 0;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++;
      if (++guard > 500) break;
      continue;
    }
    ranges.push({ start: m.index, end: m.index + m[0].length });
    if (ranges.length >= 200) break;
  }
  return ranges;
}

function mergeRanges(ranges: MatchRange[]): MatchRange[] {
  if (ranges.length <= 1) return ranges;
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: MatchRange[] = [ranges[0]];
  for (let i = 1; i < ranges.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = ranges[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

export function emptySearchResult(index: CanonIndex, query = '', error: string | null = null): SearchResult {
  const bookFreqs: BookFrequency[] = index.canon.books.map((b, i) => ({
    bookIdx: i,
    volIdx: b.vol,
    name: b.name,
    short: b.short,
    matches: 0,
    verses: 0,
    words: b.w,
    per1k: 0,
  }));
  return {
    query,
    valid: error === null,
    error,
    elapsedMs: 0,
    totalMatches: 0,
    totalVerses: 0,
    hits: [],
    bookFreqs,
    volumeMatches: index.canon.volumes.map(() => 0),
    maxBookMatches: 0,
    maxBookPer1k: 0,
    highlightRegex: null,
  };
}

export function runSearch(index: CanonIndex, opts: SearchOptions): SearchResult {
  const trimmed = opts.query.trim();
  if (!trimmed) {
    return emptySearchResult(index);
  }

  const t0 = performance.now();
  const books = index.canon.books;
  const bookMatches = new Int32Array(books.length);
  const bookVerses = new Int32Array(books.length);
  const volumeMatches = new Int32Array(index.canon.volumes.length);

  let regexMatcher: RegExp | null = null;
  let highlightRegex: RegExp | null = null;
  let literalIncludeRes: RegExp[] = [];
  let literalIncludeLower: string[] = [];
  let literalExcludeRes: RegExp[] = [];
  let literalExcludeLower: string[] = [];

  if (opts.regex) {
    try {
      const pattern = opts.wholeWord ? `\\b(?:${trimmed})\\b` : trimmed;
      const flags = opts.caseSensitive ? 'g' : 'gi';
      regexMatcher = new RegExp(pattern, flags);
      highlightRegex = new RegExp(pattern, flags);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid regular expression';
      return emptySearchResult(index, trimmed, msg);
    }
  } else {
    const parsed = parseLiteralQuery(trimmed);
    if (parsed.include.length === 0) {
      return emptySearchResult(index, trimmed);
    }
    literalIncludeRes = parsed.include.map((t) =>
      buildTermRegex(t, opts.caseSensitive, opts.wholeWord),
    );
    literalExcludeRes = parsed.exclude.map((t) =>
      buildTermRegex(t, opts.caseSensitive, opts.wholeWord),
    );
    if (!opts.caseSensitive && !opts.wholeWord) {
      literalIncludeLower = parsed.include.map((t) => t.toLowerCase());
      literalExcludeLower = parsed.exclude.map((t) => t.toLowerCase());
    }
    // Combined highlight regex for chapter view
    const union = parsed.include
      .map((t) => (opts.wholeWord ? `\\b${escapeRegExp(t)}\\b` : escapeRegExp(t)))
      .join('|');
    highlightRegex = new RegExp(union, opts.caseSensitive ? 'g' : 'gi');
  }

  const hits: SearchHit[] = [];
  let totalMatches = 0;
  let totalVerses = 0;

  const hasVolFilter = opts.volumes.size > 0;
  const bookFilter = opts.bookFilter;
  const verses = index.verses;

  for (let i = 0; i < verses.length; i++) {
    const v = verses[i];
    if (hasVolFilter && !opts.volumes.has(v.volIdx)) continue;

    let ranges: MatchRange[] | null = null;

    if (regexMatcher) {
      ranges = collectRanges(v.text, regexMatcher);
      if (ranges.length === 0) continue;
    } else {
      // Fast pre-check when case-insensitive & not whole-word
      if (literalIncludeLower.length > 0) {
        let ok = true;
        for (let k = 0; k < literalIncludeLower.length; k++) {
          if (v.lower.indexOf(literalIncludeLower[k]) === -1) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        for (let k = 0; k < literalExcludeLower.length; k++) {
          if (v.lower.indexOf(literalExcludeLower[k]) !== -1) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
      } else {
        let ok = true;
        for (let k = 0; k < literalExcludeRes.length; k++) {
          literalExcludeRes[k].lastIndex = 0;
          if (literalExcludeRes[k].test(v.text)) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
      }

      const combined: MatchRange[] = [];
      let allMatched = true;
      for (let k = 0; k < literalIncludeRes.length; k++) {
        const termRanges = collectRanges(v.text, literalIncludeRes[k]);
        if (termRanges.length === 0) {
          allMatched = false;
          break;
        }
        for (let r = 0; r < termRanges.length; r++) {
          combined.push(termRanges[r]);
        }
      }
      if (!allMatched) continue;
      ranges = mergeRanges(combined);
    }

    const matchCount = ranges.length;
    // Always record into full canon frequency distribution (for the margin bar chart)
    bookMatches[v.bookIdx] += matchCount;
    bookVerses[v.bookIdx] += 1;
    volumeMatches[v.volIdx] += matchCount;

    // Apply optional single-book filter only to the displayed hit list
    if (bookFilter !== null && v.bookIdx !== bookFilter) continue;

    totalMatches += matchCount;
    totalVerses += 1;
    hits.push({ verse: v, matchCount, ranges });
  }

  let maxBookMatches = 0;
  let maxBookPer1k = 0;
  const bookFreqs: BookFrequency[] = books.map((b, i) => {
    const matches = bookMatches[i];
    const per1k = b.w > 0 ? (matches / b.w) * 1000 : 0;
    if (matches > maxBookMatches) maxBookMatches = matches;
    if (per1k > maxBookPer1k) maxBookPer1k = per1k;
    return {
      bookIdx: i,
      volIdx: b.vol,
      name: b.name,
      short: b.short,
      matches,
      verses: bookVerses[i],
      words: b.w,
      per1k,
    };
  });

  const elapsedMs = Math.max(0.1, performance.now() - t0);

  return {
    query: trimmed,
    valid: true,
    error: null,
    elapsedMs,
    totalMatches,
    totalVerses,
    hits,
    bookFreqs,
    volumeMatches: Array.from(volumeMatches),
    maxBookMatches,
    maxBookPer1k,
    highlightRegex,
  };
}

/**
 * Safely renders a text string into HTML with <mark class="hl"> around ranges.
 */
export function renderHighlightedRanges(text: string, ranges: MatchRange[]): string {
  if (!ranges.length) return escapeHtml(text);
  let out = '';
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) {
      out += escapeHtml(text.slice(cursor, r.start));
    }
    out += `<mark class="hl">${escapeHtml(text.slice(r.start, r.end))}</mark>`;
    cursor = r.end;
  }
  if (cursor < text.length) {
    out += escapeHtml(text.slice(cursor));
  }
  return out;
}

/**
 * Safely renders a text string into HTML with <mark class="hl"> around regex matches.
 */
export function renderHighlightedRegex(text: string, re: RegExp | null): string {
  if (!re) return escapeHtml(text);
  const ranges = collectRanges(text, re);
  if (!ranges.length) return escapeHtml(text);
  return renderHighlightedRanges(text, mergeRanges(ranges));
}
