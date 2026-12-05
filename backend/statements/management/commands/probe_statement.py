"""Layout probe for a new statement format: run this before writing a parser for it.

Console output is counts only. The detailed dump contains real text and goes to a gitignored folder.
"""

from __future__ import annotations

from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from statements.probe import main


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument("paths", nargs="+", type=Path, help="PDF files or folders of PDFs")
        parser.add_argument("--dump-dir", type=Path, default=Path("../private/probe-output"))

    def handle(self, *args, **options):
        code = main([*map(str, options["paths"]), "--dump-dir", str(options["dump_dir"])])
        if code:
            raise CommandError("probe stopped: a page has no text layer", returncode=code)
