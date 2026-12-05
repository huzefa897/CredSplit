"""Phase 0 probe: inspect a statement PDF's text layer and layout before writing any parser.

Console output is counts only (no descriptions, names or card numbers). The detailed dump,
which DOES contain real text, goes to a gitignored folder (default: private/probe-output/).

    python probe.py private/statements/            # every PDF in the folder
    python probe.py a.pdf b.pdf --dump-dir private/probe-output
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import pdfplumber

LINE_TOLERANCE = 3.0  # points: words whose tops differ by less than this share a line
MIN_CHARS_FOR_TEXT_LAYER = 50

DATE_PATTERNS: dict[str, str] = {
    "dd/mm/yyyy": r"\d{1,2}/\d{1,2}/\d{4}",
    "dd/mm/yy": r"\d{1,2}/\d{1,2}/\d{2}(?!\d)",
    "dd/mm": r"\d{1,2}/\d{1,2}(?![/\d])",
    "dd-mm-yy(yy)": r"\d{1,2}-\d{1,2}-\d{2,4}",
    "dd.mm.yy(yy)": r"\d{1,2}\.\d{1,2}\.\d{2,4}",
    "dd Mon yyyy": r"\d{1,2}\s+[A-Za-z]{3}\s+\d{4}",
    "dd Mon yy": r"\d{1,2}\s+[A-Za-z]{3}\s+\d{2}(?!\d)",
    "dd Mon": r"\d{1,2}\s+[A-Za-z]{3}(?![A-Za-z])",
    "Mon dd": r"[A-Za-z]{3}\s+\d{1,2}(?!\d)",
}
MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec"
AMOUNT_RE = re.compile(r"(?<![\w.])(\(?-?\$?\d{1,3}(?:,\d{3})*\.\d{2}\)?(?:\s?CR\b|\s?DR\b|-)?)")
HEADER_RE = re.compile(
    r"\bdate\b.*\b(description|details|transaction|amount|balance|debit|credit)\b", re.I
)
CARD_RE = re.compile(
    r"card\s*(number|no\.?|ending)|cardholder|card\s*holder|ending\s+in\s+\d{4}"
    r"|\b(?:x{4}|\*{4}|\d{4})[\s-]+(?:x{4}|\*{4})",
    re.I,
)
CONTINUED_RE = re.compile(
    r"continued|page\s+\d+\s+(of|/)\s+\d+|carried\s+forward|brought\s+forward", re.I
)
TOTAL_KEYWORDS = [
    "opening balance",
    "closing balance",
    "previous balance",
    "new balance",
    "purchases",
    "cash advances",
    "payments",
    "credits",
    "refunds",
    "fees",
    "interest",
    "minimum payment",
    "minimum amount",
    "due date",
    "credit limit",
    "available credit",
    "statement period",
    "statement date",
    "total",
]
FOREIGN_RE = re.compile(
    r"\b(USD|EUR|GBP|NZD|SGD|JPY|CAD|HKD|INR|CNY|THB|IDR|CHF)\b|foreign|international|overseas"
    r"|exchange\s+rate|conversion|\bFX\b",
    re.I,
)


def cluster_lines(words: list[dict]) -> list[list[dict]]:
    """Group words into visual rows by vertical position, then sort each row left to right."""
    lines: list[list[dict]] = []
    for w in sorted(words, key=lambda w: (w["top"], w["x0"])):
        if lines and abs(w["top"] - lines[-1][0]["top"]) < LINE_TOLERANCE:
            lines[-1].append(w)
        else:
            lines.append([w])
    return [sorted(line, key=lambda w: w["x0"]) for line in lines]


def line_text(line: list[dict]) -> str:
    return " ".join(w["text"] for w in line)


def leading_date_format(text: str) -> str | None:
    for name, pattern in DATE_PATTERNS.items():
        m = re.match(pattern, text)
        if m and (
            name not in ("dd Mon", "Mon dd", "dd Mon yy", "dd Mon yyyy")
            or re.search(MONTHS, m.group(0), re.I)
        ):
            return name
    return None


def amount_style(token: str) -> str:
    if token.endswith("CR"):
        return "CR suffix"
    if token.endswith("DR"):
        return "DR suffix"
    if token.startswith("(") and token.endswith(")"):
        return "parentheses"
    if token.startswith("-") or token.startswith("$-") or token.startswith("(-"):
        return "leading minus"
    if token.endswith("-"):
        return "trailing minus"
    return "plain"


def normalise(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def probe(pdf_path: Path, dump_root: Path) -> dict:
    dump = dump_root / pdf_path.stem
    dump.mkdir(parents=True, exist_ok=True)
    out: dict = {"file": pdf_path.name}
    flagged: dict[str, list[str]] = defaultdict(list)

    with pdfplumber.open(pdf_path) as pdf:
        out["page_count"] = len(pdf.pages)
        out["encrypted"] = getattr(pdf.doc, "encryption", None) is not None
        out["metadata_producer"] = str(pdf.metadata.get("Producer", ""))
        pages = []
        line_norms_by_page: list[set[str]] = []
        all_text_dump, lines_dump, tables_dump = [], [], []
        date_formats: Counter[str] = Counter()
        amount_styles: Counter[str] = Counter()
        totals_found: Counter[str] = Counter()

        for pno, page in enumerate(pdf.pages, start=1):
            chars = page.chars
            words = page.extract_words(keep_blank_chars=False, use_text_flow=False)
            text = page.extract_text() or ""
            lines = cluster_lines(words)
            texts = [line_text(ln) for ln in lines]
            p: dict = {
                "page": pno,
                "width": float(page.width),
                "height": float(page.height),
                "chars": len(chars),
                "words": len(words),
                "text_layer": len(chars) >= MIN_CHARS_FOR_TEXT_LAYER
                and any(re.search(r"[A-Za-z]{3}", w["text"]) for w in words),
                "images": len(page.images),
                # Blank = nothing drawn at all (a filler page). Not the same as a scanned page.
                "blank": not chars
                and not page.images
                and not page.rects
                and not page.curves
                and not page.lines,
                "fonts": sorted({c.get("fontname", "?") for c in chars})[:10],
            }

            # Q4: reading order of extract_text() vs clustered words.
            et_lines = [normalise(s) for s in text.splitlines() if s.strip()]
            cl_lines = [normalise(s) for s in texts]
            sm = difflib.SequenceMatcher(a=et_lines, b=cl_lines, autojunk=False)
            p["extract_text_lines"] = len(et_lines)
            p["clustered_lines"] = len(cl_lines)
            p["reading_order_identical"] = et_lines == cl_lines
            p["reading_order_similarity"] = round(sm.ratio(), 4)
            p["extract_text_tokens"] = len(text.split())

            # Per-line classification.
            dated, dated_with_amount, multi_amount, continuation = 0, 0, 0, 0
            prev_was_txn = False
            for ln, t in zip(lines, texts, strict=True):
                fmt = leading_date_format(t)
                amounts = AMOUNT_RE.findall(t)
                for a in amounts:
                    amount_styles[amount_style(a)] += 1
                if fmt:
                    dated += 1
                    date_formats[fmt] += 1
                    if amounts:
                        dated_with_amount += 1
                    if len(amounts) >= 2:
                        multi_amount += 1
                        flagged["Q8 dated line with 2+ amounts"].append(f"p{pno}: {t}")
                    prev_was_txn = True
                elif prev_was_txn and not amounts and not HEADER_RE.search(t):
                    continuation += 1
                    flagged["Q7 possible wrapped description"].append(f"p{pno}: {t}")
                else:
                    prev_was_txn = False
                if HEADER_RE.search(t):
                    cols = ", ".join(f"{w['text']}@{w['x0']:.1f}-{w['x1']:.1f}" for w in ln)
                    flagged["header rows (word@x0-x1)"].append(
                        f"p{pno} top={ln[0]['top']:.1f}: {cols}"
                    )
                if CARD_RE.search(t):
                    flagged["Q9 card / cardholder lines"].append(f"p{pno}: {t}")
                if CONTINUED_RE.search(t):
                    flagged["Q6 continued / page-of lines"].append(
                        f"p{pno} top={ln[0]['top']:.1f}: {t}"
                    )
                low = t.lower()
                for kw in TOTAL_KEYWORDS:
                    if kw in low:
                        totals_found[kw] += 1
                        flagged[f"Q10 '{kw}'"].append(f"p{pno}: {t}")
                if FOREIGN_RE.search(t):
                    flagged["Q13 foreign currency / fx lines"].append(f"p{pno}: {t}")
                if any(amount_style(a) != "plain" for a in amounts):
                    flagged["Q12 lines with signed/CR amounts"].append(f"p{pno}: {t}")
            p.update(
                dated_lines=dated,
                dated_lines_with_amount=dated_with_amount,
                dated_lines_with_2plus_amounts=multi_amount,
                possible_wrapped_lines=continuation,
            )

            # Q5: tables, default (ruled lines) and text strategies.
            for strategy, settings in (
                ("lines", {}),
                ("text", {"vertical_strategy": "text", "horizontal_strategy": "text"}),
            ):
                tables = page.extract_tables(settings) if settings else page.extract_tables()
                shapes = []
                for ti, tbl in enumerate(tables):
                    dated_rows = sum(
                        1
                        for row in tbl
                        if row and row[0] and leading_date_format(str(row[0]).strip())
                    )
                    shapes.append(
                        {
                            "rows": len(tbl),
                            "cols": max((len(r) for r in tbl), default=0),
                            "rows_with_leading_date": dated_rows,
                        }
                    )
                    tables_dump.append(f"=== page {pno} strategy={strategy} table {ti} ===")
                    tables_dump.extend(
                        " | ".join("" if c is None else str(c) for c in row) for row in tbl
                    )
                p[f"tables_{strategy}"] = shapes

            # Q6 input: lines (digits masked) for cross-page repetition.
            line_norms_by_page.append({re.sub(r"\d", "#", s) for s in cl_lines})

            pages.append(p)
            all_text_dump.append(f"===== page {pno} extract_text() =====\n{text}")
            lines_dump.append(f"===== page {pno} clustered lines (top | x0:word ...) =====")
            for ln in lines:
                lines_dump.append(
                    f"{ln[0]['top']:7.1f} | " + "  ".join(f"{w['x0']:.0f}:{w['text']}" for w in ln)
                )
            if pno == 1:
                rows = ["text\tx0\tx1\ttop\tbottom"] + [
                    f"{w['text']}\t{w['x0']:.2f}\t{w['x1']:.2f}\t{w['top']:.2f}\t{w['bottom']:.2f}"
                    for w in words
                ]
                (dump / "page1_words.tsv").write_text("\n".join(rows) + "\n")

    repeated = Counter(s for page_set in line_norms_by_page for s in page_set)
    repeated_lines = sorted(
        s for s, n in repeated.items() if n >= 2 and len(line_norms_by_page) > 1
    )
    flagged["Q6 lines repeated on 2+ pages (digits as #)"] = repeated_lines

    out["pages"] = pages
    out["date_formats_at_line_start"] = dict(date_formats)
    out["amount_styles"] = dict(amount_styles)
    out["total_keywords_found"] = dict(totals_found)
    out["repeated_line_patterns"] = len(repeated_lines)
    out["flag_counts"] = {k: len(v) for k, v in flagged.items()}

    (dump / "summary.json").write_text(json.dumps(out, indent=2))
    (dump / "extract_text.txt").write_text("\n".join(all_text_dump))
    (dump / "lines.txt").write_text("\n".join(lines_dump) + "\n")
    (dump / "tables.txt").write_text("\n".join(tables_dump) + "\n")
    (dump / "flagged.txt").write_text(
        "\n".join(f"## {k} ({len(v)})\n" + "\n".join(v) + "\n" for k, v in flagged.items())
    )
    out["dump_dir"] = str(dump)
    return out


def print_summary(r: dict) -> None:
    """Counts only: never prints statement text."""
    print(f"\n== {r['file']} ==")
    print(f"pages={r['page_count']} encrypted={r['encrypted']} producer={r['metadata_producer']!r}")
    for p in r["pages"]:
        tl = [
            f"{t['rows']}x{t['cols']}({t['rows_with_leading_date']} dated)"
            for t in p["tables_lines"]
        ]
        tt = [
            f"{t['rows']}x{t['cols']}({t['rows_with_leading_date']} dated)"
            for t in p["tables_text"]
        ]
        print(
            f"  p{p['page']}: chars={p['chars']} words={p['words']} text_layer={p['text_layer']} "
            f"blank={p['blank']} images={p['images']} "
            f"order_identical={p['reading_order_identical']} sim={p['reading_order_similarity']} "
            f"dated={p['dated_lines']} dated+amt={p['dated_lines_with_amount']} "
            f"2+amt={p['dated_lines_with_2plus_amounts']} wrapped?={p['possible_wrapped_lines']} "
            f"tables_lines={tl} tables_text={tt}"
        )
    print(f"  date formats: {r['date_formats_at_line_start']}")
    print(f"  amount styles: {r['amount_styles']}")
    print(f"  total keywords: {r['total_keywords_found']}")
    print(f"  flags: {r['flag_counts']}")
    print(f"  detail (contains real text, gitignored): {r['dump_dir']}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("paths", nargs="+", type=Path, help="PDF files or folders of PDFs")
    ap.add_argument("--dump-dir", type=Path, default=Path("private/probe-output"))
    args = ap.parse_args(argv)

    pdfs = sorted(
        f
        for p in args.paths
        for f in ([p] if p.is_file() else p.glob("*.pdf"))
        if f.suffix.lower() == ".pdf"
    )
    if not pdfs:
        print("no PDFs found", file=sys.stderr)
        return 2
    missing_text = False
    for pdf in pdfs:
        r = probe(pdf, args.dump_dir)
        print_summary(r)
        no_text = [p["page"] for p in r["pages"] if not p["text_layer"] and not p["blank"]]
        if no_text:
            missing_text = True
            print(
                f"  !! pages {no_text} have content but no text layer: STOP (no OCR in this spike)"
            )
    return 1 if missing_text else 0


if __name__ == "__main__":
    raise SystemExit(main())
