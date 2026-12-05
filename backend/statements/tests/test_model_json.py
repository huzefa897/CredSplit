"""One JSON form for a Statement and a report, and one definition of "the same transaction"."""

import dataclasses
import json

from statements.services import extract_and_reconcile


def test_statement_and_report_serialise_to_plain_json(synthetic_pdf):
    stmt, report = extract_and_reconcile(synthetic_pdf)
    data = stmt.as_dict()
    json.dumps(data)  # no dates, enums or dataclasses left
    first = data["transactions"][0]
    assert first["date"] == stmt.transactions[0].date.isoformat()
    assert first["kind"] == stmt.transactions[0].kind.value
    assert data["period_start"] == stmt.period_start.isoformat()
    out = report.as_dict()
    json.dumps(out)
    assert out["passed"] is True
    assert [c["name"] for c in out["checks"]] == [c.name for c in report.checks]


def test_comparison_key_changes_with_every_field_but_not_with_position(parsed):
    stmt, _ = parsed
    t = stmt.transactions[0]
    assert t.comparison_key() == dataclasses.replace(t, page=9, line_index=9).comparison_key()
    for field, value in (("amount_cents", t.amount_cents + 1), ("description_raw", "other")):
        assert t.comparison_key() != dataclasses.replace(t, **{field: value}).comparison_key()
