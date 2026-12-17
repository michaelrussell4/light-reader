import type { CanonData, CanonIndex, FlatVerse, LocationRef } from '../types';

export function buildCanonIndex(canon: CanonData): CanonIndex {
  const verses: FlatVerse[] = [];
  const bookIdToIdx = new Map<string, number>();
  const chapterNumMaps: Map<number, number>[] = [];

  let globalId = 0;
  for (let bIdx = 0; bIdx < canon.books.length; bIdx++) {
    const book = canon.books[bIdx];
    bookIdToIdx.set(book.id, bIdx);
    const chMap = new Map<number, number>();
    chapterNumMaps.push(chMap);

    for (let cIdx = 0; cIdx < book.c.length; cIdx++) {
      const ch = book.c[cIdx];
      chMap.set(ch.n, cIdx);
      for (let vIdx = 0; vIdx < ch.v.length; vIdx++) {
        const text = ch.v[vIdx];
        verses.push({
          id: globalId++,
          volIdx: book.vol,
          bookIdx: bIdx,
          chapterIdx: cIdx,
          chapterNum: ch.n,
          verseNum: vIdx + 1,
          text,
          lower: text.toLowerCase(),
        });
      }
    }
  }

  return { canon, verses, bookIdToIdx, chapterNumMaps };
}

export async function loadCanon(): Promise<CanonIndex> {
  const url = `${import.meta.env.BASE_URL}canon.json`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to load canon data (${resp.status})`);
  }
  const canon = (await resp.json()) as CanonData;
  return buildCanonIndex(canon);
}

export function formatChapterLabel(index: CanonIndex, bookIdx: number, chapterIdx: number): string {
  const book = index.canon.books[bookIdx];
  const ch = book.c[chapterIdx];
  if (book.id === 'dc') {
    return `Section ${ch.n}`;
  }
  if (book.c.length === 1) {
    return book.name;
  }
  return `${book.name} ${ch.n}`;
}

export function formatVerseRef(
  index: CanonIndex,
  bookIdx: number,
  chapterNum: number,
  verseNum: number,
  short = false,
): string {
  const book = index.canon.books[bookIdx];
  const label = short ? book.short : book.id === 'dc' ? 'D&C' : book.name;
  return `${label} ${chapterNum}:${verseNum}`;
}

export function getPrevChapter(index: CanonIndex, loc: LocationRef): LocationRef | null {
  if (loc.chapterIdx > 0) {
    return { bookIdx: loc.bookIdx, chapterIdx: loc.chapterIdx - 1 };
  }
  if (loc.bookIdx > 0) {
    const prevBookIdx = loc.bookIdx - 1;
    const prevBook = index.canon.books[prevBookIdx];
    return { bookIdx: prevBookIdx, chapterIdx: prevBook.c.length - 1 };
  }
  return null;
}

export function getNextChapter(index: CanonIndex, loc: LocationRef): LocationRef | null {
  const book = index.canon.books[loc.bookIdx];
  if (loc.chapterIdx + 1 < book.c.length) {
    return { bookIdx: loc.bookIdx, chapterIdx: loc.chapterIdx + 1 };
  }
  if (loc.bookIdx + 1 < index.canon.books.length) {
    return { bookIdx: loc.bookIdx + 1, chapterIdx: 0 };
  }
  return null;
}

export function buildHash(index: CanonIndex, loc: LocationRef): string {
  const book = index.canon.books[loc.bookIdx];
  const ch = book.c[loc.chapterIdx];
  if (loc.verseNum && loc.verseNum >= 1 && loc.verseNum <= ch.v.length) {
    return `#/${book.id}/${ch.n}/${loc.verseNum}`;
  }
  return `#/${book.id}/${ch.n}`;
}

export function parseHash(index: CanonIndex, hash: string): LocationRef | null {
  const clean = hash.replace(/^#\/?/, '').trim();
  if (!clean) return null;
  const parts = clean.split('/').filter(Boolean);
  if (parts.length < 1) return null;

  const bookIdx = index.bookIdToIdx.get(parts[0].toLowerCase());
  if (bookIdx === undefined) return null;

  const book = index.canon.books[bookIdx];
  const chNum = parts[1] ? parseInt(parts[1], 10) : book.c[0].n;
  const chapterIdx = index.chapterNumMaps[bookIdx].get(chNum);
  if (chapterIdx === undefined) {
    return { bookIdx, chapterIdx: 0 };
  }

  const verseNum = parts[2] ? parseInt(parts[2], 10) : undefined;
  const maxVerse = book.c[chapterIdx].v.length;
  return {
    bookIdx,
    chapterIdx,
    verseNum: verseNum && verseNum >= 1 && verseNum <= maxVerse ? verseNum : undefined,
  };
}
