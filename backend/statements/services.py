"""Statement extraction services: a PDF in, a validated Statement out.

Views and commands call these; the parsing and the checks live in `extraction/`, which has no Django
dependency. A statement that fails reconciliation must never be imported: callers check
`report.passed`.
"""

from __future__ import annotations

from pathlib import Path

from .extraction.extract import read_pdf
from .extraction.issuers import get_issuer
from .extraction.model import Statement
from .extraction.reconcile import ReconciliationReport, reconcile


def parse_pdf(path: Path, engine: str = "pdfplumber", issuer: str = "ANZ") -> Statement:
    """Parse one statement PDF. Raises NoTextLayerError when a page has content but no text."""
    return get_issuer(issuer).parse(read_pdf(path, engine, text=False).words)


def extract_and_reconcile(
    path: Path, engine: str = "pdfplumber", issuer: str = "ANZ"
) -> tuple[Statement, ReconciliationReport]:
    """Parse and reconcile. The checks read the PDF's plain text, independent of the parser."""
    content = read_pdf(path, engine)  # one open: text-layer check, words and plain text
    statement = get_issuer(issuer).parse(content.words)
    return statement, reconcile(statement, content.text_lines)
