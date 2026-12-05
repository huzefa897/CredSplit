"""Run pdfplumber and PyMuPDF on one PDF and report differences.

Agreement is a weak signal, never proof: reconciliation is the proof. PyMuPDF is AGPL, so it is a
development-only dependency (Pipfile `[dev-packages]`) and must not be imported by app code.
"""

from __future__ import annotations

from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from statements.extraction.extract import EngineUnavailableError
from statements.services import parse_pdf


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument("pdf", type=Path)
        parser.add_argument("--verbose", action="store_true")

    def handle(self, *args, **options):
        try:
            a = parse_pdf(options["pdf"], "pdfplumber").transactions
            b = parse_pdf(options["pdf"], "pymupdf").transactions
        except EngineUnavailableError as e:
            raise CommandError(str(e), returncode=2) from e
        ka, kb = [t.comparison_key() for t in a], [t.comparison_key() for t in b]
        diffs = [i for i in range(min(len(ka), len(kb))) if ka[i] != kb[i]]
        self.stdout.write(
            f"pdfplumber rows={len(a)} pymupdf rows={len(b)} "
            f"differing_rows={len(diffs)} rows={diffs}"
        )
        if options["verbose"]:
            for i in diffs:
                self.stdout.write(f"  [{i}] pdfplumber={ka[i]}\n       pymupdf={kb[i]}")
        agree = len(a) == len(b) and not diffs
        self.stdout.write("ENGINES AGREE (weak signal only)" if agree else "ENGINES DIFFER")
        if not agree:
            raise CommandError("the engines differ", returncode=1)
