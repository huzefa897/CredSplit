"""The management commands: output, JSON, privacy default and the documented exit codes.

The exit codes are CommandError return codes (0 pass, 1 a check failed, 2 engine unavailable,
3 no text layer), so callers other than the shell can catch them.
"""

import json
import sys
from io import StringIO

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from .synthetic import build_pdf, default_rows

MERCHANT = "ACME GROCER"  # an invented merchant from the synthetic statement


def run(name, *args):
    out, err = StringIO(), StringIO()
    call_command(name, *map(str, args), stdout=out, stderr=err)
    return out.getvalue()


@pytest.fixture
def image_only_pdf(tmp_path):
    from PIL import Image

    path = tmp_path / "scanned.pdf"
    c = canvas.Canvas(str(path))
    c.drawImage(ImageReader(Image.new("RGB", (200, 100), "white")), 50, 600, 200, 100)
    c.save()
    return path


def test_extract_statement_passes_and_writes_json(synthetic_pdf, tmp_path):
    out = tmp_path / "result.json"
    text = run("extract_statement", synthetic_pdf, "--out", out)
    assert "OVERALL: PASS" in text
    payload = json.loads(out.read_text())
    assert payload["reconciliation"]["passed"] is True
    assert len(payload["statement"]["transactions"]) == len(default_rows())


def test_default_output_has_no_descriptions_but_verbose_does(synthetic_pdf, tmp_path):
    quiet = run("extract_statement", synthetic_pdf, "--out", tmp_path / "a.json")
    assert MERCHANT not in quiet
    loud = run("extract_statement", synthetic_pdf, "--out", tmp_path / "b.json", "--verbose")
    assert MERCHANT in loud


def test_failed_check_is_a_command_error_with_code_1(tmp_path):
    pdf = tmp_path / "tampered.pdf"
    build_pdf(pdf, default_rows(), declared_override={"credits": 12345})
    out = tmp_path / "result.json"
    with pytest.raises(CommandError, match="declared_totals") as exc:
        run("extract_statement", pdf, "--out", out)
    assert exc.value.returncode == 1
    assert json.loads(out.read_text())["reconciliation"]["passed"] is False


def test_image_only_pdf_stops_with_code_3(image_only_pdf, tmp_path):
    with pytest.raises(CommandError, match="OCR is out of scope") as exc:
        run("extract_statement", image_only_pdf, "--out", tmp_path / "x.json")
    assert exc.value.returncode == 3
    assert not (tmp_path / "x.json").exists()


def test_missing_pymupdf_is_a_clear_error_not_a_traceback(synthetic_pdf, tmp_path, monkeypatch):
    monkeypatch.setitem(sys.modules, "pymupdf", None)  # makes `import pymupdf` fail
    with pytest.raises(CommandError, match="PyMuPDF") as exc:
        run("extract_statement", synthetic_pdf, "--out", tmp_path / "x.json", "--engine", "pymupdf")
    assert exc.value.returncode == 2
    with pytest.raises(CommandError, match="PyMuPDF") as exc:
        run("compare_statement_engines", synthetic_pdf)
    assert exc.value.returncode == 2


def test_compare_statement_engines_agree_on_the_synthetic_statement(synthetic_pdf):
    text = run("compare_statement_engines", synthetic_pdf)
    assert "differing_rows=0" in text
    assert "ENGINES AGREE" in text


def test_probe_statement_writes_a_dump_and_prints_no_statement_text(
    synthetic_pdf, tmp_path, capsys
):
    dump = tmp_path / "dump"
    run("probe_statement", synthetic_pdf, "--dump-dir", dump)
    text = capsys.readouterr().out  # the probe prints directly
    assert "pages=" in text
    assert MERCHANT not in text
    assert (dump / synthetic_pdf.stem / "summary.json").exists()


def test_probe_statement_flags_an_image_only_pdf(image_only_pdf, tmp_path):
    with pytest.raises(CommandError) as exc:
        run("probe_statement", image_only_pdf, "--dump-dir", tmp_path / "dump")
    assert exc.value.returncode == 1
