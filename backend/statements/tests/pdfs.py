"""Small invented PDFs for refusal tests: each is wrong in one way."""

from __future__ import annotations

import io

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas


def text_pdf(lines: list[str], pages: int = 1, encrypt: str | None = None) -> bytes:
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf, pagesize=A4, encrypt=encrypt)
    for _ in range(pages):
        for i, line in enumerate(lines):
            pdf.drawString(50, 780 - 14 * i, line)
        pdf.showPage()
    pdf.save()
    return buf.getvalue()


def shapes_pdf() -> bytes:
    """A page with drawings and no text: what a scan or outlined text looks like."""
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf, pagesize=A4)
    pdf.circle(200, 400, 80, stroke=1, fill=1)
    pdf.showPage()
    pdf.save()
    return buf.getvalue()
