"""Golden tests: the synthetic statement extracts to exactly the expected rows, all checks pass."""

import pytest

from statements.extraction.extract import read_pdf
from statements.extraction.reconcile import reconcile
from statements.services import parse_pdf

from .synthetic import OPENING, PERIOD, SynRow, build_pdf, d, default_rows, with_balances


def expected(rows):
    return [
        (d(r.processed), d(r.txn), r.card, " ".join([r.desc, *r.extra]), r.cents, r.kind, bal)
        for r, bal in with_balances(rows)
    ]


def got(stmt):
    return [
        (
            t.date,
            t.transaction_date,
            t.card_last4,
            t.description_raw,
            t.amount_cents,
            t.kind,
            t.balance_cents,
        )
        for t in stmt.transactions
    ]


@pytest.mark.parametrize("engine", ["pdfplumber", "pymupdf"])
def test_synthetic_statement_extracts_exactly(synthetic_pdf, engine):
    stmt = parse_pdf(synthetic_pdf, engine)
    assert got(stmt) == expected(default_rows())
    assert (stmt.period_start, stmt.period_end) == PERIOD
    assert stmt.opening_balance_cents == OPENING
    assert stmt.card_last4 == "6666"
    assert stmt.warnings == []
    report = reconcile(stmt, read_pdf(synthetic_pdf).text_lines)
    assert report.passed, [(c.name, c.detail) for c in report.checks if not c.passed]
    assert [c.name for c in report.checks] == [
        "balance_chain",
        "statement_arithmetic",
        "declared_totals",
        "coverage",
        "row_sanity",
    ]


def test_every_kind_is_classified(parsed):
    stmt, _ = parsed
    assert {t.kind.value for t in stmt.transactions} == {
        "purchase",
        "refund",
        "payment",
        "fee",
        "interest",
        "other",
    }


def test_skipped_lines_are_logged_with_reasons(parsed):
    stmt, _ = parsed
    assert stmt.skipped and all(s.reason for s in stmt.skipped)
    assert not [s for s in stmt.skipped if s.reason.startswith("UNPARSED")]


def test_wrapped_description_fixture(tmp_path):
    rows = default_rows()
    rows[5] = SynRow(*[*vars(rows[5]).values()][:-1], extra=("WRAPPED SECOND LINE",))
    pdf = tmp_path / "wrapped.pdf"
    build_pdf(pdf, rows)
    stmt = parse_pdf(pdf, "pdfplumber")
    assert got(stmt) == expected(rows)
    assert stmt.transactions[5].description_raw.endswith("WRAPPED SECOND LINE")
    assert reconcile(stmt, read_pdf(pdf).text_lines).passed


def test_wrong_declared_total_in_pdf_fails_reconciliation(tmp_path):
    pdf = tmp_path / "wrong_total.pdf"
    build_pdf(pdf, default_rows(), declared_override={"debits": 1})
    report = reconcile(parse_pdf(pdf, "pdfplumber"), read_pdf(pdf).text_lines)
    assert "declared_totals" in report.failed()


def test_wrong_closing_balance_in_pdf_fails_reconciliation(tmp_path):
    pdf = tmp_path / "wrong_open.pdf"
    build_pdf(pdf, default_rows(), opening=OPENING)
    stmt = parse_pdf(pdf, "pdfplumber")
    stmt.closing_balance_cents += 1
    report = reconcile(stmt, read_pdf(pdf).text_lines)
    assert {"statement_arithmetic", "balance_chain"} <= set(report.failed())
