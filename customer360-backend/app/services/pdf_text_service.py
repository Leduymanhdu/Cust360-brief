"""Extract page-level text for validated Crosswalk PDF uploads."""

import hashlib
from pathlib import Path
from uuid import UUID

import pymupdf

from app.models import PdfText


class PdfTextExtractionError(RuntimeError):
    """Raised when a validated PDF cannot be read for page-level extraction."""


def extract_crosswalk_pdf_pages(
    pdf_path: Path,
    *,
    account_id: UUID,
    source_pdf_id: UUID,
    file_name: str,
) -> list[PdfText]:
    try:
        content = pdf_path.read_bytes()
        file_hash = hashlib.sha256(content).hexdigest()
        with pymupdf.open(stream=content, filetype="pdf") as document:
            pages = []
            for page_number, page in enumerate(document, start=1):
                extracted_text = page.get_text("text").strip()
                pages.append(
                    PdfText(
                        account_id=account_id,
                        crosswalk_source_pdf_id=source_pdf_id,
                        file_name=file_name,
                        file_hash=file_hash,
                        page_number=page_number,
                        extracted_text=extracted_text or None,
                        injection_flag=False,
                        is_usable=bool(extracted_text),
                    )
                )
            return pages
    except (OSError, RuntimeError, ValueError) as exc:
        raise PdfTextExtractionError(
            f"Unable to extract text from Crosswalk PDF {file_name!r}."
        ) from exc
