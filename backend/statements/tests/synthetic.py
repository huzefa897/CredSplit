"""Fully synthetic statement PDFs in the same layout as the real ANZ statement.

Invented merchants, invented card digits, invented amounts. Only positions are copied from the
real layout
(Phase 0 probe). Built with reportlab, so no real data is ever involved.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from statements.extraction.model import Kind

PAGE_H = A4[1]
FONT, SIZE = "Helvetica", 8.5
X_PROC, X_TXN, X_CARD, X_DESC = 45, 102, 159, 193
X_AMT_R, X_BAL_R, X_CR = 470.6, 552.8, 473
PITCH = 12.35
FIRST_ROW_TOP_P2, FIRST_ROW_TOP_NEXT = 244.1, 128.7
CAP_P2, CAP_NEXT = 16, 22
PERIOD_TEXT = "04/12/25 to 03/01/26"
PERIOD = (date(2025, 12, 4), date(2026, 1, 3))
OPENING = 100_000


@dataclass(frozen=True)
class SynRow:
    processed: str  # dd/mm/yyyy
    txn: str
    card: str
    desc: str
    cents: int  # signed: negative = credit
    kind: Kind
    extra: tuple[str, ...] = ()


def d(s: str) -> date:
    return date(int(s[6:]), int(s[3:5]), int(s[:2]))


def money(c: int) -> str:
    return f"${abs(c) // 100:,}.{abs(c) % 100:02d}"


def default_rows() -> list[SynRow]:
    P = Kind.PURCHASE
    rows = [
        SynRow("04/12/2025", "02/12/2025", "9001", "ACME GROCER 0001 TESTVILLE", 4590, P),
        SynRow("04/12/2025", "03/12/2025", "9002", "FAKE CAFE SPRINGFIELD", 450, P),
        SynRow(
            "04/12/2025", "03/12/2025", "9002", "FAKE CAFE SPRINGFIELD", 450, P
        ),  # twin: must both survive
        SynRow("05/12/2025", "04/12/2025", "9001", "QUICKFUEL STATION 12 NOWHERE", 8890, P),
        SynRow("08/12/2025", "08/12/2025", "9000", "PAYMENT - THANK YOU", -50000, Kind.PAYMENT),
        SynRow("08/12/2025", "06/12/2025", "9001", "ACME GROCER 0001 TESTVILLE", 1890, P),
        SynRow("08/12/2025", "06/12/2025", "9002", "NOT REAL ELECTRONICS PTY LTD", 18900, P),
        SynRow("10/12/2025", "09/12/2025", "9001", "MADE UP BOOKSHOP 123456", 123456, P),
        SynRow("12/12/2025", "10/12/2025", "9002", "SQ *TEST CAFE SPRINGFIELD", 450, P),
        SynRow("15/12/2025", "12/12/2025", "9001", "REFUND ACME GROCER 0001", -2500, Kind.REFUND),
        SynRow("18/12/2025", "18/12/2025", "9000", "PROMOTION BONUS CREDIT", -5000, Kind.OTHER),
    ]
    day = 19
    for i in range(30):  # deterministic filler: purchases spread over 19/12 .. 02/01
        offset = i // 2
        dd, mm, yy = (
            (day + offset, 12, 2025) if day + offset <= 31 else (day + offset - 31, 1, 2026)
        )
        proc = f"{dd:02d}/{mm:02d}/{yy}"
        rows.append(
            SynRow(
                proc,
                proc,
                "9001" if i % 3 else "9002",
                f"TEST MARKET {100 + i} SAMPLETOWN",
                1000 + 137 * i,
                P,
            )
        )
    rows.append(SynRow("31/12/2025", "31/12/2025", "9000", "ANNUAL FEE", 9000, Kind.FEE))
    rows.append(
        SynRow("31/12/2025", "31/12/2025", "9000", "PURCHASE INTEREST", 1234, Kind.INTEREST)
    )
    rows.append(SynRow("03/01/2026", "02/01/2026", "9002", "FAKE CAFE SPRINGFIELD", 450, P))
    rows.sort(key=lambda r: d(r.processed))  # processed dates ascend, as on a real statement
    return rows


def with_balances(rows: list[SynRow], opening: int = OPENING) -> list[tuple[SynRow, int]]:
    out, bal = [], opening
    for r in rows:
        bal += r.cents
        out.append((r, bal))
    return out


def declared(rows: list[SynRow]) -> dict[str, int]:
    interest = sum(r.cents for r in rows if r.kind is Kind.INTEREST)
    return {
        "debits": sum(r.cents for r in rows if r.cents > 0) - interest,
        "interest": interest,
        "credits": -sum(r.cents for r in rows if r.cents < 0),
    }


def build_pdf(
    path: Path,
    rows: list[SynRow],
    opening: int = OPENING,
    declared_override: dict[str, int] | None = None,
    split_dollar: bool = False,
    split_figures: bool = False,
) -> None:
    decl = {**declared(rows), **(declared_override or {})}
    closing = opening + sum(r.cents for r in rows)
    c = canvas.Canvas(str(path), pagesize=A4)
    c.setFont(FONT, SIZE)

    def text(x: float, top: float, s: str) -> None:
        c.drawString(x, PAGE_H - top - 7, s)

    def rtext(x1: float, top: float, s: str) -> None:
        c.drawRightString(x1, PAGE_H - top - 7, s)

    def figure(x1: float, top: float, s: str) -> None:
        """A right-aligned money figure; with `split_figures` the cents are a separate word."""
        if not split_figures:
            rtext(x1, top, s)
            return
        cents = s[-2:]
        rtext(x1, top, cents)
        rtext(x1 - c.stringWidth(cents, FONT, SIZE) - 4, top, s[:-2])  # "$45." + "90"

    # Slots: each row (and each wrapped extra line) takes one pitch. A row never splits from its
    # extra lines.
    pages: list[list[tuple[SynRow, int]]] = [[]]
    used = 0
    for item in with_balances(rows, opening):
        need = 1 + len(item[0].extra)
        cap = CAP_P2 if len(pages) == 1 else CAP_NEXT
        if used + need > cap:
            pages.append([])
            used = 0
        pages[-1].append(item)
        used += need
    total_pages = 1 + len(pages) + 1  # summary + table pages + trailing blank page

    # Page 1: summary (two columns, as on the real statement)
    text(302, 91.8, "SYNTH CARD REWARDS PLATINUM")
    text(355, 113.8, f"STATEMENT PERIOD: {PERIOD_TEXT}")
    text(363, 128.2, "ACCOUNT NUMBER: 9999-8888-7777-6666")
    text(370, 192.6, "Minimum Monthly Payment")
    rtext(540, 192.6, "$25.00")
    text(370, 264.4, "Credit Limit")
    rtext(540, 264.4, "$6,000.00")
    for top, label, x, value in (
        (297.3, "Opening Balance", 264, opening),
        (332.9, "Purchases, Cash Advances & Other Debits", 277, decl["debits"]),
        (367.5, "Interest Charges", 300, decl["interest"]),
        (401.8, "Payments & Other Credits", 277, decl["credits"]),
        (437.5, "Closing Balance", 262, closing),
    ):
        text(67, top, label)
        if split_dollar:  # "$" and the digits as separate words, e.g. "$ 999,999.00"
            text(x, top, "$")
            text(x + 8, top, money(value)[1:])
        else:
            text(x, top, money(value))
    text(363, 332.9, "activate an eligible card and make future")
    text(
        57,
        567.1,
        "If you make no additional charges using You will pay off the Closing Balance shown on",
    )
    text(544, 811, f"Page 1 of {total_pages}")
    c.showPage()
    c.setFont(FONT, SIZE)

    for pi, page_rows in enumerate(pages):
        first = pi == 0
        text(260, 23.7, "SYNTH CARD REWARDS PLATINUM")
        text(363, 50.5 if first else 49.7, "ACCOUNT NUMBER: 9999-8888-7777-6666")
        text(296, 67.5, "Please check this statement of account carefully and immediately notify")
        if first:
            text(45, 115.6, "Interest Rates")
            text(45, 131.6, "Purchases Interest Rate 20.00% p.a (0.0548% daily)")
            text(45, 192.2, "Transaction Details")
            top_h1 = 219.6
            top = FIRST_ROW_TOP_P2
        else:
            top_h1 = 104.2
            top = FIRST_ROW_TOP_NEXT
        text(X_PROC, top_h1, "Date")
        text(X_TXN, top_h1, "Date of")
        text(X_CARD, top_h1, "Card")
        h2 = top_h1 + 11
        for x, s in (
            (45.4, "Processed"),
            (X_TXN, "Transaction"),
            (158.7, "Used"),
            (192.8, "Transaction"),
            (243.4, "Details"),
            (417.2, "Amount"),
            (453.6, "($A)"),
            (520.3, "Balance"),
        ):
            text(x, h2, s)
        for r, bal in page_rows:
            text(X_PROC, top, r.processed)
            text(X_TXN, top, r.txn)
            text(X_CARD, top, r.card)
            text(X_DESC, top, r.desc)
            figure(X_AMT_R, top, money(r.cents))
            if r.cents < 0:
                text(X_CR, top, "CR")
            figure(X_BAL_R, top, money(bal))
            top += PITCH
            for extra in r.extra:
                text(X_DESC, top, extra)
                top += PITCH
        if pi == len(pages) - 1:
            text(
                45,
                top + 6,
                "Please refer to the last four digits of your credit card to identify card used.",
            )
            text(45, top + 30, "IMPORTANT MESSAGES")
        if first:  # payment slip at the bottom of the first table page
            text(69, 659.6, "Cheque Particulars: Proceeds not available until cleared.")
            text(398, 671.8, "Drawer Bank Branch Amount")
            text(369, 727.8, "Subtotal")
            text(402, 727.8, "$")
            text(380, 773.3, "Total")
            text(402, 773.3, "$")
        text(544, 811, f"Page {pi + 2} of {total_pages}")
        c.showPage()
        c.setFont(FONT, SIZE)
    c.showPage()  # trailing blank page, as on three of the four real statements
    c.save()
