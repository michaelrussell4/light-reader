"""Build compact public/canon.json from the raw LDS Standard Works JSON files.

Usage:
    uv run python scripts/build_canon.py [source_dir]
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

DEFAULT_SOURCES = [
    Path(__file__).resolve().parents[2] / "gazelem-press" / "data" / "raw" / "lds-standard-works",
    Path(__file__).resolve().parents[2] / "bom-essays" / "resources" / "lds-standard-works",
]

VOLUME_SPECS = [
    ("ot", "Old Testament", "OT", "old-testament.json", "books"),
    ("nt", "New Testament", "NT", "new-testament.json", "books"),
    ("bom", "Book of Mormon", "BoM", "book-of-mormon.json", "books"),
    ("dc", "Doctrine & Covenants", "D&C", "doctrine-and-covenants.json", "sections"),
    ("pgp", "Pearl of Great Price", "PoGP", "pearl-of-great-price.json", "books"),
]

SHORT_NAMES: dict[str, str] = {
    "Genesis": "Gen",
    "Exodus": "Ex",
    "Leviticus": "Lev",
    "Numbers": "Num",
    "Deuteronomy": "Deut",
    "Joshua": "Josh",
    "Judges": "Judg",
    "Ruth": "Ruth",
    "1 Samuel": "1 Sam",
    "2 Samuel": "2 Sam",
    "1 Kings": "1 Kgs",
    "2 Kings": "2 Kgs",
    "1 Chronicles": "1 Chr",
    "2 Chronicles": "2 Chr",
    "Ezra": "Ezra",
    "Nehemiah": "Neh",
    "Esther": "Esth",
    "Job": "Job",
    "Psalms": "Ps",
    "Proverbs": "Prov",
    "Ecclesiastes": "Eccl",
    "Solomon's Song": "Song",
    "Song of Solomon": "Song",
    "Isaiah": "Isa",
    "Jeremiah": "Jer",
    "Lamentations": "Lam",
    "Ezekiel": "Ezek",
    "Daniel": "Dan",
    "Hosea": "Hosea",
    "Joel": "Joel",
    "Amos": "Amos",
    "Obadiah": "Obad",
    "Jonah": "Jonah",
    "Micah": "Micah",
    "Nahum": "Nahum",
    "Habakkuk": "Hab",
    "Zephaniah": "Zeph",
    "Haggai": "Hag",
    "Zechariah": "Zech",
    "Malachi": "Mal",
    "Matthew": "Matt",
    "Mark": "Mark",
    "Luke": "Luke",
    "John": "John",
    "Acts": "Acts",
    "Romans": "Rom",
    "1 Corinthians": "1 Cor",
    "2 Corinthians": "2 Cor",
    "Galatians": "Gal",
    "Ephesians": "Eph",
    "Philippians": "Phil",
    "Colossians": "Col",
    "1 Thessalonians": "1 Thes",
    "2 Thessalonians": "2 Thes",
    "1 Timothy": "1 Tim",
    "2 Timothy": "2 Tim",
    "Titus": "Titus",
    "Philemon": "Philem",
    "Hebrews": "Heb",
    "James": "James",
    "1 Peter": "1 Pet",
    "2 Peter": "2 Pet",
    "1 John": "1 Jn",
    "2 John": "2 Jn",
    "3 John": "3 Jn",
    "Jude": "Jude",
    "Revelation": "Rev",
    "1 Nephi": "1 Ne",
    "2 Nephi": "2 Ne",
    "Jacob": "Jacob",
    "Enos": "Enos",
    "Jarom": "Jarom",
    "Omni": "Omni",
    "Words of Mormon": "W of M",
    "Mosiah": "Mosiah",
    "Alma": "Alma",
    "Helaman": "Hel",
    "3 Nephi": "3 Ne",
    "4 Nephi": "4 Ne",
    "Mormon": "Morm",
    "Ether": "Ether",
    "Moroni": "Moro",
    "Doctrine and Covenants": "D&C",
    "Moses": "Moses",
    "Abraham": "Abr",
    "Joseph Smith—Matthew": "JS—M",
    "Joseph Smith—History": "JS—H",
    "Articles of Faith": "A of F",
}

WORD_RE = re.compile(r"[A-Za-z0-9'\u2019]+")


def slugify(name: str) -> str:
    s = name.lower().replace("—", "-").replace("–", "-").replace("'", "")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def count_words(text: str) -> int:
    return len(WORD_RE.findall(text))


def resolve_source_dir() -> Path:
    if len(sys.argv) > 1:
        p = Path(sys.argv[1]).resolve()
        if p.exists():
            return p
        raise SystemExit(f"Source directory not found: {p}")
    for candidate in DEFAULT_SOURCES:
        if candidate.exists():
            return candidate
    raise SystemExit("Could not locate lds-standard-works source directory.")


def main() -> None:
    src_dir = resolve_source_dir()
    out_path = Path(__file__).resolve().parents[1] / "public" / "canon.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    volumes_out: list[dict] = []
    books_out: list[dict] = []
    total_chapters = 0
    total_verses = 0
    total_words = 0

    for vol_idx, (vol_id, vol_name, vol_short, filename, kind) in enumerate(VOLUME_SPECS):
        raw = json.loads((src_dir / filename).read_text(encoding="utf-8"))
        book_start = len(books_out)

        if kind == "books":
            for b in raw["books"]:
                book_name = b["book"]
                chapters_out: list[dict] = []
                book_words = 0
                for ch in b["chapters"]:
                    verses_list = ch["verses"]
                    for idx, v in enumerate(verses_list, start=1):
                        if int(v["verse"]) != idx:
                            raise ValueError(
                                f"Non-sequential verse in {book_name} {ch['chapter']}: expected {idx}, got {v['verse']}"
                            )
                    texts = [v["text"] for v in verses_list]
                    book_words += sum(count_words(t) for t in texts)
                    total_verses += len(texts)
                    ch_obj: dict = {
                        "n": int(ch["chapter"]),
                        "v": texts,
                    }
                    heading = ch.get("heading") or ch.get("note")
                    if heading:
                        ch_obj["h"] = heading
                    chapters_out.append(ch_obj)
                    total_chapters += 1

                book_obj: dict = {
                    "id": b.get("lds_slug") or slugify(book_name),
                    "vol": vol_idx,
                    "name": book_name,
                    "short": SHORT_NAMES.get(book_name, book_name[:6]),
                    "w": book_words,
                    "c": chapters_out,
                }
                if b.get("full_title") and b["full_title"] != book_name:
                    book_obj["full"] = b["full_title"]
                if b.get("heading"):
                    book_obj["intro"] = b["heading"]
                books_out.append(book_obj)
                total_words += book_words
        else:
            # Doctrine and Covenants sections
            chapters_out = []
            book_words = 0
            for sec in raw["sections"]:
                verses_list = sec["verses"]
                for idx, v in enumerate(verses_list, start=1):
                    if int(v["verse"]) != idx:
                        raise ValueError(
                            f"Non-sequential verse in D&C {sec['section']}: expected {idx}, got {v['verse']}"
                        )
                texts = [v["text"] for v in verses_list]
                book_words += sum(count_words(t) for t in texts)
                total_verses += len(texts)
                ch_obj = {
                    "n": int(sec["section"]),
                    "v": texts,
                }
                if sec.get("signature"):
                    ch_obj["h"] = sec["signature"]
                chapters_out.append(ch_obj)
                total_chapters += 1

            books_out.append(
                {
                    "id": "dc",
                    "vol": vol_idx,
                    "name": "Doctrine and Covenants",
                    "short": "D&C",
                    "full": raw.get("title", "The Doctrine and Covenants"),
                    "w": book_words,
                    "c": chapters_out,
                }
            )
            total_words += book_words

        volumes_out.append(
            {
                "id": vol_id,
                "name": vol_name,
                "short": vol_short,
                "bookStart": book_start,
                "bookCount": len(books_out) - book_start,
            }
        )

    payload = {
        "version": 1,
        "stats": {
            "volumes": len(volumes_out),
            "books": len(books_out),
            "chapters": total_chapters,
            "verses": total_verses,
            "words": total_words,
        },
        "volumes": volumes_out,
        "books": books_out,
    }

    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    out_path.write_text(encoded, encoding="utf-8")
    size_mb = out_path.stat().st_size / (1024 * 1024)
    print(
        f"Wrote {out_path} ({size_mb:.2f} MB): "
        f"{len(volumes_out)} volumes, {len(books_out)} books, "
        f"{total_chapters} chapters, {total_verses} verses, {total_words:,} words."
    )


if __name__ == "__main__":
    main()
