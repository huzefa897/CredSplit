"""Page-1 summary figures: every expected total must be read, and a missing one must fail.

Found in review: a "$" separated from its digits ("$ 999,999.00") made the parser skip that
total, and a partial set of declared totals still passed reconciliation.
"""

import dataclasses

import pytest

from statements.extraction.anz import AnzParser
from statements.extraction.extract import read_pdf
from statements.extraction.reconcile import declared_totals, reconcile
from statements.services import parse_pdf

from .synthetic import OPENING, build_pdf, declared, default_rows
from .words import summary_page


@pytest.fixture
def split_pdf(tmp_path):
    path = tmp_path / "split.pdf"
    build_pdf(path, default_rows(), split_dollar=True)
    return path


def test_dollar_sign_separated_from_digits_is_read(split_pdf):
    stmt = parse_pdf(split_pdf)
    assert stmt.declared_totals == declared(default_rows())
    assert stmt.opening_balance_cents == OPENING
    assert stmt.warnings == []
    assert reconcile(stmt, read_pdf(split_pdf).text_lines).passed


def test_printed_totals_that_disagree_fail_even_when_split(tmp_path):
    """The review's reproduction: split "$ 999,999.00" totals that contradict the rows."""
    pdf = tmp_path / "disagree.pdf"
    wrong = {"debits": 99_999_900, "credits": 99_999_900}
    build_pdf(pdf, default_rows(), declared_override=wrong, split_dollar=True)
    stmt = parse_pdf(pdf)
    assert stmt.declared_totals["debits"] == 99_999_900
    report = reconcile(stmt, read_pdf(pdf).text_lines)
    assert "declared_totals" in report.failed()
    assert not report.passed


@pytest.mark.parametrize("missing", ["debits", "interest", "credits"])
def test_every_expected_total_is_required(parsed, missing):
    stmt, _ = parsed
    partial = {k: v for k, v in stmt.declared_totals.items() if k != missing}
    result = declared_totals(dataclasses.replace(stmt, declared_totals=partial))
    assert not result.passed
    assert missing in result.detail


def test_unreadable_summary_figure_fails_reconciliation_and_warns():
    words = summary_page(opening=10_000, closing=10_000)
    garbled = next(w for w in words if w.text == "$0.00" and w.top == 401.8)  # the credits figure
    words[words.index(garbled)] = dataclasses.replace(garbled, text="$1x0.00")
    stmt = AnzParser().parse([words])
    assert "credits" not in stmt.declared_totals
    assert any("credits" in w for w in stmt.warnings)
    assert not declared_totals(stmt).passed
