"""Reconciliation: independent checks on a Statement, each pass/fail plus offending row indices.

Independent of the extraction engine: it reads only the Statement and plain text lines per page
(`PdfContent.text_lines`), and never trusts the parser's own counts. Layout facts (what a dated
line looks like, which totals must be present) come from the statement's issuer, not from here.
"""

from __future__ import annotations

import dataclasses
import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date

from .issuers import get_issuer
from .model import (
    UNPARSED,
    Kind,
    SkippedLine,
    Statement,
    Transaction,
    UnmatchedLine,
    to_jsonable,
)


@dataclass(frozen=True)
class CheckResult:
    name: str
    passed: bool
    detail: str
    rows: list[int] = field(default_factory=list)  # indices into statement.transactions
    unmatched_lines: list[UnmatchedLine] = field(default_factory=list)  # coverage only


@dataclass(frozen=True)
class ReconciliationReport:
    checks: list[CheckResult]

    @property
    def passed(self) -> bool:
        return all(c.passed for c in self.checks)

    def as_dict(self) -> dict:
        return to_jsonable({"passed": self.passed, "checks": self.checks})

    def failed(self) -> list[str]:
        return [c.name for c in self.checks if not c.passed]


def balance_chain(stmt: Statement) -> CheckResult:
    """previous balance + amount == this row's balance. Pinpoints the exact wrong row."""
    name, txns = "balance_chain", stmt.transactions
    if not txns or all(t.balance_cents is None for t in txns):
        return CheckResult(name, True, "not applicable: statement has no running balance")
    if stmt.opening_balance_cents is None:
        return CheckResult(name, False, "opening balance missing, chain has no start")
    bad: list[int] = []
    prev = stmt.opening_balance_cents
    for i, t in enumerate(txns):
        if t.balance_cents is None:
            bad.append(i)
            continue
        if prev + t.amount_cents != t.balance_cents:
            bad.append(i)
        prev = t.balance_cents  # resync so one bad row is reported once, not cascaded
    if stmt.closing_balance_cents is not None and prev != stmt.closing_balance_cents:
        bad.append(len(txns) - 1)
    return CheckResult(name, not bad, f"{len(bad)} row(s) break the chain", sorted(set(bad)))


def statement_arithmetic(stmt: Statement) -> CheckResult:
    """opening + sum(rows) == closing."""
    name = "statement_arithmetic"
    if stmt.opening_balance_cents is None or stmt.closing_balance_cents is None:
        return CheckResult(name, False, "opening or closing balance missing")
    got = stmt.opening_balance_cents + sum(t.amount_cents for t in stmt.transactions)
    ok = got == stmt.closing_balance_cents
    return CheckResult(
        name, ok, f"opening + rows = {got}, statement closing = {stmt.closing_balance_cents}"
    )


def declared_totals(stmt: Statement) -> CheckResult:
    """Sums by kind match every total the statement declares, and every expected total is there.

    A required total that is missing means the figure was not read, so there is nothing to compare
    that sum against: that must fail, never pass quietly."""
    name = "declared_totals"
    missing = [k for k in get_issuer(stmt.issuer).required_totals if k not in stmt.declared_totals]
    if missing:
        return CheckResult(
            name, False, f"declared totals not read from the statement: {', '.join(missing)}"
        )
    t = stmt.transactions
    interest = sum(x.amount_cents for x in t if x.kind is Kind.INTEREST)
    got = {
        "interest": interest,
        "debits": sum(x.amount_cents for x in t if x.amount_cents > 0) - interest,
        "credits": -sum(x.amount_cents for x in t if x.amount_cents < 0),
    }
    unknown = [k for k in stmt.declared_totals if k not in got]
    if unknown:
        return CheckResult(name, False, f"declared totals with no rule to check them: {unknown}")
    wrong = {k: (got[k], v) for k, v in stmt.declared_totals.items() if got[k] != v}
    detail = (
        "; ".join(f"{k}: rows={a} declared={b}" for k, (a, b) in wrong.items())
        or "all declared totals match"
    )
    return CheckResult(name, not wrong, detail)


def _norm(s: str) -> str:
    return re.sub(r"\s+", "", s)


def coverage(stmt: Statement, raw_pages: list[list[str]]) -> CheckResult:
    """Every dated line in the raw page text is a parsed row or a logged skipped line, and back."""
    name = "coverage"
    dated_line = get_issuer(stmt.issuer).dated_line
    pool: list[tuple[int, str, int | None]] = [  # (page, normalised first line, row index or None)
        (t.page, _norm(t.source_text.split("\n")[0]), i) for i, t in enumerate(stmt.transactions)
    ]
    unparsed = [s for s in stmt.skipped if s.reason.startswith(UNPARSED)]
    pool += [(s.page, _norm(s.text), None) for s in stmt.skipped if dated_line.match(s.text)]
    unmatched: list[UnmatchedLine] = []
    for pno, lines in enumerate(raw_pages, 1):
        for index, line in enumerate(lines):
            if not dated_line.match(line.strip()):
                continue
            raw = _norm(line)
            hit = next(
                (
                    k
                    for k, (p, txt, _) in enumerate(pool)
                    if p == pno and txt and raw.startswith(txt)
                ),
                None,
            )
            if hit is None:
                unmatched.append(UnmatchedLine(pno, index, line))
            else:
                pool.pop(hit)
    phantom = [i for (_, _, i) in pool if i is not None]
    problems = []
    if unmatched:
        problems.append(
            f"{len(unmatched)} dated line(s) in the PDF text are neither parsed nor logged"
        )
    if phantom:
        problems.append(f"{len(phantom)} parsed row(s) have no matching line in the PDF text")
    if unparsed:
        problems.append(f"{len(unparsed)} dated line(s) could not be parsed")
    return CheckResult(
        name,
        not problems,
        "; ".join(problems) or "every dated line is accounted for",
        phantom,
        unmatched,
    )


def _fmt(cents: int) -> str:
    return f"{abs(cents) // 100:,}.{abs(cents) % 100:02d}"


# A whole money figure: not part of a longer number ("4.50" is not inside "14.50" or "1,234.50").
_FIGURE = re.compile(r"(?<![\d.,])(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}(?!\d)")


def _fields_match_source(t: Transaction, dated_line: re.Pattern[str]) -> bool:
    """Structured fields must agree with the exact text they were read from (guards later edits).

    The amount and balance must be the row's last two figures, in that order; the description's
    words must appear in the row's words in the same order; the date must be the row's first word.
    """
    first_line = t.source_text.split("\n")[0]
    figures = _FIGURE.findall(first_line)
    expected = [_fmt(t.amount_cents)] + ([] if t.balance_cents is None else [_fmt(t.balance_cents)])
    if figures[-len(expected) :] != expected:
        return False
    words = iter(t.source_text.split())
    description = t.description_raw.split()
    if not description or not all(word in words for word in description):  # in order, not a set
        return False
    first = t.source_text.split()[0] if t.source_text.split() else ""
    return not dated_line.match(first) or first == t.date.strftime("%d/%m/%Y")


def row_sanity(stmt: Statement) -> CheckResult:
    """Date within the period, non-zero amount, non-empty description, <= 2 decimals, page order,
    and fields that agree with their own source text."""
    dated_line = get_issuer(stmt.issuer).dated_line
    bad: set[int] = set()
    prev_pos: tuple[int, int] | None = None
    for i, t in enumerate(stmt.transactions):
        if not (stmt.period_start <= t.date <= stmt.period_end):
            bad.add(i)
        if t.amount_cents == 0 or not t.description_raw.strip():
            bad.add(i)
        if re.search(r"\d\.\d{3,}", t.source_text):  # more than 2 decimals in the original text
            bad.add(i)
        if not _fields_match_source(t, dated_line):
            bad.add(i)
        pos = (t.page, t.line_index)
        if prev_pos is not None and pos <= prev_pos:
            bad.add(i)
        prev_pos = pos
    return CheckResult(
        "row_sanity", not bad, f"{len(bad)} row(s) fail basic sanity checks", sorted(bad)
    )


def reconcile(stmt: Statement, raw_pages: list[list[str]]) -> ReconciliationReport:
    return ReconciliationReport(
        [
            balance_chain(stmt),
            statement_arithmetic(stmt),
            declared_totals(stmt),
            coverage(stmt, raw_pages),
            row_sanity(stmt),
        ]
    )


@dataclass(frozen=True)
class StatementHeader:
    """What a stored statement keeps besides its rows: enough to rebuild it and check it again.

    `skipped` holds only the deliberately skipped dated lines (the coverage check accounts for
    them). Dated lines the parser could not read are not kept: after a rebuild they show as
    unmatched PDF lines, which is how a person adds them as rows."""

    issuer: str
    account_last4: str | None
    period_start: date
    period_end: date
    opening_balance_cents: int | None
    closing_balance_cents: int | None
    declared_totals: dict[str, int] = field(default_factory=dict)
    skipped: tuple[SkippedLine, ...] = ()

    @classmethod
    def of(cls, stmt: Statement) -> StatementHeader:
        dated_line = get_issuer(stmt.issuer).dated_line
        return cls(
            issuer=stmt.issuer,
            account_last4=stmt.card_last4,
            period_start=stmt.period_start,
            period_end=stmt.period_end,
            opening_balance_cents=stmt.opening_balance_cents,
            closing_balance_cents=stmt.closing_balance_cents,
            declared_totals=dict(stmt.declared_totals),
            skipped=tuple(
                s
                for s in stmt.skipped
                if dated_line.match(s.text) and not s.reason.startswith(UNPARSED)
            ),
        )


def statement_from_rows(header: StatementHeader, rows: Sequence[Transaction]) -> Statement:
    """Rebuild a Statement from stored values, so the checks can run again without the PDF."""
    return Statement(
        issuer=header.issuer,
        card_last4=header.account_last4,
        period_start=header.period_start,
        period_end=header.period_end,
        opening_balance_cents=header.opening_balance_cents,
        closing_balance_cents=header.closing_balance_cents,
        declared_totals=dict(header.declared_totals),
        transactions=list(rows),
        skipped=list(header.skipped),
    )


def align_to_text_lines(stmt: Statement, raw_pages: list[list[str]]) -> Statement:
    """Give every row the index of its line in the PDF's plain text, not in the parser's own
    clustering of words. A row a person adds from an unmatched line is positioned by that same
    index, so the page-order check treats parsed and added rows alike."""
    dated_line = get_issuer(stmt.issuer).dated_line
    next_from: dict[int, int] = {}
    aligned: list[Transaction] = []
    for t in stmt.transactions:
        lines = raw_pages[t.page - 1] if 0 < t.page <= len(raw_pages) else []
        first = _norm(t.source_text.split("\n")[0])
        found = next(
            (
                i
                for i in range(next_from.get(t.page, 0), len(lines))
                if dated_line.match(lines[i].strip())
                and first
                and _norm(lines[i]).startswith(first)
            ),
            None,
        )
        if found is None:
            aligned.append(t)
            continue
        next_from[t.page] = found + 1
        aligned.append(dataclasses.replace(t, line_index=found))
    return dataclasses.replace(stmt, transactions=aligned)
