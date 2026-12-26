from pathlib import Path
from uuid import uuid4

import pymupdf

from app.services.pdf_text_service import extract_crosswalk_pdf_pages


def _write_pdf(path: Path, page_texts: list[str]) -> None:
    document = pymupdf.open()
    for text in page_texts:
        page = document.new_page()
        if text:
            page.insert_text((72, 72), text)
    document.save(path)
    document.close()


def test_extract_crosswalk_pdf_pages_retains_blank_page_and_lineage(tmp_path: Path) -> None:
    pdf_path = tmp_path / "source.pdf"
    _write_pdf(pdf_path, ["first page", "", "third page"])
    account_id = uuid4()
    source_pdf_id = uuid4()

    pages = extract_crosswalk_pdf_pages(
        pdf_path,
        account_id=account_id,
        source_pdf_id=source_pdf_id,
        file_name="source.pdf",
    )

    assert [page.page_number for page in pages] == [1, 2, 3]
    assert [page.is_usable for page in pages] == [True, False, True]
    assert [page.account_id for page in pages] == [account_id] * 3
    assert [page.crosswalk_source_pdf_id for page in pages] == [source_pdf_id] * 3
    assert pages[1].extracted_text is None
