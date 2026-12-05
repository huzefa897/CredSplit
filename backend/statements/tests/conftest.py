from __future__ import annotations

import pytest

from statements.extraction.extract import raw_text_lines
from statements.extraction.reconcile import reconcile
from statements.services import parse_pdf

from .synthetic import build_pdf, default_rows


@pytest.fixture(scope="session")
def synthetic_pdf(tmp_path_factory):
    path = tmp_path_factory.mktemp("synthetic") / "statement.pdf"
    build_pdf(path, default_rows())
    return path


@pytest.fixture(scope="session")
def parsed(synthetic_pdf):
    stmt = parse_pdf(synthetic_pdf, "pdfplumber")
    return stmt, raw_text_lines(synthetic_pdf)


@pytest.fixture(scope="session")
def good_report(parsed):
    return reconcile(*parsed)
