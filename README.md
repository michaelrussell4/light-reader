# Light Reader

A clean, minimalist online reader for the LDS Standard Works (Old Testament, New Testament, Book of Mormon, Doctrine & Covenants, and Pearl of Great Price) featuring instant client-side regular expression search, smart reference jumping, and a subtle margin frequency bar chart across all 87 canonical books.

## Features

- **Distraction-Free Reader:** Crisp white-and-purple light theme and obsidian-plum dark mode, with customizable serif/sans typography, font sizes, and verse-by-verse or flowing prose layouts.
- **Fast Full-Canon Search (41,995 verses):**
  - **Smart Literal Mode:** Multi-term AND search, quoted exact phrases (`"light and truth"`), and exclusions (`-darkness`).
  - **Regular Expression Mode (`.*`):** Full regex search across all 1.19M words with live validation, case sensitivity (`Aa`), whole-word (`\b`), and volume filters.
  - **Instant Reference Jump:** Type references like `1 Ne 3:7`, `D&C 88:11`, `Moroni 10:4`, or `Gen 1` and press `Enter` to jump directly to the verse.
- **Minimalist Margin Frequency Chart:** A subtle vertical bar chart along the right margin (and compact horizontal strip on mobile) visualizing match frequency or per-1,000-words density across all 87 books. Click any bar to filter results or jump to that book.
- **Zero-Bloat & Local-First:** Zero runtime dependencies, zero trackers, mobile-friendly responsive layout, URL hash deep-linking, and `localStorage` persistence.

## Development

```bash
npm install
npm run dev
```

Run tests and production build:

```bash
npm test
npm run build
```

Rebuild `public/canon.json` from the raw Standard Works JSON corpus:

```bash
npm run build:canon
```
