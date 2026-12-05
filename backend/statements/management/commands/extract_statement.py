"""Extract one statement PDF, run every reconciliation check and write the result as JSON.

Default output is counts, totals in cents and check results only. `--verbose` also prints
descriptions, and the JSON file always contains them: write it under the gitignored `out/` folder.
Exit code (a CommandError return code): 0 all checks pass, 1 a check failed, 2 the engine is
not installed, 3 a page has content but no text layer (no OCR).
"""

from __future__ import annotations

import dataclasses
import json
from datetime import date
from enum import Enum
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from statements.extraction.extract import ENGINES, EngineUnavailableError, NoTextLayerError
from statements.extraction.model import Statement
from statements.extraction.reconcile import ReconciliationReport
from statements.services import extract_and_reconcile


def _json_default(o: object) -> object:
    if isinstance(o, date):
        return o.isoformat()
    if isinstance(o, Enum):
        return o.value
    raise TypeError(type(o).__name__)


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument("pdf", type=Path)
        parser.add_argument("--out", type=Path, required=True, help="JSON file to write")
        parser.add_argument("--engine", choices=sorted(ENGINES), default="pdfplumber")
        parser.add_argument("--verbose", action="store_true", help="also print descriptions")

    def handle(self, *args, **options):
        try:
            statement, report = extract_and_reconcile(options["pdf"], options["engine"])
        except NoTextLayerError as e:
            raise CommandError(f"STOP: {e}", returncode=3) from e
        except EngineUnavailableError as e:
            raise CommandError(str(e), returncode=2) from e
        self._print_summary(statement, report, options["verbose"])
        out: Path = options["out"]
        out.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "statement": dataclasses.asdict(statement),
            "reconciliation": {
                "passed": report.passed,
                "checks": [dataclasses.asdict(c) for c in report.checks],
            },
        }
        out.write_text(json.dumps(payload, indent=2, default=_json_default))
        self.stdout.write(f"wrote {out} (real data if the PDF was real: keep it out of git)")
        if not report.passed:
            raise CommandError(f"reconciliation failed: {', '.join(report.failed())}", returncode=1)

    def _print_summary(self, stmt: Statement, report: ReconciliationReport, verbose: bool) -> None:
        w = self.stdout.write
        t = stmt.transactions
        w(f"rows={len(t)} skipped_lines={len(stmt.skipped)} warnings={len(stmt.warnings)}")
        w(
            f"opening_cents={stmt.opening_balance_cents} "
            f"closing_cents={stmt.closing_balance_cents} "
            f"debits_cents={sum(x.amount_cents for x in t if x.amount_cents > 0)} "
            f"credits_cents={-sum(x.amount_cents for x in t if x.amount_cents < 0)}"
        )
        for c in report.checks:
            rows = f" rows={c.rows}" if c.rows else ""
            w(f"  [{'PASS' if c.passed else 'FAIL'}] {c.name}: {c.detail}{rows}")
        if verbose:
            for warning in stmt.warnings:
                w(f"  warning: {warning}")
            for x in t:
                w(
                    f"  {x.page}:{x.line_index} {x.date} {x.amount_cents:>9} {x.kind.value:<8} "
                    f"{x.description_raw}"
                )
        w("OVERALL: " + ("PASS" if report.passed else "FAIL"))
