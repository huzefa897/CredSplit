"""Looking inside an uploaded PDF before anything is trusted: is it a PDF, is it locked, how many
pages. Refusals carry the code the upload API returns."""

from __future__ import annotations

import hashlib
import io

import pdfplumber
from pdfminer.pdfdocument import PDFEncryptionError, PDFPasswordIncorrect
from pdfplumber.utils.exceptions import PdfminerException

from .errors import StatementError, refused
from .extraction.extract import NoTextLayerError, PdfContent, read_pdf
from .limits import MAX_PAGES, MAX_UPLOAD_BYTES

MAGIC = b"%PDF-"


def fingerprint(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def check_pdf(data: bytes) -> None:
    """Size, then the file's own bytes (never its name or Content-Type), then locks and pages.
    Raises a StatementError with a code: too_large, not_pdf, encrypted, too_many_pages."""
    if len(data) > MAX_UPLOAD_BYTES:
        raise refused("too_large", "This file is larger than 10 MB.")
    if not data.startswith(MAGIC):
        raise refused("not_pdf", "This isn't a PDF file.")
    try:
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            pages = len(pdf.pages)
    except PdfminerException as exc:
        if isinstance(
            exc.args[0] if exc.args else None, (PDFPasswordIncorrect, PDFEncryptionError)
        ):
            raise refused("encrypted", "This PDF is password protected.") from None
        raise refused("not_pdf", "This file can't be read as a PDF.") from None
    except Exception:  # corrupt files fail in many ways; the cause is never shown (A2)
        raise refused("not_pdf", "This file can't be read as a PDF.") from None
    if pages > MAX_PAGES:
        raise refused("too_many_pages", f"This PDF has more than {MAX_PAGES} pages.")


def read_content(data: bytes) -> PdfContent:
    """The PDF's words and plain text lines. Raises StatementError no_text_layer for scans."""
    try:
        return read_pdf(io.BytesIO(data))  # type: ignore[arg-type]
    except NoTextLayerError:
        raise refused(
            "no_text_layer", "This PDF is a scan or image, which can't be read yet."
        ) from None
    except StatementError:
        raise
    except Exception:
        raise refused("not_pdf", "This file can't be read as a PDF.") from None
