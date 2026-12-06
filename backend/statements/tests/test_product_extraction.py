"""What the product flow needs from the extraction core (phase 03, T1): which issuer a PDF is,
which kinds are a guess, which PDF lines no row accounts for, and rebuilding a statement from
stored rows so the same five checks can run again after a correction."""

import dataclasses

import pytest

from statements.extraction import PARSER_VERSION
from statements.extraction.issuers import ISSUERS, identify_issuer
from statements.extraction.kinds import classify, classify_with_confidence
from statements.extraction.model import Kind, SkippedLine
from statements.extraction.reconcile import (
    StatementHeader,
    align_to_text_lines,
    reconcile,
    statement_from_rows,
)

from .synthetic import default_rows


def header_of(stmt):
    return StatementHeader.of(stmt)


# --- issuer identification -------------------------------------------------------------------


def test_the_synthetic_statement_is_identified_as_anz(parsed):
    _, raw = parsed
    assert identify_issuer(raw) is ISSUERS["ANZ"]


@pytest.mark.parametrize(
    "lines",
    [
        [],
        [[]],
        [["Some other bank", "STATEMENT PERIOD: 01/01/25 to 31/01/25"]],
        [["Just a letter", "Dear customer, your account is in good standing."]],
    ],
)
def test_other_documents_are_not_identified(lines):
    assert identify_issuer(lines) is None


def test_markers_must_be_on_the_first_page(parsed):
    _, raw = parsed
    assert identify_issuer([["nothing here"], *raw[:1], *raw[1:]]) is None
    assert identify_issuer(raw[:1]) is ISSUERS["ANZ"]


# --- kind confidence ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("description", "cents", "kind", "needs_review"),
    [
        ("PAYMENT - THANK YOU", -50000, Kind.PAYMENT, False),
        ("PURCHASE INTEREST", 1234, Kind.INTEREST, False),
        ("ANNUAL FEE", 9000, Kind.FEE, False),
        ("REFUND ACME GROCER", -2500, Kind.REFUND, False),
        ("PROMOTION BONUS CREDIT", -5000, Kind.OTHER, False),
        # An ordinary purchase matches no rule; that is the normal case, not a guess.
        ("ACME GROCER 0001 TESTVILLE", 4590, Kind.PURCHASE, False),
        # A credit that matches no rule could be a refund, a payment or a bank credit: a guess.
        ("MYSTERY CREDIT FROM SOMEWHERE", -700, Kind.REFUND, True),
    ],
)
def test_classify_says_when_the_kind_is_a_guess(description, cents, kind, needs_review):
    assert classify_with_confidence(description, cents) == (kind, needs_review)
    assert classify(description, cents) is kind


def test_the_parser_flags_guessed_kinds(parsed):
    stmt, _ = parsed
    assert [t for t in stmt.transactions if t.kind_needs_review] == []  # default rows all match


# --- unmatched PDF lines -----------------------------------------------------------------------


def test_coverage_reports_the_pdf_lines_no_row_accounts_for(parsed):
    stmt, raw = parsed
    dropped = stmt.transactions[3]
    report = reconcile(
        dataclasses.replace(stmt, transactions=[*stmt.transactions[:3], *stmt.transactions[4:]]),
        raw,
    )
    coverage = next(c for c in report.checks if c.name == "coverage")
    assert not coverage.passed
    [line] = coverage.unmatched_lines
    assert line.page == dropped.page
    assert line.text.split()[0] == dropped.date.strftime("%d/%m/%Y")
    assert raw[line.page - 1][line.line_index] == line.text
    assert report.as_dict()["checks"][3]["unmatched_lines"] == [
        {"page": line.page, "line_index": line.line_index, "text": line.text}
    ]


def test_a_passing_report_has_no_unmatched_lines(good_report):
    assert all(c.unmatched_lines == [] for c in good_report.checks)


# --- rebuilding from stored rows ---------------------------------------------------------------


def test_line_indexes_are_aligned_to_the_pdf_text(parsed):
    stmt, raw = parsed
    aligned = align_to_text_lines(stmt, raw)
    for t in aligned.transactions:
        assert raw[t.page - 1][t.line_index].startswith(t.source_text.split("\n")[0][:10])
    positions = [(t.page, t.line_index) for t in aligned.transactions]
    assert positions == sorted(set(positions))


def test_parse_store_rebuild_reconcile_gives_the_identical_report(parsed):
    stmt, raw = parsed
    aligned = align_to_text_lines(stmt, raw)
    original = reconcile(aligned, raw)
    assert original.passed

    stored = StatementHeader.of(aligned)
    rebuilt = statement_from_rows(stored, aligned.transactions)

    assert reconcile(rebuilt, raw) == original
    assert [t.comparison_key() for t in rebuilt.transactions] == [
        t.comparison_key() for t in stmt.transactions
    ]


def test_the_header_keeps_only_the_skipped_lines_that_checks_depend_on(parsed):
    stmt, raw = parsed
    odd = SkippedLine(1, 5, "01/01/2025 a dated line the parser chose to skip", "ignored")
    junk = SkippedLine(1, 6, "Some text that is not a dated line", "ignored")
    header = StatementHeader.of(dataclasses.replace(stmt, skipped=[odd, junk]))
    assert header.skipped == (odd,)


def test_rebuilt_statements_never_share_state_with_the_header(parsed):
    stmt, raw = parsed
    header = StatementHeader.of(align_to_text_lines(stmt, raw))
    one = statement_from_rows(header, [])
    two = statement_from_rows(header, [])
    one.declared_totals["debits"] = 1
    assert two.declared_totals != one.declared_totals


def test_a_missing_row_stays_failing_after_a_rebuild(parsed):
    stmt, raw = parsed
    aligned = align_to_text_lines(stmt, raw)
    rows = list(aligned.transactions)
    del rows[2]
    report = reconcile(statement_from_rows(StatementHeader.of(aligned), rows), raw)
    assert not report.passed
    assert "coverage" in report.failed()


def test_the_synthetic_default_has_rows_to_rebuild():
    assert len(default_rows()) > 10


def test_parser_version_is_a_non_empty_string():
    assert isinstance(PARSER_VERSION, str) and PARSER_VERSION
