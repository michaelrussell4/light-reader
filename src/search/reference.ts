import type { CanonIndex, LocationRef } from '../types';

const BOOK_ALIASES: Record<string, string[]> = {
  gen: ['gen', 'ge', 'gn', 'genesis'],
  exod: ['ex', 'exo', 'exod', 'exodus'],
  lev: ['lev', 'le', 'lv', 'leviticus'],
  num: ['num', 'nu', 'nm', 'nb', 'numbers'],
  deut: ['deut', 'deu', 'dt', 'deuteronomy'],
  josh: ['josh', 'jos', 'jsh', 'joshua'],
  judg: ['judg', 'jdg', 'jg', 'judges'],
  ruth: ['ruth', 'rth', 'ru'],
  '1-sam': ['1 sam', '1sam', '1sa', '1 samuel', 'first samuel'],
  '2-sam': ['2 sam', '2sam', '2sa', '2 samuel', 'second samuel'],
  '1-kgs': ['1 kgs', '1kgs', '1ki', '1 kings', '1 king'],
  '2-kgs': ['2 kgs', '2kgs', '2ki', '2 kings', '2 king'],
  '1-chr': ['1 chr', '1chr', '1ch', '1 chron', '1 chronicles'],
  '2-chr': ['2 chr', '2chr', '2ch', '2 chron', '2 chronicles'],
  ezra: ['ezra', 'ezr'],
  neh: ['neh', 'ne', 'nehemiah'],
  esth: ['esth', 'est', 'esther'],
  job: ['job', 'jb'],
  ps: ['ps', 'psa', 'psm', 'psalm', 'psalms'],
  prov: ['prov', 'pro', 'pr', 'proverbs'],
  eccl: ['eccl', 'ecc', 'ec', 'ecclesiastes'],
  song: ['song', 'sos', 'so', 'song of solomon', 'solomons song', 'canticles'],
  isa: ['isa', 'is', 'isaiah'],
  jer: ['jer', 'je', 'jr', 'jeremiah'],
  lam: ['lam', 'la', 'lamentations'],
  ezek: ['ezek', 'eze', 'ezk', 'ezekiel'],
  dan: ['dan', 'da', 'dn', 'daniel'],
  hosea: ['hos', 'hosea'],
  joel: ['joel', 'jl'],
  amos: ['amos', 'am'],
  obad: ['obad', 'ob', 'obadiah'],
  jonah: ['jonah', 'jon', 'jnh'],
  micah: ['mic', 'micah'],
  nahum: ['nah', 'na', 'nahum'],
  hab: ['hab', 'habakkuk'],
  zeph: ['zeph', 'zep', 'zephaniah'],
  hag: ['hag', 'haggai'],
  zech: ['zech', 'zec', 'zechariah'],
  mal: ['mal', 'malachi'],
  matt: ['matt', 'mat', 'mt', 'matthew'],
  mark: ['mark', 'mrk', 'mk'],
  luke: ['luke', 'luk', 'lk'],
  john: ['john', 'jhn', 'jn'],
  acts: ['acts', 'act', 'ac'],
  rom: ['rom', 'ro', 'rm', 'romans'],
  '1-cor': ['1 cor', '1cor', '1co', '1 corinthians'],
  '2-cor': ['2 cor', '2cor', '2co', '2 corinthians'],
  gal: ['gal', 'ga', 'galatians'],
  eph: ['eph', 'ephesians'],
  philip: ['phil', 'php', 'philip', 'philippians'],
  col: ['col', 'colossians'],
  '1-thes': ['1 thes', '1thes', '1th', '1 thess', '1 thessalonians'],
  '2-thes': ['2 thes', '2thes', '2th', '2 thess', '2 thessalonians'],
  '1-tim': ['1 tim', '1tim', '1ti', '1 timothy'],
  '2-tim': ['2 tim', '2tim', '2ti', '2 timothy'],
  titus: ['titus', 'tit'],
  philem: ['philem', 'phm', 'philemon'],
  heb: ['heb', 'hebrews'],
  james: ['james', 'jas', 'jm'],
  '1-pet': ['1 pet', '1pet', '1pe', '1pt', '1 peter'],
  '2-pet': ['2 pet', '2pet', '2pe', '2pt', '2 peter'],
  '1-jn': ['1 jn', '1jn', '1 john', '1john'],
  '2-jn': ['2 jn', '2jn', '2 john', '2john'],
  '3-jn': ['3 jn', '3jn', '3 john', '3john'],
  jude: ['jude', 'jud'],
  rev: ['rev', 're', 'revelation', 'revelations'],
  '1-ne': ['1 ne', '1ne', '1 nephi', '1nephi', 'first nephi'],
  '2-ne': ['2 ne', '2ne', '2 nephi', '2nephi', 'second nephi'],
  jacob: ['jacob', 'jac'],
  enos: ['enos'],
  jarom: ['jarom', 'jar'],
  omni: ['omni'],
  'w-of-m': ['w of m', 'wofm', 'wom', 'words of mormon'],
  mosiah: ['mosiah', 'mos'],
  alma: ['alma', 'al'],
  hel: ['hel', 'helaman'],
  '3-ne': ['3 ne', '3ne', '3 nephi', '3nephi', 'third nephi'],
  '4-ne': ['4 ne', '4ne', '4 nephi', '4nephi', 'fourth nephi'],
  morm: ['morm', 'mormon'],
  ether: ['ether', 'eth'],
  moro: ['moro', 'moroni'],
  dc: ['d&c', 'dc', 'd & c', 'doctrine and covenants', 'doctrine & covenants', 'sec', 'section'],
  moses: ['moses'],
  abr: ['abr', 'abraham'],
  'js-m': ['js-m', 'jsm', 'js m', 'joseph smith matthew', 'joseph smith—matthew'],
  'js-h': ['js-h', 'jsh', 'js h', 'joseph smith history', 'joseph smith—history'],
  'a-of-f': ['a of f', 'aoff', 'aof', 'articles of faith', 'article of faith'],
};

function normalizeBookToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[—–]/g, ' ')
    .replace(/[.']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ParsedReference extends LocationRef {
  label: string;
}

/**
 * Attempts to parse a scripture reference like "1 ne 3:7", "D&C 88:11",
 * "Moroni 10:4-5", "Gen 1", "A of F 1:13", or "Enos 4".
 */
export function parseReference(index: CanonIndex, rawInput: string): ParsedReference | null {
  const input = rawInput.trim();
  if (!input || input.length > 60) return null;

  // Match: <book part> <chapter>[:<verse>[-<endVerse>]]
  const match = input.match(/^(.+?)\s+(\d+)(?:\s*[:.,\s]\s*(\d+)(?:\s*[-–—]\s*\d+)?)?$/);
  if (!match) return null;

  const bookQuery = normalizeBookToken(match[1]);
  const num1 = parseInt(match[2], 10);
  const num2 = match[3] ? parseInt(match[3], 10) : undefined;
  if (!bookQuery || Number.isNaN(num1) || num1 < 1) return null;

  // Find matching book
  let matchedBookIdx: number | null = null;

  // 1. Exact alias or book name match
  for (let i = 0; i < index.canon.books.length; i++) {
    const book = index.canon.books[i];
    const normName = normalizeBookToken(book.name);
    const normShort = normalizeBookToken(book.short);
    const aliases = BOOK_ALIASES[book.id] ?? [];
    if (
      bookQuery === normName ||
      bookQuery === normShort ||
      bookQuery === book.id ||
      aliases.includes(bookQuery)
    ) {
      matchedBookIdx = i;
      break;
    }
  }

  // 2. Prefix match (at least 3 chars) if unique
  if (matchedBookIdx === null && bookQuery.length >= 3) {
    const candidates: number[] = [];
    for (let i = 0; i < index.canon.books.length; i++) {
      const book = index.canon.books[i];
      const normName = normalizeBookToken(book.name);
      if (normName.startsWith(bookQuery)) {
        candidates.push(i);
      }
    }
    if (candidates.length === 1) {
      matchedBookIdx = candidates[0];
    }
  }

  if (matchedBookIdx === null) return null;

  const book = index.canon.books[matchedBookIdx];

  // Single-chapter book convenience (e.g., "Enos 4" -> Enos 1:4, "Jude 3" -> Jude 1:3)
  let chapterNum = num1;
  let verseNum = num2;
  if (book.c.length === 1 && verseNum === undefined && num1 > 1) {
    chapterNum = 1;
    verseNum = num1;
  }

  const chapterIdx = index.chapterNumMaps[matchedBookIdx].get(chapterNum);
  if (chapterIdx === undefined) return null;

  const ch = book.c[chapterIdx];
  if (verseNum !== undefined && (verseNum < 1 || verseNum > ch.v.length)) {
    return null;
  }

  const bookLabel = book.id === 'dc' ? 'D&C' : book.name;
  const label = verseNum ? `${bookLabel} ${chapterNum}:${verseNum}` : `${bookLabel} ${chapterNum}`;

  return {
    bookIdx: matchedBookIdx,
    chapterIdx,
    verseNum,
    label,
  };
}
