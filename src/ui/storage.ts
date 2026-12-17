import type { LocationRef, ReaderPrefs, ThemeMode } from '../types';

const THEME_KEY = 'light_reader_theme';
const PREFS_KEY = 'light_reader_prefs_v1';
const LOC_KEY = 'light_reader_loc_v1';

export function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export function loadPrefs(): ReaderPrefs {
  const defaults: ReaderPrefs = {
    theme: getInitialTheme(),
    fontSize: 'md',
    fontFamily: 'serif',
    layout: 'verses',
    chartMetric: 'count',
    sidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1080 : true,
  };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ReaderPrefs>;
    return {
      ...defaults,
      ...parsed,
      theme: getInitialTheme(),
    };
  } catch {
    return defaults;
  }
}

export function savePrefs(prefs: ReaderPrefs): void {
  try {
    localStorage.setItem(THEME_KEY, prefs.theme);
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadLastLocation(): LocationRef | null {
  try {
    const raw = localStorage.getItem(LOC_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocationRef>;
    if (typeof parsed.bookIdx === 'number' && typeof parsed.chapterIdx === 'number') {
      return { bookIdx: parsed.bookIdx, chapterIdx: parsed.chapterIdx };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveLastLocation(loc: LocationRef): void {
  try {
    localStorage.setItem(LOC_KEY, JSON.stringify({ bookIdx: loc.bookIdx, chapterIdx: loc.chapterIdx }));
  } catch {
    // ignore
  }
}
