"""Never deduplicate: two identical same-day coffees must both survive and pass."""

import pytest

from statements.extraction.extract import raw_text_lines
from statements.extraction.reconcile import reconcile
from statements.services import parse_pdf


@pytest.mark.parametrize("engine", ["pdfplumber", "pymupdf"])
def test_identical_same_day_rows_both_survive(synthetic_pdf, engine):
    stmt = parse_pdf(synthetic_pdf, engine)
    twins = [
        t
        for t in stmt.transactions
        if t.description_raw == "FAKE CAFE SPRINGFIELD"
        and t.amount_cents == 450
        and t.date.isoformat() == "2025-12-04"
    ]
    assert len(twins) == 2
    assert twins[0].line_index != twins[1].line_index
    assert twins[1].balance_cents - twins[0].balance_cents == 450
    assert reconcile(stmt, raw_text_lines(synthetic_pdf)).passed
