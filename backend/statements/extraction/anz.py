"""ANZ Rewards credit card statement parser.

Every layout assumption below comes from the Phase 0 probe (see FINDINGS.md).
Rows are rebuilt from word coordinates; column bands come from each page's own header row.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date
from typing import Protocol

from .dates import parse_date
from .extract import Coord, Word, cluster_lines
from .kinds import classify
from .model import SkippedLine, Statement, Transaction
from .money import parse_money

UNPARSED = "UNPARSED: "  # reason prefix for lines that look like rows but could not be parsed

DATE_FULL = re.compile(r"^\d{2}/\d{2}/\d{4}$")
DATE_START = re.compile(r"^\d{2}/\d{2}/\d{4}\b")
FOOTER = re.compile(r"^Page \d+ of \d+$")
END_MARKERS = (
    "please refer to the last four digits",
    "cheque particulars",
)  # end of the table on a page
# Page 1: summary labels sit in the left column (x0 < 350); the right column starts at x0 = 363.
SUMMARY_LEFT_MAX_X = 350
SUMMARY_LABELS = {
    "opening balance": "opening",
    "purchases, cash advances & other debits": "debits",
    "interest charges": "interest",
    "payments & other credits": "credits",
    "closing balance": "closing",
}
AMOUNT_SPLIT_PAD = (
    20  # amount values end at most ~10 pt right of the "($A)" header; balance starts well after
)
RIGHT_MARGIN_PAD = (
    10  # words right of the Balance header edge (document reference codes) are ignored
)
BAND_PAD = 5


class Parser(Protocol):
    issuer: str

    def parse(self, pages: list[list[Word]]) -> Statement: ...


def _text(line: list[Word]) -> str:
    return " ".join(w.text for w in line)


@dataclass(frozen=True)
class Bands:
    """Column x-positions taken from the header row of one page."""

    txn_date: Coord
    card: Coord
    details: Coord
    amount: Coord
    amount_split: Coord
    right_edge: Coord

    def of(self, w: Word) -> str | None:
        if w.x0 > self.right_edge:
            return None
        if w.x0 >= self.amount - BAND_PAD:
            return "balance" if w.x1 > self.amount_split else "amount"
        for name, x in (("desc", self.details), ("card", self.card), ("txn_date", self.txn_date)):
            if w.x0 >= x - BAND_PAD:
                return name
        return "processed"


def _find_header(lines: list[list[Word]]) -> tuple[int, Bands] | None:
    for i, ln in enumerate(lines):
        t = [w.text for w in ln]
        if (
            len(t) >= 7
            and t[:3] == ["Processed", "Transaction", "Used"]
            and t[-1] == "Balance"
            and "Amount" in t
        ):
            amount = next(w for w in ln if w.text == "Amount")
            unit = next((w for w in ln if w.text.startswith("($")), amount)
            return i, Bands(
                txn_date=ln[1].x0,
                card=ln[2].x0,
                details=ln[3].x0,
                amount=amount.x0,
                amount_split=unit.x1 + AMOUNT_SPLIT_PAD,
                right_edge=ln[-1].x1 + RIGHT_MARGIN_PAD,
            )
    return None


@dataclass
class _Row:
    page: int
    line_index: int
    processed: date
    txn_date: date | None
    card: str | None
    description: str
    amount: int
    balance: int | None
    source: str
    extra: list[str] = field(default_factory=list)


def _parse_row(
    ln: list[Word], bands: Bands, period: tuple[date, date], page: int, idx: int
) -> _Row:
    cells: dict[str, list[Word]] = {}
    for w in ln:
        band = bands.of(w)
        if band:
            cells.setdefault(band, []).append(w)

    def join(name: str, sep: str) -> str:
        return sep.join(w.text for w in cells.get(name, []))

    # Amount cells are joined with no separator: the PDF can split "$10.00CR" as "$10.00C" + "R".
    amount_text, balance_text = join("amount", ""), join("balance", "")
    if not amount_text:
        raise ValueError("no amount in the amount column")
    txn_text, card = join("txn_date", ""), join("card", "")
    return _Row(
        page=page,
        line_index=idx,
        processed=parse_date(join("processed", ""), period),
        txn_date=parse_date(txn_text, period) if txn_text else None,
        card=card or None,
        description=join("desc", " "),
        amount=parse_money(amount_text),
        balance=parse_money(balance_text) if balance_text else None,
        source=" ".join(w.text for w in ln if bands.of(w)),
    )


class AnzParser:
    issuer = "ANZ"

    def parse(self, pages: list[list[Word]]) -> Statement:
        all_lines = [cluster_lines(p) for p in pages]
        period, card_last4, summary, problems = self._summary(all_lines)
        stmt = Statement(
            issuer=self.issuer,
            card_last4=card_last4,
            period_start=period[0],
            period_end=period[1],
            opening_balance_cents=summary.get("opening"),
            closing_balance_cents=summary.get("closing"),
            declared_totals={
                k: v for k, v in summary.items() if k in ("debits", "interest", "credits")
            },
        )
        stmt.warnings.extend(problems)
        for key in SUMMARY_LABELS.values():
            if key not in summary:
                stmt.warnings.append(f"summary figure not found on the statement: {key}")

        rows: list[_Row] = []
        for pno, lines in enumerate(all_lines, 1):
            self._parse_page(pno, lines, period, rows, stmt)
        stmt.transactions = [
            Transaction(
                date=r.processed,
                description_raw=" ".join([r.description, *r.extra]).strip(),
                amount_cents=r.amount,
                kind=classify(" ".join([r.description, *r.extra]), r.amount),
                page=r.page,
                line_index=r.line_index,
                source_text="\n".join([r.source, *r.extra]),
                balance_cents=r.balance,
                transaction_date=r.txn_date,
                card_last4=r.card,
            )
            for r in rows
        ]
        return stmt

    def _summary(
        self, all_lines: list[list[list[Word]]]
    ) -> tuple[tuple[date, date], str | None, dict[str, int], list[str]]:
        period: tuple[date, date] | None = None
        card: str | None = None
        summary: dict[str, int] = {}
        problems: list[str] = []
        for lines in all_lines:
            for ln in lines:
                text = _text(ln)
                if period is None and "STATEMENT PERIOD:" in text:
                    found = re.findall(r"\b\d{2}/\d{2}/\d{2}\b", text.split("STATEMENT PERIOD:")[1])
                    if len(found) == 2:
                        period = (parse_date(found[0]), parse_date(found[1]))
                m = re.search(r"ACCOUNT NUMBER:\s*([\d-]+)", text)
                if card is None and m:
                    card = re.sub(r"\D", "", m.group(1))[-4:] or None
                left = [w for w in ln if w.x0 < SUMMARY_LEFT_MAX_X]
                left_text = _text(left)
                for label, key in SUMMARY_LABELS.items():
                    if key in summary or not left_text.lower().startswith(label):
                        continue
                    # Everything after the label is the figure, so "$" and the digits may be
                    # separate words ("$ 999,999.00"). parse_money ignores the spaces.
                    figure = left_text[len(label) :]
                    try:
                        summary[key] = parse_money(figure)
                    except ValueError:
                        if any(ch.isdigit() for ch in figure):  # looked like a figure, unreadable
                            problems.append(f"summary figure could not be read: {key}")
        if period is None:
            raise ValueError("statement period not found (is this an ANZ statement?)")
        return period, card, summary, problems

    def _parse_page(
        self,
        pno: int,
        lines: list[list[Word]],
        period: tuple[date, date],
        rows: list[_Row],
        stmt: Statement,
    ) -> None:
        def skip(i: int, text: str, reason: str) -> None:
            stmt.skipped.append(SkippedLine(pno, i, text, reason))

        found = _find_header(lines)
        if found is None:
            for i, ln in enumerate(lines):
                if DATE_START.match(_text(ln)):
                    skip(
                        i, _text(ln), UNPARSED + "dated line on a page without a transaction header"
                    )
            if lines:
                skip(-1, f"({len(lines)} lines)", "page has no transaction table header: ignored")
            return

        hi, bands = found
        ended = False
        for i, ln in enumerate(lines):
            text = _text(ln)
            if i <= hi:
                skip(i, text, "above the transaction table (banner, notice, rates, column header)")
            elif ended:
                skip(i, text, "after the end of the table (messages, payment slip, footer)")
            elif text.lower().startswith(END_MARKERS):
                ended = True
                skip(i, text, "end-of-table marker")
            elif bands.of(ln[0]) == "processed" and DATE_FULL.match(ln[0].text):
                try:
                    rows.append(_parse_row(ln, bands, period, pno, i))
                except ValueError as e:
                    skip(i, text, UNPARSED + str(e))
            elif rows and all(bands.of(w) == "desc" for w in ln) and not FOOTER.match(text):
                rows[-1].extra.append(
                    text
                )  # wrapped description: merge into the row above (may span a page)
            else:
                skip(i, text, "non-transaction line inside the table (footer, reference code)")
