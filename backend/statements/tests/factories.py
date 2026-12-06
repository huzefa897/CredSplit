"""Test data for stored statements: built from the synthetic statement (invented data only)."""

from __future__ import annotations

import dataclasses
import tempfile
import uuid
from functools import lru_cache
from pathlib import Path

from groups.tests.factories import make_group
from statements import services
from statements.extraction.extract import read_pdf
from statements.extraction.reconcile import align_to_text_lines
from statements.pdfinfo import fingerprint
from statements.services import Extraction, parse_pdf

from .synthetic import SynRow, build_pdf, default_rows

_WORK_DIR = Path(tempfile.mkdtemp(prefix="credsplit-synthetic-"))


def synthetic_upload(rows=None) -> tuple[bytes, Extraction]:
    """(pdf bytes, extraction) of a synthetic statement. The same rows give the same file."""
    return _build(tuple(rows or default_rows()))


@lru_cache(maxsize=16)
def _build(rows: tuple[SynRow, ...]) -> tuple[bytes, Extraction]:
    path = _WORK_DIR / f"synthetic-{len(list(_WORK_DIR.iterdir()))}.pdf"
    build_pdf(path, list(rows))
    content = read_pdf(path)
    parsed = align_to_text_lines(parse_pdf(path), content.text_lines)
    return path.read_bytes(), Extraction(parsed, content.text_lines)


def make_statement(
    group=None, actor=None, *, mutate=None, rows=None, name="statement.pdf", digest=None
):
    """Store the synthetic statement in `group`. `mutate(transactions)` damages the stored rows
    first, the way a misread would, so a test can correct them."""
    group = group or make_group()
    actor = actor or group.owner
    data, extraction = synthetic_upload(rows)
    if mutate is not None:
        txns = mutate(list(extraction.statement.transactions))
        extraction = Extraction(
            dataclasses.replace(extraction.statement, transactions=txns), extraction.text_lines
        )
    digest = digest or fingerprint(uuid.uuid4().bytes)  # a new file each time (D1)
    return services.create_from_extraction(group, actor, extraction, data, name, digest)
