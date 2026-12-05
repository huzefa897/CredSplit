"""Real statements. Skipped unless STATEMENT_DIR points at a folder of PDFs (private)."""

import os
from pathlib import Path

import pytest

from statements.extraction.extract import read_pdf
from statements.extraction.reconcile import reconcile
from statements.services import parse_pdf

from .test_mutations import MUTATIONS, clone

pytestmark = [
    pytest.mark.real,
    pytest.mark.skipif(not os.environ.get("STATEMENT_DIR"), reason="STATEMENT_DIR not set"),
]


def pdfs():
    folder = os.environ.get("STATEMENT_DIR")
    return sorted(Path(folder).glob("*.pdf")) if folder else []


@pytest.mark.parametrize("engine", ["pdfplumber", "pymupdf"])
@pytest.mark.parametrize("pdf", pdfs(), ids=lambda p: p.name)
def test_real_statement_passes_every_check(pdf, engine):
    stmt = parse_pdf(pdf, engine)
    report = reconcile(stmt, read_pdf(pdf).text_lines)
    assert report.passed, [(c.name, c.detail, c.rows) for c in report.checks if not c.passed]
    assert stmt.transactions


@pytest.mark.parametrize("pdf", pdfs(), ids=lambda p: p.name)
def test_engines_agree_on_real_statements_weak_signal(pdf):
    a, b = parse_pdf(pdf, "pdfplumber"), parse_pdf(pdf, "pymupdf")
    assert [(t.date, t.amount_cents, t.balance_cents) for t in a.transactions] == [
        (t.date, t.amount_cents, t.balance_cents) for t in b.transactions
    ]


@pytest.mark.parametrize("name", sorted(MUTATIONS))
@pytest.mark.parametrize("pdf", pdfs(), ids=lambda p: p.name)
def test_mutations_of_real_statements_are_all_caught(pdf, name):
    stmt, raw = parse_pdf(pdf, "pdfplumber"), read_pdf(pdf).text_lines
    n = len(stmt.transactions) - (1 if name == "swap_next" else 0)
    survivors = [
        i
        for i in range(n)
        if reconcile(clone(stmt, MUTATIONS[name](stmt.transactions, i)), raw).passed
    ]
    assert not survivors, f"validation gap on a real statement: '{name}' passed at rows {survivors}"
