"""Money is integer cents. No float anywhere in the money path."""

import ast
from pathlib import Path

import pytest

from statements.extraction.model import Kind, Transaction
from statements.extraction.money import parse_money

APP = Path(__file__).parent.parent
# extract.py holds PDF geometry (word coordinates), which is legitimately float. It never
# touches money.
MONEY_PATH = [
    *(
        p
        for p in sorted((APP / "extraction").glob("*.py"))
        if p.name not in ("extract.py", "__init__.py")
    ),
    APP / "services.py",
    *sorted((APP / "management" / "commands").glob("[a-z]*.py")),
]


@pytest.mark.parametrize("path", MONEY_PATH, ids=lambda p: p.name)
def test_no_float_name_or_literal_in_money_path(path):
    offenders = []
    for node in ast.walk(ast.parse(path.read_text())):
        if isinstance(node, ast.Name) and node.id == "float":
            offenders.append(f"line {node.lineno}: float")
        if isinstance(node, ast.Constant) and isinstance(node.value, float):
            offenders.append(f"line {node.lineno}: float literal {node.value}")
        if isinstance(node, ast.Attribute) and node.attr == "float":
            offenders.append(f"line {node.lineno}: .float")
    assert not offenders, f"{path.name}: {offenders}"


def test_money_path_files_were_found():
    assert {
        "money.py",
        "model.py",
        "anz.py",
        "reconcile.py",
        "services.py",
        "extract_statement.py",
    } <= {p.name for p in MONEY_PATH}


@pytest.mark.parametrize("bad", [1.5, 18.9, True, "12"])
def test_transaction_rejects_non_int_amounts(bad):
    with pytest.raises(TypeError):
        Transaction(
            date=__import__("datetime").date(2026, 1, 1),
            description_raw="x",
            amount_cents=bad,
            kind=Kind.PURCHASE,
            page=1,
            line_index=0,
            source_text="x",
        )


def test_parse_money_is_exact_where_float_is_not():
    assert parse_money("$0.10") + parse_money("$0.20") == parse_money(
        "$0.30"
    )  # 0.1 + 0.2 != 0.3 in float
    assert parse_money("$1,234,567.89") == 123_456_789
