import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCanonIndex,
  buildHash,
  getNextChapter,
  getPrevChapter,
  parseHash,
} from '../src/data/canon';
import {
  parseLiteralQuery,
  renderHighlightedRanges,
  runSearch,
} from '../src/search/engine';
import { parseReference } from '../src/search/reference';
import type { CanonData, SearchOptions } from '../src/types';

const canonPath = resolve(__dirname, '../public/canon.json');
const rawCanon = JSON.parse(readFileSync(canonPath, 'utf-8')) as CanonData;
const index = buildCanonIndex(rawCanon);

function makeOpts(overrides: Partial<SearchOptions> = {}): SearchOptions {
  return {
    query: '',
    regex: false,
    caseSensitive: false,
    wholeWord: false,
    volumes: new Set(),
    bookFilter: null,
    ...overrides,
  };
}

describe('Canon integrity & navigation', () => {
  it('loads all 5 Standard Works and 41,995 verses', () => {
    expect(index.canon.volumes).toHaveLength(5);
    expect(index.canon.books).toHaveLength(87);
    expect(index.verses).toHaveLength(41995);
  });

  it('navigates across chapter and book boundaries cleanly', () => {
    const first = { bookIdx: 0, chapterIdx: 0 };
    expect(getPrevChapter(index, first)).toBeNull();

    const nextFromGen50 = getNextChapter(index, { bookIdx: 0, chapterIdx: 49 });
    expect(nextFromGen50).toEqual({ bookIdx: 1, chapterIdx: 0 });

    const prevFromEx1 = getPrevChapter(index, { bookIdx: 1, chapterIdx: 0 });
    expect(prevFromEx1).toEqual({ bookIdx: 0, chapterIdx: 49 });
  });

  it('round-trips URL hashes for chapters and verses', () => {
    const nephiIdx = index.bookIdToIdx.get('1-ne')!;
    const loc = { bookIdx: nephiIdx, chapterIdx: 2, verseNum: 7 };
    const hash = buildHash(index, loc);
    expect(hash).toBe('#/1-ne/3/7');
    expect(parseHash(index, hash)).toEqual(loc);
  });
});

describe('Reference parser', () => {
  it('parses common abbreviations and full names', () => {
    const r1 = parseReference(index, '1 ne 3:7');
    expect(r1?.label).toBe('1 Nephi 3:7');
    expect(r1?.verseNum).toBe(7);

    const r2 = parseReference(index, 'D&C 88:11');
    expect(r2?.label).toBe('D&C 88:11');
    expect(r2?.chapterIdx).toBe(87);
    expect(r2?.verseNum).toBe(11);

    const r3 = parseReference(index, 'Moroni 10:4-5');
    expect(r3?.label).toBe('Moroni 10:4');

    const r4 = parseReference(index, 'Enos 4');
    expect(r4?.label).toBe('Enos 1:4');
    expect(r4?.verseNum).toBe(4);

    const r5 = parseReference(index, 'a of f 1:13');
    expect(r5?.label).toBe('Articles of Faith 1:13');

    expect(parseReference(index, 'not a book 99:99')).toBeNull();
  });
});

describe('Search engine (literal & regex)', () => {
  it('parses quoted phrases and exclusions', () => {
    const parsed = parseLiteralQuery('"light and truth" spirit -darkness');
    expect(parsed.include).toEqual(['light and truth', 'spirit']);
    expect(parsed.exclude).toEqual(['darkness']);
  });

  it('finds exact phrases and computes per-book frequencies', () => {
    const res = runSearch(index, makeOpts({ query: '"light and truth"' }));
    expect(res.valid).toBe(true);
    expect(res.totalVerses).toBeGreaterThan(0);
    expect(res.bookFreqs).toHaveLength(87);
    const dcIdx = index.bookIdToIdx.get('dc')!;
    expect(res.bookFreqs[dcIdx].matches).toBeGreaterThan(0);
    expect(res.bookFreqs[dcIdx].per1k).toBeGreaterThan(0);
  });

  it('supports full regular expression search across the canon', () => {
    const res = runSearch(
      index,
      makeOpts({ query: '^And it came to pass', regex: true, caseSensitive: true }),
    );
    expect(res.valid).toBe(true);
    expect(res.totalVerses).toBeGreaterThan(500);
    expect(res.elapsedMs).toBeLessThan(1000);
  });

  it('handles invalid regex gracefully without throwing', () => {
    const res = runSearch(index, makeOpts({ query: '(light|', regex: true }));
    expect(res.valid).toBe(false);
    expect(res.error).toBeTruthy();
    expect(res.hits).toHaveLength(0);
  });

  it('guards against zero-length regex loops', () => {
    const res = runSearch(index, makeOpts({ query: 'a*', regex: true, volumes: new Set([4]) }));
    expect(res.valid).toBe(true);
  });

  it('filters hits by volume and book while keeping canon frequencies intact', () => {
    const bomOnly = runSearch(
      index,
      makeOpts({ query: 'nephi', wholeWord: true, volumes: new Set([2]) }),
    );
    expect(bomOnly.hits.every((h) => h.verse.volIdx === 2)).toBe(true);
    expect(bomOnly.totalVerses).toBeGreaterThan(50);

    const firstNeIdx = index.bookIdToIdx.get('1-ne')!;
    const filtered = runSearch(
      index,
      makeOpts({ query: 'nephi', wholeWord: true, bookFilter: firstNeIdx }),
    );
    expect(filtered.hits.every((h) => h.verse.bookIdx === firstNeIdx)).toBe(true);
    // Margin frequency still tracks 2 Nephi too
    const secondNeIdx = index.bookIdToIdx.get('2-ne')!;
    expect(filtered.bookFreqs[secondNeIdx].matches).toBeGreaterThan(0);
  });

  it('escapes HTML safely when rendering highlights', () => {
    const html = renderHighlightedRanges('<script>light</script>', [{ start: 8, end: 13 }]);
    expect(html).toBe('&lt;script&gt;<mark class="hl">light</mark>&lt;/script&gt;');
  });
});
