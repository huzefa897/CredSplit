"""Statement extraction services: a PDF in, a validated Statement out.

Views and commands call these; the parsing and the checks live in `extraction/`, which has no Django
dependency. A statement that fails reconciliation must never be imported: callers check
`report.passed`.
"""

from __future__ import annotations

from pathlib import Path

from .extraction.anz import AnzParser
from .extraction.extract import ENGINES, check_text_layer, raw_text_lines
from .extraction.model import Statement
from .extraction.reconcile import ReconciliationReport, reconcile


def parse_pdf(path: Path, engine: str = "pdfplumber") -> Statement:
    """Parse one ANZ statement PDF. Raises NoTextLayerError when a page has content but no text."""
    check_text_layer(path)
    return AnzParser().parse(ENGINES[engine]().pages(path))


def extract_and_reconcile(
    path: Path, engine: str = "pdfplumber"
) -> tuple[Statement, ReconciliationReport]:
    """Parse and reconcile. The checks read the PDF's plain text, independent of the parser."""
    raw_lines = raw_text_lines(path, require_text=True)  # text-layer check + plain text, one open
    statement = AnzParser().parse(ENGINES[engine]().pages(path))
    return statement, reconcile(statement, raw_lines)
