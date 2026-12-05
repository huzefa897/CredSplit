"""Extraction engines: PDF -> words with coordinates, per page. Geometry only, no money here."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import pdfplumber

Coord = float  # PDF geometry (points). The only place float is allowed; money is int cents.
LINE_TOLERANCE = 3.0  # words whose tops differ by less than this share a visual row


class NoTextLayerError(Exception):
    """A page has content but no text layer. This spike has no OCR fallback."""


class EngineUnavailableError(Exception):
    """The chosen engine is not installed (PyMuPDF is a development-only dependency)."""


@dataclass(frozen=True)
class Word:
    text: str
    x0: Coord
    x1: Coord
    top: Coord
    bottom: Coord


class Engine(Protocol):
    name: str

    def pages(self, path: Path) -> list[list[Word]]: ...


def _plumber_words(pdf: pdfplumber.PDF) -> list[list[Word]]:
    return [
        [Word(w["text"], w["x0"], w["x1"], w["top"], w["bottom"]) for w in page.extract_words()]
        for page in pdf.pages
    ]


class PdfplumberEngine:
    name = "pdfplumber"

    def pages(self, path: Path) -> list[list[Word]]:
        with pdfplumber.open(path) as pdf:
            return _plumber_words(pdf)


class PymupdfEngine:
    """Comparison engine only. PyMuPDF is AGPL: the main app must not depend on it."""

    name = "pymupdf"

    def pages(self, path: Path) -> list[list[Word]]:
        try:
            import pymupdf  # lazy: it is a dev-only dependency (AGPL), absent from the image
        except ImportError as e:
            raise EngineUnavailableError(
                "PyMuPDF is not installed. It is a development-only comparison engine (AGPL), "
                "so it is not in the production image; use --engine pdfplumber."
            ) from e

        with pymupdf.open(path) as doc:
            return [
                [Word(t, x0, x1, y0, y1) for (x0, y0, x1, y1, t, *_rest) in page.get_text("words")]
                for page in doc
            ]


ENGINES: dict[str, type[Engine]] = {"pdfplumber": PdfplumberEngine, "pymupdf": PymupdfEngine}


def _require_text_layer(pdf: pdfplumber.PDF) -> None:
    """Scanned pages are images and outlined text is curves; a border or rule alone is neither."""
    bad = [n for n, p in enumerate(pdf.pages, 1) if not p.chars and (p.images or p.curves)]
    if bad:
        raise NoTextLayerError(f"pages {bad} have content but no text layer; OCR is out of scope")
    if not any(p.chars for p in pdf.pages):
        raise NoTextLayerError("the PDF has no text layer at all; OCR is out of scope")


@dataclass(frozen=True)
class PdfContent:
    """What a statement PDF says: words with coordinates (for parsing) and plain text lines (for
    the independent checks), one list per page."""

    words: list[list[Word]]
    text_lines: list[list[str]]


def read_pdf(path: Path, engine: str = "pdfplumber", *, text: bool = True) -> PdfContent:
    """Open a PDF once: refuse a missing text layer, then read its words and plain text.

    Raises NoTextLayerError (before any engine runs) when a page is an image or outlined shapes
    with no text. Blank pages are fine. The comparison engine reads the words in its own pass.
    With `text=False` the plain text is skipped (`text_lines` is empty): parsing alone needs only
    the words, and `extract_text()` is the slow part.
    """
    if engine not in ENGINES:
        raise ValueError(f"unknown engine {engine!r}; choose one of {sorted(ENGINES)}")
    with pdfplumber.open(path) as pdf:
        _require_text_layer(pdf)
        text_lines = (
            [[ln for ln in (p.extract_text() or "").splitlines() if ln.strip()] for p in pdf.pages]
            if text
            else []
        )
        own_words = _plumber_words(pdf) if engine == PdfplumberEngine.name else None
    return PdfContent(own_words or ENGINES[engine]().pages(path), text_lines)


def cluster_lines(words: list[Word]) -> list[list[Word]]:
    """Group words into visual rows by vertical position; each row sorted left to right."""
    lines: list[list[Word]] = []
    for w in sorted(words, key=lambda w: (w.top, w.x0)):
        if lines and abs(w.top - lines[-1][0].top) < LINE_TOLERANCE:
            lines[-1].append(w)
        else:
            lines.append([w])
    return [sorted(line, key=lambda w: w.x0) for line in lines]
