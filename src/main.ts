import './styles.css';
import {
  buildHash,
  formatChapterLabel,
  formatVerseRef,
  getNextChapter,
  getPrevChapter,
  loadCanon,
  parseHash,
} from './data/canon';
import {
  escapeHtml,
  renderHighlightedRanges,
  renderHighlightedRegex,
  runSearch,
} from './search/engine';
import { parseReference } from './search/reference';
import type { CanonIndex, LocationRef, ReaderPrefs, SearchOptions, SearchResult } from './types';
import { renderMarginChart, renderMobileFrequencyStrip } from './ui/marginChart';
import { loadLastLocation, loadPrefs, saveLastLocation, savePrefs } from './ui/storage';

const RESULTS_PAGE_SIZE = 80;

const ICON_MENU = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>`;
const ICON_SEARCH = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>`;
const ICON_SUN = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>`;
const ICON_MOON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
const ICON_TYPE = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4M6 20L11 4h2l5 16M16 20h4M8.5 14h7"/></svg>`;

class LightReaderApp {
  private root: HTMLElement;
  private index!: CanonIndex;
  private prefs: ReaderPrefs = loadPrefs();

  private loc: LocationRef = { bookIdx: 66, chapterIdx: 0 }; // Default: 1 Nephi 1
  private activeVolTab = 2; // BoM
  private expandedBookIdx: number | null = 66;
  private selectedVerse: number | null = null;
  private settingsOpen = false;

  private searchOpts: SearchOptions = {
    query: '',
    regex: false,
    caseSensitive: false,
    wholeWord: false,
    volumes: new Set(),
    bookFilter: null,
  };
  private searchResult: SearchResult | null = null;
  private showSearchView = false;
  private visibleHits = RESULTS_PAGE_SIZE;
  private searchTimer: number | null = null;
  private toastTimer: number | null = null;

  // DOM refs
  private searchInput!: HTMLInputElement;
  private searchBox!: HTMLElement;
  private crumbBtn!: HTMLButtonElement;
  private sidebarEl!: HTMLElement;
  private backdropEl!: HTMLElement;
  private volTabsEl!: HTMLElement;
  private bookListEl!: HTMLElement;
  private mainStageEl!: HTMLElement;
  private marginAsideEl!: HTMLElement;
  private popoverEl!: HTMLElement;
  private themeBtn!: HTMLButtonElement;
  private menuBtn!: HTMLButtonElement;
  private toastEl!: HTMLElement;
  private flagRegexBtn!: HTMLButtonElement;
  private flagCaseBtn!: HTMLButtonElement;
  private flagWordBtn!: HTMLButtonElement;
  private clearBtn!: HTMLButtonElement;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  async init(): Promise<void> {
    this.applyTheme();
    this.root.innerHTML = `
      <div class="loading-screen">
        <div class="spinner"></div>
        <div>Loading Standard Works…</div>
      </div>
    `;

    try {
      this.index = await loadCanon();
    } catch (err) {
      this.root.innerHTML = `
        <div class="loading-screen">
          <div>Could not load scripture canon.</div>
          <small>${escapeHtml(err instanceof Error ? err.message : String(err))}</small>
        </div>
      `;
      return;
    }

    // Resolve initial location from URL hash or localStorage or default (1 Nephi 1)
    const fromHash = parseHash(this.index, window.location.hash);
    const fromStorage = loadLastLocation();
    if (fromHash) {
      this.loc = fromHash;
    } else if (
      fromStorage &&
      fromStorage.bookIdx >= 0 &&
      fromStorage.bookIdx < this.index.canon.books.length &&
      fromStorage.chapterIdx >= 0 &&
      fromStorage.chapterIdx < this.index.canon.books[fromStorage.bookIdx].c.length
    ) {
      this.loc = fromStorage;
    } else {
      // 1 Nephi 1 (or Genesis 1 if not found)
      const nephiIdx = this.index.bookIdToIdx.get('1-ne') ?? 0;
      this.loc = { bookIdx: nephiIdx, chapterIdx: 0 };
    }

    const currentBook = this.index.canon.books[this.loc.bookIdx];
    this.activeVolTab = currentBook.vol;
    this.expandedBookIdx = this.loc.bookIdx;
    this.selectedVerse = this.loc.verseNum ?? null;

    this.buildShell();
    this.bindGlobalEvents();
    this.renderAll();

    if (this.loc.verseNum) {
      requestAnimationFrame(() => this.scrollToVerse(this.loc.verseNum!));
    }
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="shell">
        <header class="topbar">
          <div class="topbar-left">
            <button type="button" class="icon-btn" id="menu-toggle" aria-label="Toggle books sidebar" title="Books (B)">
              ${ICON_MENU}
            </button>
            <button type="button" class="brand" id="brand-btn" title="Back to reader">
              <span class="brand-mark" aria-hidden="true">✦</span>
              <span>Light Reader</span>
            </button>
            <span class="crumb-sep" aria-hidden="true">/</span>
            <button type="button" class="crumb-btn" id="crumb-btn" title="Choose book & chapter"></button>
          </div>

          <div class="search-wrap">
            <div class="search-box" id="search-box">
              <span class="search-icon" aria-hidden="true">${ICON_SEARCH}</span>
              <input
                type="text"
                id="search-input"
                class="search-input"
                placeholder="Search canon, regex, or 1 Ne 3:7…"
                autocomplete="off"
                spellcheck="false"
                aria-label="Search scriptures or jump to reference"
              />
              <div class="search-flags">
                <button type="button" class="flag-btn" id="flag-regex" title="Regular expression mode (Alt+R)" aria-pressed="false">.*</button>
                <button type="button" class="flag-btn" id="flag-case" title="Case sensitive (Alt+C)" aria-pressed="false">Aa</button>
                <button type="button" class="flag-btn" id="flag-word" title="Whole word (Alt+W)" aria-pressed="false">\\b</button>
                <button type="button" class="clear-btn" id="clear-search" aria-label="Clear search" hidden>×</button>
              </div>
            </div>
          </div>

          <div class="topbar-right">
            <div class="popover-anchor">
              <button type="button" class="icon-btn" id="type-btn" aria-label="Reading settings" title="Typography & layout">
                ${ICON_TYPE}
              </button>
              <div class="popover" id="settings-popover" hidden></div>
            </div>
            <button type="button" class="icon-btn" id="theme-toggle" aria-label="Toggle dark mode" title="Toggle theme"></button>
          </div>
        </header>

        <div class="workspace">
          <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
          <aside class="sidebar" id="sidebar" aria-label="Scripture navigation">
            <div class="vol-tabs" id="vol-tabs" role="tablist"></div>
            <div class="book-list" id="book-list"></div>
          </aside>

          <main class="main-stage" id="main-stage"></main>

          <aside class="margin-aside" id="margin-aside" aria-label="Frequency margin chart"></aside>
        </div>

        <div class="toast" id="toast" role="status" aria-live="polite"></div>
      </div>
    `;

    this.searchInput = this.root.querySelector('#search-input')!;
    this.searchBox = this.root.querySelector('#search-box')!;
    this.crumbBtn = this.root.querySelector('#crumb-btn')!;
    this.sidebarEl = this.root.querySelector('#sidebar')!;
    this.backdropEl = this.root.querySelector('#sidebar-backdrop')!;
    this.volTabsEl = this.root.querySelector('#vol-tabs')!;
    this.bookListEl = this.root.querySelector('#book-list')!;
    this.mainStageEl = this.root.querySelector('#main-stage')!;
    this.marginAsideEl = this.root.querySelector('#margin-aside')!;
    this.popoverEl = this.root.querySelector('#settings-popover')!;
    this.themeBtn = this.root.querySelector('#theme-toggle')!;
    this.menuBtn = this.root.querySelector('#menu-toggle')!;
    this.toastEl = this.root.querySelector('#toast')!;
    this.flagRegexBtn = this.root.querySelector('#flag-regex')!;
    this.flagCaseBtn = this.root.querySelector('#flag-case')!;
    this.flagWordBtn = this.root.querySelector('#flag-word')!;
    this.clearBtn = this.root.querySelector('#clear-search')!;

    this.bindUIEvents();
  }

  private bindUIEvents(): void {
    this.menuBtn.addEventListener('click', () => this.toggleSidebar());
    this.backdropEl.addEventListener('click', () => this.setSidebarOpen(false));

    this.root.querySelector('#brand-btn')!.addEventListener('click', () => {
      if (this.showSearchView) {
        this.showSearchView = false;
        this.renderMain();
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    this.crumbBtn.addEventListener('click', () => {
      this.setSidebarOpen(true);
      const book = this.index.canon.books[this.loc.bookIdx];
      this.activeVolTab = book.vol;
      this.expandedBookIdx = this.loc.bookIdx;
      this.renderSidebar();
    });

    this.themeBtn.addEventListener('click', () => {
      this.prefs.theme = this.prefs.theme === 'dark' ? 'light' : 'dark';
      savePrefs(this.prefs);
      this.applyTheme();
      this.renderThemeButton();
    });

    this.root.querySelector('#type-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.settingsOpen = !this.settingsOpen;
      this.renderSettingsPopover();
    });

    this.searchInput.addEventListener('input', () => {
      this.searchOpts.query = this.searchInput.value;
      this.searchOpts.bookFilter = null;
      this.clearBtn.hidden = !this.searchOpts.query;
      this.scheduleSearch();
    });

    this.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const ref = parseReference(this.index, this.searchInput.value);
        if (ref && !this.searchOpts.regex) {
          e.preventDefault();
          this.jumpTo(ref, true);
          return;
        }
        if (this.searchOpts.query.trim()) {
          this.executeSearchNow();
        }
      } else if (e.key === 'Escape') {
        this.searchInput.blur();
        if (this.showSearchView) {
          this.showSearchView = false;
          this.renderMain();
        }
      }
    });

    this.flagRegexBtn.addEventListener('click', () => {
      this.searchOpts.regex = !this.searchOpts.regex;
      this.syncFlagButtons();
      if (this.searchOpts.query.trim()) this.executeSearchNow();
    });

    this.flagCaseBtn.addEventListener('click', () => {
      this.searchOpts.caseSensitive = !this.searchOpts.caseSensitive;
      this.syncFlagButtons();
      if (this.searchOpts.query.trim()) this.executeSearchNow();
    });

    this.flagWordBtn.addEventListener('click', () => {
      this.searchOpts.wholeWord = !this.searchOpts.wholeWord;
      this.syncFlagButtons();
      if (this.searchOpts.query.trim()) this.executeSearchNow();
    });

    this.clearBtn.addEventListener('click', () => {
      this.clearSearch();
      this.searchInput.focus();
    });
  }

  private bindGlobalEvents(): void {
    document.addEventListener('click', (e) => {
      if (this.settingsOpen && !this.popoverEl.contains(e.target as Node)) {
        this.settingsOpen = false;
        this.renderSettingsPopover();
      }
    });

    window.addEventListener('hashchange', () => {
      const parsed = parseHash(this.index, window.location.hash);
      if (parsed) {
        this.loc = parsed;
        this.selectedVerse = parsed.verseNum ?? null;
        this.showSearchView = false;
        const b = this.index.canon.books[parsed.bookIdx];
        this.activeVolTab = b.vol;
        this.expandedBookIdx = parsed.bookIdx;
        this.renderAll();
        if (parsed.verseNum) {
          requestAnimationFrame(() => this.scrollToVerse(parsed.verseNum!));
        }
      }
    });

    document.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.searchInput.focus();
        this.searchInput.select();
        return;
      }

      if (inInput) {
        if (e.altKey && e.key.toLowerCase() === 'r') {
          e.preventDefault();
          this.flagRegexBtn.click();
        } else if (e.altKey && e.key.toLowerCase() === 'c') {
          e.preventDefault();
          this.flagCaseBtn.click();
        } else if (e.altKey && e.key.toLowerCase() === 'w') {
          e.preventDefault();
          this.flagWordBtn.click();
        }
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        this.searchInput.focus();
        this.searchInput.select();
      } else if (e.key.toLowerCase() === 'b') {
        this.toggleSidebar();
      } else if (e.key === 'ArrowLeft' && !this.showSearchView) {
        const prev = getPrevChapter(this.index, this.loc);
        if (prev) this.jumpTo(prev);
      } else if (e.key === 'ArrowRight' && !this.showSearchView) {
        const next = getNextChapter(this.index, this.loc);
        if (next) this.jumpTo(next);
      }
    });
  }

  private applyTheme(): void {
    document.documentElement.setAttribute('data-theme', this.prefs.theme);
  }

  private renderThemeButton(): void {
    this.themeBtn.innerHTML = this.prefs.theme === 'dark' ? ICON_SUN : ICON_MOON;
    this.themeBtn.title = this.prefs.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  }

  private syncFlagButtons(): void {
    this.flagRegexBtn.classList.toggle('is-on', this.searchOpts.regex);
    this.flagRegexBtn.setAttribute('aria-pressed', String(this.searchOpts.regex));
    this.searchInput.classList.toggle('is-regex', this.searchOpts.regex);

    this.flagCaseBtn.classList.toggle('is-on', this.searchOpts.caseSensitive);
    this.flagCaseBtn.setAttribute('aria-pressed', String(this.searchOpts.caseSensitive));

    this.flagWordBtn.classList.toggle('is-on', this.searchOpts.wholeWord);
    this.flagWordBtn.setAttribute('aria-pressed', String(this.searchOpts.wholeWord));
  }

  private toggleSidebar(): void {
    this.setSidebarOpen(!this.prefs.sidebarOpen);
  }

  private setSidebarOpen(open: boolean): void {
    this.prefs.sidebarOpen = open;
    savePrefs(this.prefs);
    this.sidebarEl.classList.toggle('is-closed', !open);
    this.backdropEl.classList.toggle('is-open', open);
    this.menuBtn.classList.toggle('is-active', open);
  }

  private scheduleSearch(): void {
    if (this.searchTimer !== null) window.clearTimeout(this.searchTimer);
    if (!this.searchOpts.query.trim()) {
      this.searchResult = null;
      this.showSearchView = false;
      this.searchBox.classList.remove('has-error');
      this.renderSidebar();
      this.renderMain();
      this.renderMargin();
      return;
    }
    this.searchTimer = window.setTimeout(() => this.executeSearchNow(), 90);
  }

  private executeSearchNow(): void {
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.visibleHits = RESULTS_PAGE_SIZE;
    this.searchResult = runSearch(this.index, this.searchOpts);
    this.showSearchView = true;
    this.searchBox.classList.toggle('has-error', !this.searchResult.valid);
    this.renderSidebar();
    this.renderMain();
    this.renderMargin();
  }

  private clearSearch(): void {
    this.searchOpts.query = '';
    this.searchOpts.bookFilter = null;
    this.searchInput.value = '';
    this.clearBtn.hidden = true;
    this.searchResult = null;
    this.showSearchView = false;
    this.searchBox.classList.remove('has-error');
    this.renderSidebar();
    this.renderMain();
    this.renderMargin();
  }

  private jumpTo(loc: LocationRef, clearQuery = false): void {
    this.loc = { bookIdx: loc.bookIdx, chapterIdx: loc.chapterIdx, verseNum: loc.verseNum };
    this.selectedVerse = loc.verseNum ?? null;
    this.showSearchView = false;

    const book = this.index.canon.books[loc.bookIdx];
    this.activeVolTab = book.vol;
    this.expandedBookIdx = loc.bookIdx;

    if (clearQuery) {
      this.searchOpts.query = '';
      this.searchOpts.bookFilter = null;
      this.searchInput.value = '';
      this.clearBtn.hidden = true;
      this.searchResult = null;
      this.searchBox.classList.remove('has-error');
    }

    if (window.innerWidth <= 760) {
      this.setSidebarOpen(false);
    }

    saveLastLocation(this.loc);
    const nextHash = buildHash(this.index, this.loc);
    if (window.location.hash !== nextHash) {
      history.replaceState(null, '', nextHash);
    }

    this.renderAll();
    if (loc.verseNum) {
      requestAnimationFrame(() => this.scrollToVerse(loc.verseNum!));
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }

  private scrollToVerse(verseNum: number): void {
    const el = this.mainStageEl.querySelector(`[data-verse="${verseNum}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('visible');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 1800);
  }

  private renderAll(): void {
    this.renderThemeButton();
    this.syncFlagButtons();
    this.setSidebarOpen(this.prefs.sidebarOpen);
    this.crumbBtn.textContent = formatChapterLabel(this.index, this.loc.bookIdx, this.loc.chapterIdx);
    this.renderSettingsPopover();
    this.renderSidebar();
    this.renderMain();
    this.renderMargin();
  }

  private renderSettingsPopover(): void {
    this.popoverEl.hidden = !this.settingsOpen;
    if (!this.settingsOpen) return;

    this.popoverEl.innerHTML = `
      <div class="popover-row">
        <span class="popover-label">Font</span>
        <div class="seg-group">
          <button type="button" class="seg-btn ${this.prefs.fontFamily === 'serif' ? 'is-on' : ''}" data-set="fontFamily:serif">Serif</button>
          <button type="button" class="seg-btn ${this.prefs.fontFamily === 'sans' ? 'is-on' : ''}" data-set="fontFamily:sans">Sans</button>
        </div>
      </div>
      <div class="popover-row">
        <span class="popover-label">Size</span>
        <div class="seg-group">
          <button type="button" class="seg-btn ${this.prefs.fontSize === 'sm' ? 'is-on' : ''}" data-set="fontSize:sm">S</button>
          <button type="button" class="seg-btn ${this.prefs.fontSize === 'md' ? 'is-on' : ''}" data-set="fontSize:md">M</button>
          <button type="button" class="seg-btn ${this.prefs.fontSize === 'lg' ? 'is-on' : ''}" data-set="fontSize:lg">L</button>
        </div>
      </div>
      <div class="popover-row">
        <span class="popover-label">Layout</span>
        <div class="seg-group">
          <button type="button" class="seg-btn ${this.prefs.layout === 'verses' ? 'is-on' : ''}" data-set="layout:verses">Verses</button>
          <button type="button" class="seg-btn ${this.prefs.layout === 'prose' ? 'is-on' : ''}" data-set="layout:prose">Prose</button>
        </div>
      </div>
    `;

    this.popoverEl.querySelectorAll<HTMLButtonElement>('[data-set]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const [key, val] = btn.dataset.set!.split(':');
        (this.prefs as unknown as Record<string, string>)[key] = val;
        savePrefs(this.prefs);
        this.renderSettingsPopover();
        if (!this.showSearchView) this.renderMain();
      });
    });
  }

  private renderSidebar(): void {
    const vols = this.index.canon.volumes;
    this.volTabsEl.innerHTML = '';
    vols.forEach((v, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vol-tab ${idx === this.activeVolTab ? 'is-active' : ''}`;
      btn.textContent = v.short;
      btn.title = v.name;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(idx === this.activeVolTab));
      btn.addEventListener('click', () => {
        this.activeVolTab = idx;
        // Auto-expand D&C since it has 1 book
        if (v.bookCount === 1) {
          this.expandedBookIdx = v.bookStart;
        }
        this.renderSidebar();
      });
      this.volTabsEl.appendChild(btn);
    });

    const vol = vols[this.activeVolTab];
    this.bookListEl.innerHTML = '';

    for (let offset = 0; offset < vol.bookCount; offset++) {
      const bIdx = vol.bookStart + offset;
      const book = this.index.canon.books[bIdx];
      const isCurrentBook = bIdx === this.loc.bookIdx;
      const isExpanded = bIdx === this.expandedBookIdx || vol.bookCount === 1;
      const hitCount =
        this.searchResult && this.searchResult.valid ? this.searchResult.bookFreqs[bIdx].matches : 0;

      const wrap = document.createElement('div');
      wrap.className = 'book-item';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `book-btn ${isCurrentBook ? 'is-current' : ''}`;
      btn.innerHTML = `
        <span>${escapeHtml(book.name)}</span>
        <span class="book-meta">
          ${hitCount > 0 ? `<span class="book-hit-pill">${hitCount}</span>` : ''}
          <span>${book.c.length}</span>
        </span>
      `;
      btn.addEventListener('click', () => {
        if (book.c.length === 1) {
          this.jumpTo({ bookIdx: bIdx, chapterIdx: 0 });
        } else {
          this.expandedBookIdx = this.expandedBookIdx === bIdx ? null : bIdx;
          this.renderSidebar();
        }
      });
      wrap.appendChild(btn);

      if (isExpanded && book.c.length > 1) {
        const grid = document.createElement('div');
        grid.className = 'chapter-grid';
        book.c.forEach((ch, cIdx) => {
          const cBtn = document.createElement('button');
          cBtn.type = 'button';
          cBtn.className = `chap-btn ${isCurrentBook && cIdx === this.loc.chapterIdx ? 'is-current' : ''}`;
          cBtn.textContent = String(ch.n);
          cBtn.addEventListener('click', () => {
            this.jumpTo({ bookIdx: bIdx, chapterIdx: cIdx });
          });
          grid.appendChild(cBtn);
        });
        wrap.appendChild(grid);
      }

      this.bookListEl.appendChild(wrap);
    }
  }

  private renderMain(): void {
    if (this.showSearchView && this.searchResult) {
      this.renderSearchView();
    } else {
      this.renderReaderView();
    }
  }

  private renderReaderView(): void {
    const book = this.index.canon.books[this.loc.bookIdx];
    const vol = this.index.canon.volumes[book.vol];
    const ch = book.c[this.loc.chapterIdx];
    const prev = getPrevChapter(this.index, this.loc);
    const next = getNextChapter(this.index, this.loc);
    const highlightRe =
      this.searchResult && this.searchResult.valid ? this.searchResult.highlightRegex : null;

    const headingText = ch.h || (this.loc.chapterIdx === 0 ? book.intro : undefined);
    const chapterTitle = formatChapterLabel(this.index, this.loc.bookIdx, this.loc.chapterIdx);

    const versesHtml = ch.v
      .map((text, idx) => {
        const vNum = idx + 1;
        const selected = this.selectedVerse === vNum ? ' is-selected' : '';
        const body = renderHighlightedRegex(text, highlightRe);
        return `<p class="verse${selected}" data-verse="${vNum}"><span class="vnum">${vNum}</span>${body}</p>`;
      })
      .join('');

    const activeQueryBanner =
      this.searchResult && this.searchResult.query && this.searchResult.valid
        ? `<div class="reader-active-query">
            <span>Highlighting “${escapeHtml(this.searchResult.query)}”</span>
            <button type="button" id="return-search-btn">View ${this.searchResult.totalVerses.toLocaleString()} verses</button>
            <button type="button" id="dismiss-hl-btn">Clear</button>
          </div>`
        : '';

    this.mainStageEl.innerHTML = `
      <article class="reader-article">
        <div class="reader-eyebrow">${escapeHtml(vol.name)}</div>
        <h1 class="reader-title">${escapeHtml(chapterTitle)}</h1>
        ${headingText ? `<p class="reader-subtitle">${escapeHtml(headingText)}</p>` : ''}
        ${activeQueryBanner}
        <div class="verses-container font-${this.prefs.fontFamily} size-${this.prefs.fontSize} layout-${this.prefs.layout}">
          ${versesHtml}
        </div>
        <nav class="chapter-footer" aria-label="Chapter navigation">
          <button type="button" class="nav-pill" id="prev-ch" ${prev ? '' : 'disabled'}>
            ← ${prev ? escapeHtml(formatChapterLabel(this.index, prev.bookIdx, prev.chapterIdx)) : 'Beginning'}
          </button>
          <button type="button" class="nav-pill" id="next-ch" ${next ? '' : 'disabled'}>
            ${next ? escapeHtml(formatChapterLabel(this.index, next.bookIdx, next.chapterIdx)) : 'End'} →
          </button>
        </nav>
      </article>
    `;

    // Bind verse click -> select & copy
    this.mainStageEl.querySelectorAll<HTMLElement>('.verse').forEach((el) => {
      el.addEventListener('click', () => {
        const vNum = parseInt(el.dataset.verse!, 10);
        this.selectedVerse = this.selectedVerse === vNum ? null : vNum;
        this.mainStageEl.querySelectorAll('.verse.is-selected').forEach((n) => n.classList.remove('is-selected'));
        if (this.selectedVerse !== null) {
          el.classList.add('is-selected');
          const refStr = formatVerseRef(this.index, this.loc.bookIdx, ch.n, vNum);
          const clipText = `${refStr} — ${ch.v[vNum - 1]}`;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(clipText).then(
              () => this.showToast(`Copied ${refStr}`),
              () => this.showToast(refStr),
            );
          } else {
            this.showToast(refStr);
          }
          history.replaceState(
            null,
            '',
            buildHash(this.index, { ...this.loc, verseNum: vNum }),
          );
        }
      });
    });

    this.mainStageEl.querySelector('#prev-ch')?.addEventListener('click', () => {
      if (prev) this.jumpTo(prev);
    });
    this.mainStageEl.querySelector('#next-ch')?.addEventListener('click', () => {
      if (next) this.jumpTo(next);
    });
    this.mainStageEl.querySelector('#return-search-btn')?.addEventListener('click', () => {
      this.showSearchView = true;
      this.renderMain();
    });
    this.mainStageEl.querySelector('#dismiss-hl-btn')?.addEventListener('click', () => {
      this.clearSearch();
    });
  }

  private renderSearchView(): void {
    const res = this.searchResult!;
    const refJump = !this.searchOpts.regex ? parseReference(this.index, res.query) : null;

    const panel = document.createElement('section');
    panel.className = 'search-panel';
    panel.setAttribute('aria-label', 'Search results');

    if (refJump) {
      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'jump-banner';
      jumpBtn.innerHTML = `<span>Jump directly to ${escapeHtml(refJump.label)}</span><span>Enter →</span>`;
      jumpBtn.addEventListener('click', () => this.jumpTo(refJump, true));
      panel.appendChild(jumpBtn);
    }

    // Stats header
    const headerBar = document.createElement('div');
    headerBar.className = 'search-header-bar';
    const stats = document.createElement('div');
    stats.className = 'search-stats';
    if (res.valid) {
      stats.innerHTML = `<strong>${res.totalMatches.toLocaleString()}</strong> match${res.totalMatches === 1 ? '' : 'es'} in <strong>${res.totalVerses.toLocaleString()}</strong> verse${res.totalVerses === 1 ? '' : 's'} · ${res.elapsedMs.toFixed(1)} ms`;
    } else {
      stats.textContent = 'Invalid regular expression';
    }
    headerBar.appendChild(stats);

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'search-back-btn';
    backBtn.textContent = '← Back to reader';
    backBtn.addEventListener('click', () => {
      this.showSearchView = false;
      this.renderMain();
    });
    headerBar.appendChild(backBtn);
    panel.appendChild(headerBar);

    // Volume scope pills + optional book filter chip
    const scopeBar = document.createElement('div');
    scopeBar.className = 'scope-bar';

    const allPill = document.createElement('button');
    allPill.type = 'button';
    allPill.className = `scope-pill ${this.searchOpts.volumes.size === 0 ? 'is-on' : ''}`;
    allPill.textContent = 'All Canon';
    allPill.addEventListener('click', () => {
      this.searchOpts.volumes.clear();
      this.searchOpts.bookFilter = null;
      this.executeSearchNow();
    });
    scopeBar.appendChild(allPill);

    this.index.canon.volumes.forEach((v, idx) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      const isOn = this.searchOpts.volumes.has(idx);
      pill.className = `scope-pill ${isOn ? 'is-on' : ''}`;
      const count = res.valid ? res.volumeMatches[idx] : 0;
      pill.innerHTML = `<span>${v.short}</span>${count > 0 ? `<span class="scope-count">${count.toLocaleString()}</span>` : ''}`;
      pill.addEventListener('click', () => {
        if (this.searchOpts.volumes.has(idx)) {
          this.searchOpts.volumes.delete(idx);
        } else {
          this.searchOpts.volumes.add(idx);
        }
        this.searchOpts.bookFilter = null;
        this.executeSearchNow();
      });
      scopeBar.appendChild(pill);
    });

    if (this.searchOpts.bookFilter !== null) {
      const b = this.index.canon.books[this.searchOpts.bookFilter];
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'book-filter-chip';
      chip.innerHTML = `<span>${escapeHtml(b.name)}</span><span>×</span>`;
      chip.title = 'Remove book filter';
      chip.addEventListener('click', () => {
        this.searchOpts.bookFilter = null;
        this.executeSearchNow();
      });
      scopeBar.appendChild(chip);
    }

    panel.appendChild(scopeBar);

    // Mobile frequency strip (visible below 960px)
    const mobileFreq = document.createElement('div');
    mobileFreq.className = 'mobile-freq-wrap';
    renderMobileFrequencyStrip(
      mobileFreq,
      this.index,
      res,
      this.searchOpts.bookFilter,
      this.prefs.chartMetric,
      (bookIdx) => this.handleMarginBookClick(bookIdx),
    );
    panel.appendChild(mobileFreq);

    // Error banner
    if (!res.valid && res.error) {
      const errEl = document.createElement('div');
      errEl.className = 'search-error';
      errEl.textContent = res.error;
      panel.appendChild(errEl);
    }

    // Regex quick examples when regex mode is on
    if (this.searchOpts.regex) {
      const hints = document.createElement('div');
      hints.className = 'regex-hints';
      hints.innerHTML = `<span>Try:</span>`;
      const examples = ['light.*truth', '\\b(faith|hope|charity)\\b', '^And it came to pass', 'alpha.*omega'];
      for (const ex of examples) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'hint-chip';
        chip.textContent = ex;
        chip.addEventListener('click', () => {
          this.searchInput.value = ex;
          this.searchOpts.query = ex;
          this.searchOpts.bookFilter = null;
          this.clearBtn.hidden = false;
          this.executeSearchNow();
        });
        hints.appendChild(chip);
      }
      panel.appendChild(hints);
    }

    // Hits list
    if (res.valid) {
      if (res.hits.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = 'No verses matched this query.';
        panel.appendChild(empty);
      } else {
        const list = document.createElement('div');
        list.className = 'hit-list';
        const slice = res.hits.slice(0, this.visibleHits);

        for (const hit of slice) {
          const v = hit.verse;
          const vol = this.index.canon.volumes[v.volIdx];
          const refLabel = formatVerseRef(this.index, v.bookIdx, v.chapterNum, v.verseNum);

          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'hit-card';
          card.innerHTML = `
            <div class="hit-ref">
              <span>${escapeHtml(refLabel)}</span>
              <span class="hit-vol">${escapeHtml(vol.short)}</span>
            </div>
            <div class="hit-text">${renderHighlightedRanges(v.text, hit.ranges)}</div>
          `;
          card.addEventListener('click', () => {
            this.jumpTo({
              bookIdx: v.bookIdx,
              chapterIdx: v.chapterIdx,
              verseNum: v.verseNum,
            });
          });
          list.appendChild(card);
        }
        panel.appendChild(list);

        if (res.hits.length > this.visibleHits) {
          const remaining = res.hits.length - this.visibleHits;
          const moreBtn = document.createElement('button');
          moreBtn.type = 'button';
          moreBtn.className = 'load-more-btn';
          moreBtn.textContent = `Show more (${remaining.toLocaleString()} remaining)`;
          moreBtn.addEventListener('click', () => {
            this.visibleHits += RESULTS_PAGE_SIZE;
            this.renderSearchView();
          });
          panel.appendChild(moreBtn);
        }
      }
    }

    this.mainStageEl.innerHTML = '';
    this.mainStageEl.appendChild(panel);
  }

  private handleMarginBookClick(bookIdx: number): void {
    const hasActiveQuery = Boolean(this.searchResult && this.searchResult.query && this.searchResult.valid);
    if (hasActiveQuery) {
      // Toggle single-book filter in search results
      this.searchOpts.bookFilter = this.searchOpts.bookFilter === bookIdx ? null : bookIdx;
      this.executeSearchNow();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      // Jump straight to chapter 1 of that book
      this.jumpTo({ bookIdx, chapterIdx: 0 });
    }
  }

  private renderMargin(): void {
    renderMarginChart(
      this.marginAsideEl,
      this.index,
      this.searchResult,
      this.loc.bookIdx,
      this.searchOpts.bookFilter,
      this.prefs.chartMetric,
      {
        onSelectBook: (bookIdx) => this.handleMarginBookClick(bookIdx),
        onToggleMetric: () => {
          this.prefs.chartMetric = this.prefs.chartMetric === 'count' ? 'density' : 'count';
          savePrefs(this.prefs);
          this.renderMargin();
          if (this.showSearchView) this.renderMain();
        },
      },
    );
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new LightReaderApp(appRoot).init();
}
