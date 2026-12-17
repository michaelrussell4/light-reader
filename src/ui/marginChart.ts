import type { BookFrequency, CanonIndex, ChartMetric, SearchResult } from '../types';

export interface MarginChartCallbacks {
  onSelectBook: (bookIdx: number) => void;
  onToggleMetric: () => void;
}

/**
 * Renders the subtle, minimalist vertical margin frequency bar chart on desktop
 * (and a compact horizontal distribution strip for mobile search results).
 */
export function renderMarginChart(
  container: HTMLElement,
  index: CanonIndex,
  searchResult: SearchResult | null,
  currentBookIdx: number,
  activeBookFilter: number | null,
  metric: ChartMetric,
  callbacks: MarginChartCallbacks,
): void {
  const hasQuery = Boolean(searchResult && searchResult.query && searchResult.valid);
  const freqs: BookFrequency[] = searchResult
    ? searchResult.bookFreqs
    : index.canon.books.map((b, i) => ({
        bookIdx: i,
        volIdx: b.vol,
        name: b.name,
        short: b.short,
        matches: 0,
        verses: 0,
        words: b.w,
        per1k: 0,
      }));

  const maxWords = Math.max(...index.canon.books.map((b) => b.w), 1);
  const maxVal = hasQuery
    ? metric === 'density'
      ? Math.max(searchResult!.maxBookPer1k, 0.0001)
      : Math.max(searchResult!.maxBookMatches, 1)
    : maxWords;

  const volumes = index.canon.volumes;

  // Build clean DOM structure
  container.innerHTML = '';

  const header = document.createElement('div');
  header.className = 'margin-header';

  const title = document.createElement('span');
  title.className = 'margin-title';
  title.textContent = hasQuery ? 'Freq' : 'Canon';
  header.appendChild(title);

  if (hasQuery) {
    const metricBtn = document.createElement('button');
    metricBtn.type = 'button';
    metricBtn.className = 'margin-metric-btn';
    metricBtn.textContent = metric === 'count' ? '#' : '/1k';
    metricBtn.title =
      metric === 'count'
        ? 'Showing raw match counts — click for density per 1,000 words'
        : 'Showing matches per 1,000 words — click for raw counts';
    metricBtn.addEventListener('click', callbacks.onToggleMetric);
    header.appendChild(metricBtn);
  }
  container.appendChild(header);

  const track = document.createElement('div');
  track.className = 'margin-track';
  track.setAttribute('role', 'list');
  track.setAttribute(
    'aria-label',
    hasQuery ? 'Search frequency by scripture book' : 'Scripture canon map',
  );

  // Floating tooltip element
  let tooltip = document.getElementById('margin-tooltip');
  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.id = 'margin-tooltip';
    tooltip.className = 'margin-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    document.body.appendChild(tooltip);
  }

  for (let vIdx = 0; vIdx < volumes.length; vIdx++) {
    const vol = volumes[vIdx];
    const group = document.createElement('div');
    group.className = 'margin-vol-group';

    const volLabel = document.createElement('div');
    volLabel.className = 'margin-vol-label';
    volLabel.textContent = vol.short;
    group.appendChild(volLabel);

    for (let offset = 0; offset < vol.bookCount; offset++) {
      const bIdx = vol.bookStart + offset;
      const f = freqs[bIdx];
      const val = hasQuery ? (metric === 'density' ? f.per1k : f.matches) : f.words;
      const pct = maxVal > 0 ? (val / maxVal) * 100 : 0;

      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'margin-row';
      if (bIdx === currentBookIdx) row.classList.add('is-current');
      if (activeBookFilter === bIdx) row.classList.add('is-filtered');
      if (hasQuery && f.matches > 0) row.classList.add('has-hits');

      const bar = document.createElement('span');
      bar.className = 'margin-bar';
      const widthPct = hasQuery
        ? f.matches > 0
          ? Math.max(pct, 8)
          : 0
        : Math.max(pct * 0.55, 6);
      bar.style.width = `${widthPct.toFixed(1)}%`;
      row.appendChild(bar);

      const ariaDesc = hasQuery
        ? `${f.name}: ${f.matches} matches in ${f.verses} verses (${f.per1k.toFixed(2)} per 1k words)`
        : `${f.name}: ${f.words.toLocaleString()} words`;
      row.setAttribute('aria-label', ariaDesc);

      row.addEventListener('mouseenter', () => {
        if (!tooltip) return;
        const rect = row.getBoundingClientRect();
        tooltip.innerHTML = hasQuery
          ? `<strong>${f.name}</strong><span>${f.matches.toLocaleString()} match${f.matches === 1 ? '' : 'es'} · ${f.per1k.toFixed(2)}/1k</span>`
          : `<strong>${f.name}</strong><span>${index.canon.books[bIdx].c.length} ch · ${f.words.toLocaleString()} words</span>`;
        tooltip.style.top = `${Math.round(rect.top + rect.height / 2)}px`;
        tooltip.style.right = `${Math.round(window.innerWidth - rect.left + 10)}px`;
        tooltip.classList.add('visible');
      });

      row.addEventListener('mouseleave', () => {
        if (tooltip) tooltip.classList.remove('visible');
      });

      row.addEventListener('click', () => {
        if (tooltip) tooltip.classList.remove('visible');
        callbacks.onSelectBook(bIdx);
      });

      group.appendChild(row);
    }

    track.appendChild(group);
  }

  container.appendChild(track);
}

/**
 * Renders a compact horizontal sparkline bar chart for mobile / search header.
 */
export function renderMobileFrequencyStrip(
  container: HTMLElement,
  index: CanonIndex,
  searchResult: SearchResult,
  activeBookFilter: number | null,
  metric: ChartMetric,
  onSelectBook: (bookIdx: number) => void,
): void {
  container.innerHTML = '';
  if (!searchResult.query || !searchResult.valid) {
    container.hidden = true;
    return;
  }
  container.hidden = false;

  const maxVal =
    metric === 'density'
      ? Math.max(searchResult.maxBookPer1k, 0.0001)
      : Math.max(searchResult.maxBookMatches, 1);

  const strip = document.createElement('div');
  strip.className = 'mobile-freq-bars';
  strip.setAttribute('aria-label', 'Match frequency across the 87 books');

  for (let i = 0; i < searchResult.bookFreqs.length; i++) {
    const f = searchResult.bookFreqs[i];
    const val = metric === 'density' ? f.per1k : f.matches;
    const pct = maxVal > 0 ? (val / maxVal) * 100 : 0;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mobile-freq-bar-wrap';
    if (activeBookFilter === i) btn.classList.add('is-filtered');
    if (f.matches > 0) btn.classList.add('has-hits');
    btn.title = `${f.name}: ${f.matches} matches (${f.per1k.toFixed(2)}/1k)`;
    btn.setAttribute('aria-label', `${f.name}: ${f.matches} matches`);

    const col = document.createElement('span');
    col.className = 'mobile-freq-col';
    col.style.height = f.matches > 0 ? `${Math.max(pct, 12).toFixed(1)}%` : '3px';
    btn.appendChild(col);

    btn.addEventListener('click', () => onSelectBook(i));
    strip.appendChild(btn);
  }

  const labels = document.createElement('div');
  labels.className = 'mobile-freq-labels';
  for (const vol of index.canon.volumes) {
    const span = document.createElement('span');
    span.style.flex = String(vol.bookCount);
    span.textContent = vol.short;
    labels.appendChild(span);
  }

  container.appendChild(strip);
  container.appendChild(labels);
}
