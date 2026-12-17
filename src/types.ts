export type VolumeId = 'ot' | 'nt' | 'bom' | 'dc' | 'pgp';

export interface VolumeMeta {
  id: VolumeId;
  name: string;
  short: string;
  bookStart: number;
  bookCount: number;
}

export interface ChapterData {
  /** 1-based chapter or section number */
  n: number;
  /** Optional chapter heading / psalm superscription / D&C signature */
  h?: string;
  /** Verse texts (0-indexed; verse number = index + 1) */
  v: string[];
}

export interface BookData {
  id: string;
  vol: number;
  name: string;
  short: string;
  full?: string;
  intro?: string;
  /** Total word count in this book */
  w: number;
  c: ChapterData[];
}

export interface CanonStats {
  volumes: number;
  books: number;
  chapters: number;
  verses: number;
  words: number;
}

export interface CanonData {
  version: number;
  stats: CanonStats;
  volumes: VolumeMeta[];
  books: BookData[];
}

export interface FlatVerse {
  /** Global sequential index 0..41994 */
  id: number;
  volIdx: number;
  bookIdx: number;
  chapterIdx: number;
  chapterNum: number;
  verseNum: number;
  text: string;
  /** Cached lowercase text for ultra-fast case-insensitive literal search */
  lower: string;
}

export interface CanonIndex {
  canon: CanonData;
  verses: FlatVerse[];
  bookIdToIdx: Map<string, number>;
  /** Chapter lookup: bookIdx -> chapterNum -> chapterIdx */
  chapterNumMaps: Map<number, number>[];
}

export interface LocationRef {
  bookIdx: number;
  chapterIdx: number;
  verseNum?: number;
}

export interface SearchOptions {
  query: string;
  regex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
  /** Empty set = all volumes */
  volumes: Set<number>;
  /** Optional single-book filter (e.g. clicking a bar in the margin chart) */
  bookFilter: number | null;
}

export interface MatchRange {
  start: number;
  end: number;
}

export interface SearchHit {
  verse: FlatVerse;
  matchCount: number;
  ranges: MatchRange[];
}

export interface BookFrequency {
  bookIdx: number;
  volIdx: number;
  name: string;
  short: string;
  matches: number;
  verses: number;
  words: number;
  /** Matches per 1,000 words */
  per1k: number;
}

export interface SearchResult {
  query: string;
  valid: boolean;
  error: string | null;
  elapsedMs: number;
  totalMatches: number;
  totalVerses: number;
  hits: SearchHit[];
  /** Always length = canon.books.length (87) for the margin chart */
  bookFreqs: BookFrequency[];
  volumeMatches: number[];
  maxBookMatches: number;
  maxBookPer1k: number;
  /** Compiled regex for highlighting matches inside the active chapter */
  highlightRegex: RegExp | null;
}

export type ThemeMode = 'light' | 'dark';
export type FontSize = 'sm' | 'md' | 'lg';
export type FontFamily = 'serif' | 'sans';
export type ReadingLayout = 'verses' | 'prose';
export type ChartMetric = 'count' | 'density';

export interface ReaderPrefs {
  theme: ThemeMode;
  fontSize: FontSize;
  fontFamily: FontFamily;
  layout: ReadingLayout;
  chartMetric: ChartMetric;
  sidebarOpen: boolean;
}
