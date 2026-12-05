"""Build word lists by hand, to test parsing edge cases the real statements never show."""

from __future__ import annotations

from statements.extraction.extract import Word

HEADER = [
    ("Processed", 45.4, 87.5),
    ("Transaction", 102.0, 150.6),
    ("Used", 158.7, 179.8),
    ("Transaction", 192.8, 241.3),
    ("Details", 243.4, 271.9),
    ("Amount", 417.2, 451.5),
    ("($A)", 453.6, 470.6),
    ("Balance", 520.3, 552.8),
]


def w(text: str, x0: float, x1: float, top: float) -> Word:
    return Word(text, x0, x1, top, top + 8)


def header(top: float) -> list[Word]:
    return [w(t, a, b, top) for t, a, b in HEADER]


def summary_page(
    opening: int = 100_000, debits: int = 0, credits: int = 0, closing: int = 100_000
) -> list[Word]:
    def m(c: int) -> str:
        return f"${c // 100:,}.{c % 100:02d}"

    words = [
        w("STATEMENT", 355, 400, 113.8),
        w("PERIOD:", 415, 440, 113.8),
        w("04/12/25", 457, 490, 113.8),
        w("to", 506, 515, 113.8),
        w("03/01/26", 519, 550, 113.8),
        w("ACCOUNT", 363, 400, 128.2),
        w("NUMBER:", 414, 450, 128.2),
        w("9999-8888-7777-6666", 460, 550, 128.2),
    ]
    for top, label, value in (
        (297.3, "Opening Balance", opening),
        (332.9, "Purchases, Cash Advances & Other Debits", debits),
        (367.5, "Interest Charges", 0),
        (401.8, "Payments & Other Credits", credits),
        (437.5, "Closing Balance", closing),
    ):
        x = 67.0
        for tok in label.split():
            words.append(w(tok, x, x + 6 * len(tok), top))
            x += 6 * len(tok) + 4
        words.append(w(m(value), 280, 320, top))
    return words


def row(
    top: float,
    proc: str,
    txn: str,
    card: str,
    desc: str,
    amount_words: list[tuple[str, float, float]],
    bal: str,
) -> list[Word]:
    out = [w(proc, 45, 90, top), w(txn, 102, 147, top), w(card, 159, 175, top)]
    x = 193.0
    for tok in desc.split():
        out.append(w(tok, x, x + 6 * len(tok), top))
        x += 6 * len(tok) + 4
    out += [w(t, a, b, top) for t, a, b in amount_words]
    out.append(w(bal, 515, 552.8, top))
    return out


def continuation(top: float, desc: str) -> list[Word]:
    out, x = [], 193.0
    for tok in desc.split():
        out.append(w(tok, x, x + 6 * len(tok), top))
        x += 6 * len(tok) + 4
    return out
