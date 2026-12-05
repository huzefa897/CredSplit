"""Text-layer detection and how many times a PDF is opened."""

import pdfplumber
import pytest
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from statements.extraction.extract import NoTextLayerError, check_text_layer, raw_text_lines
from statements.services import extract_and_reconcile


def make_pdf(path, second_page):
    c = canvas.Canvas(str(path))
    c.drawString(72, 700, "A page with a text layer")
    c.showPage()
    second_page(c)
    c.save()
    return path


def test_page_with_only_a_rule_or_border_is_not_a_missing_text_layer(tmp_path):
    def rule(c):
        c.rect(50, 50, 400, 600)
        c.line(50, 400, 450, 400)

    check_text_layer(make_pdf(tmp_path / "rule.pdf", rule))  # must not raise


def test_image_only_page_still_stops(tmp_path):
    from PIL import Image

    pdf = make_pdf(
        tmp_path / "scan.pdf",
        lambda c: c.drawImage(ImageReader(Image.new("RGB", (80, 40), "white")), 50, 600, 80, 40),
    )
    with pytest.raises(NoTextLayerError, match=r"pages \[2\]"):
        check_text_layer(pdf)


def test_outlined_text_page_still_stops(tmp_path):
    pdf = make_pdf(tmp_path / "outlined.pdf", lambda c: c.circle(200, 400, 50))  # a curve
    with pytest.raises(NoTextLayerError, match=r"pages \[2\]"):
        check_text_layer(pdf)


def test_raw_text_lines_can_require_a_text_layer_in_the_same_pass(tmp_path):
    from PIL import Image

    scan = make_pdf(
        tmp_path / "scan.pdf",
        lambda c: c.drawImage(ImageReader(Image.new("RGB", (80, 40), "white")), 50, 600, 80, 40),
    )
    assert raw_text_lines(scan)  # default: just the lines, no check
    with pytest.raises(NoTextLayerError):
        raw_text_lines(scan, require_text=True)


def test_extract_and_reconcile_opens_the_pdf_at_most_twice(synthetic_pdf, monkeypatch):
    opened = []
    real_open = pdfplumber.open
    monkeypatch.setattr(pdfplumber, "open", lambda *a, **k: opened.append(a) or real_open(*a, **k))
    extract_and_reconcile(synthetic_pdf)
    assert len(opened) <= 2  # was 3: text-layer check, word extraction, plain text
