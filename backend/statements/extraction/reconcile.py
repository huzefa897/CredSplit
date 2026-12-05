"""Reconciliation: independent checks on a Statement, each pass/fail plus offending row indices.

Independent of the extraction engine: it reads only the Statement and plain text lines per page
(from `extract.raw_text_lines`), and never trusts the parser's own counts.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from .anz import DATE_START, UNPARSED
from .model import Kind, Statement, Transaction


@dataclass(frozen=True)
class CheckResult:
    name: str
    passed: bool
    detail: str
    rows: list[int] = field(default_factory=list)  # indices into statement.transactions


@dataclass(frozen=True)
class ReconciliationReport:
    checks: list[CheckResult]

    @property
    def passed(self) -> bool:
        return all(c.passed for c in self.checks)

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


# Every total the ANZ summary prints. A missing one means the figure was not read, so there is
# nothing to compare that sum against: that must fail, never pass quietly. Per issuer: revisit
# when a second parser lands.
REQUIRED_TOTALS = ("debits", "interest", "credits")


def declared_totals(stmt: Statement) -> CheckResult:
    """Sums by kind match every total the statement declares, and every expected total is there."""
    name = "declared_totals"
    missing = [k for k in REQUIRED_TOTALS if k not in stmt.declared_totals]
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
    pool: list[tuple[int, str, int | None]] = [  # (page, normalised first line, row index or None)
        (t.page, _norm(t.source_text.split("\n")[0]), i) for i, t in enumerate(stmt.transactions)
    ]
    unparsed = [s for s in stmt.skipped if s.reason.startswith(UNPARSED)]
    pool += [(s.page, _norm(s.text), None) for s in stmt.skipped if DATE_START.match(s.text)]
    missing = 0
    for pno, lines in enumerate(raw_pages, 1):
        for line in lines:
            if not DATE_START.match(line.strip()):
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
                missing += 1
            else:
                pool.pop(hit)
    phantom = [i for (_, _, i) in pool if i is not None]
    problems = []
    if missing:
        problems.append(f"{missing} dated line(s) in the PDF text are neither parsed nor logged")
    if phantom:
        problems.append(f"{len(phantom)} parsed row(s) have no matching line in the PDF text")
    if unparsed:
        problems.append(f"{len(unparsed)} dated line(s) could not be parsed")
    return CheckResult(
        name, not problems, "; ".join(problems) or "every dated line is accounted for", phantom
    )


def _fmt(cents: int) -> str:
    return f"{abs(cents) // 100:,}.{abs(cents) % 100:02d}"


def _fields_match_source(t: Transaction) -> bool:
    """Structured fields must agree with the exact text they were read from (guards later edits)."""
    src = _norm(t.source_text)
    tokens = set(t.source_text.split())
    if not t.description_raw.split() or not all(tok in tokens for tok in t.description_raw.split()):
        return False
    if _norm(_fmt(t.amount_cents)) not in src:
        return False
    if t.balance_cents is not None and _norm(_fmt(t.balance_cents)) not in src:
        return False
    first = t.source_text.split()[0] if t.source_text.split() else ""
    return not DATE_START.match(first) or first == t.date.strftime("%d/%m/%Y")


def row_sanity(stmt: Statement) -> CheckResult:
    """Date within the period, non-zero amount, non-empty description, <= 2 decimals, page order,
    and fields that agree with their own source text."""
    bad: set[int] = set()
    prev_pos: tuple[int, int] | None = None
    for i, t in enumerate(stmt.transactions):
        if not (stmt.period_start <= t.date <= stmt.period_end):
            bad.add(i)
        if t.amount_cents == 0 or not t.description_raw.strip():
            bad.add(i)
        if re.search(r"\d\.\d{3,}", t.source_text):  # more than 2 decimals in the original text
            bad.add(i)
        if not _fields_match_source(t):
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
