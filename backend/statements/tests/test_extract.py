"""Reading a PDF: text-layer detection and how many times it is opened."""

import pdfplumber
import pytest
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from statements.extraction.extract import NoTextLayerError, read_pdf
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

    read_pdf(make_pdf(tmp_path / "rule.pdf", rule))  # must not raise


def test_image_only_page_still_stops(tmp_path):
    from PIL import Image

    pdf = make_pdf(
        tmp_path / "scan.pdf",
        lambda c: c.drawImage(ImageReader(Image.new("RGB", (80, 40), "white")), 50, 600, 80, 40),
    )
    with pytest.raises(NoTextLayerError, match=r"pages \[2\]"):
        read_pdf(pdf)


def test_outlined_text_page_still_stops(tmp_path):
    pdf = make_pdf(tmp_path / "outlined.pdf", lambda c: c.circle(200, 400, 50))  # a curve
    with pytest.raises(NoTextLayerError, match=r"pages \[2\]"):
        read_pdf(pdf)


def test_read_pdf_gives_words_and_plain_text_lines_per_page(synthetic_pdf):
    content = read_pdf(synthetic_pdf)
    assert len(content.words) == len(content.text_lines) > 0
    assert content.words[0] and content.text_lines[0]


def test_read_pdf_opens_the_file_once(synthetic_pdf, monkeypatch):
    opened = []
    real_open = pdfplumber.open
    monkeypatch.setattr(pdfplumber, "open", lambda *a, **k: opened.append(a) or real_open(*a, **k))
    read_pdf(synthetic_pdf)
    assert len(opened) == 1  # text-layer check, words and plain text share one open


def test_extract_and_reconcile_opens_the_pdf_once(synthetic_pdf, monkeypatch):
    opened = []
    real_open = pdfplumber.open
    monkeypatch.setattr(pdfplumber, "open", lambda *a, **k: opened.append(a) or real_open(*a, **k))
    extract_and_reconcile(synthetic_pdf)
    assert len(opened) == 1


def test_read_pdf_can_skip_the_plain_text(synthetic_pdf):
    content = read_pdf(synthetic_pdf, text=False)
    assert content.words and content.text_lines == []


def test_read_pdf_rejects_an_unknown_engine_before_opening_the_file(tmp_path):
    with pytest.raises(ValueError, match="unknown engine"):
        read_pdf(tmp_path / "missing.pdf", "nope")
