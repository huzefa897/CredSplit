"""row_sanity's 'fields agree with their own source text': whole figures, ordered description.

Found in review: amounts were matched as substrings ("4.50" inside "14.50") and description
tokens as an unordered set, so edited fields still matched.
"""

import dataclasses
from datetime import date

import pytest

from statements.extraction.model import Kind, Transaction
from statements.extraction.reconcile import row_sanity
from statements.services import extract_and_reconcile

from .synthetic import build_pdf, d, default_rows


def txn(**changes):
    base = Transaction(
        date=date(2025, 12, 5),
        description_raw="FAKE CAFE",
        amount_cents=1450,
        kind=Kind.PURCHASE,
        page=2,
        line_index=1,
        source_text="05/12/2025 04/12/2025 9001 FAKE CAFE $14.50 $114.50",
        balance_cents=11450,
    )
    return dataclasses.replace(base, **changes)


def sanity_rows(stmt, *txns):
    return row_sanity(dataclasses.replace(stmt, transactions=list(txns))).rows


def test_untouched_row_passes(parsed):
    assert sanity_rows(parsed[0], txn()) == []


@pytest.mark.parametrize(
    "changes",
    [
        {"amount_cents": 450},  # 14.50 -> 4.50: a substring of the original figure
        {"amount_cents": 1400},  # 14.50 -> 14.00
        {
            "balance_cents": 1450
        },  # "14.50" appears in the source, but as the amount, not... still wrong
        {"balance_cents": 450},  # "4.50" is a substring of 14.50 and 114.50
        {"description_raw": "CAFE FAKE"},  # same tokens, wrong order
        {"description_raw": "FAKE FAKE"},  # a token used twice from one occurrence
        {"date": date(2025, 12, 6)},
    ],
)
def test_edited_fields_are_caught_on_their_own(parsed, changes):
    assert sanity_rows(parsed[0], txn(**changes)) == [0]


def test_thousands_figures_match_as_whole_numbers(parsed):
    row = txn(
        amount_cents=123456,
        balance_cents=223456,
        source_text="05/12/2025 04/12/2025 9001 FAKE CAFE $1,234.56 $2,234.56",
    )
    assert sanity_rows(parsed[0], row) == []
    assert sanity_rows(parsed[0], dataclasses.replace(row, amount_cents=23456)) == [0]  # 234.56


def test_wrapped_description_in_order_passes(parsed):
    row = txn(
        description_raw="FAKE CAFE SPRINGFIELD NSW",
        source_text="05/12/2025 04/12/2025 9001 FAKE CAFE $14.50 $114.50\nSPRINGFIELD NSW",
    )
    assert sanity_rows(parsed[0], row) == []
    swapped = dataclasses.replace(row, description_raw="FAKE CAFE NSW SPRINGFIELD")
    assert sanity_rows(parsed[0], swapped) == [0]


def test_real_looking_synthetic_row_with_shared_digits(parsed):
    """$189.00 edited to $89.00 (a substring) is caught by the check itself, not only the chain."""
    stmt, _ = parsed
    i = next(i for i, t in enumerate(stmt.transactions) if t.amount_cents == 18900)
    edited = dataclasses.replace(stmt.transactions[i], amount_cents=8900)
    rows = row_sanity(dataclasses.replace(stmt, transactions=[edited])).rows
    assert rows == [0]
    assert d  # synthetic helper imported for parity with the other tests


def test_amounts_and_balances_split_across_pdf_words_still_pass(tmp_path):
    """The review's reproduction: "$45." and "90" are one figure, so the source check must agree."""
    pdf = tmp_path / "split_figures.pdf"
    build_pdf(pdf, default_rows(), split_figures=True)
    stmt, report = extract_and_reconcile(pdf)
    assert [t.amount_cents for t in stmt.transactions] == [r.cents for r in default_rows()]
    assert report.passed, report.failed()


def test_split_figures_do_not_let_a_changed_amount_through(tmp_path):
    pdf = tmp_path / "split_figures.pdf"
    build_pdf(pdf, default_rows(), split_figures=True)
    stmt, _ = extract_and_reconcile(pdf)
    first = stmt.transactions[0]
    edited = dataclasses.replace(first, amount_cents=first.amount_cents + 10)
    changed = dataclasses.replace(stmt, transactions=[edited, *stmt.transactions[1:]])
    assert row_sanity(changed).rows == [0]
