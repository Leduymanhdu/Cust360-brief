import csv
import json
from pathlib import Path

import pytest

try:
    import pymupdf
except ImportError:
    import fitz as pymupdf

from data_cleaning.validators.pdf_validator import (
    PROJECT_ROOT,
    extract_pdf_text,
    scan_pdfs,
    standardize_pdf,
    validate_pdf,
)


def _font_path():
    candidates = (
        Path("C:/Windows/Fonts/arial.ttf"),
        Path("C:/Windows/Fonts/times.ttf"),
        Path("/System/Library/Fonts/Supplemental/Arial.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"),
        Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"),
    )
    return next((candidate for candidate in candidates if candidate.is_file()), None)


@pytest.fixture
def unicode_font():
    path = _font_path()
    if path is None:
        pytest.fail("A system Unicode font is required to exercise embedded-font checks.")
    return path


def _write_text_pdf(path, text, font_path):
    document = pymupdf.open()
    page = document.new_page()
    page.insert_text(
        (36, 72),
        text,
        fontname="TestUnicode",
        fontfile=str(font_path),
        fontsize=11,
    )
    document.save(path)
    document.close()
    return path


def test_vietnamese_unicode_pdf_extracts_exact_text_and_passes(tmp_path, unicode_font):
    original = "Hóa đơn và báo giá của khách hàng Nguyễn Thị Ánh."
    pdf_path = _write_text_pdf(tmp_path / "vietnamese.pdf", original, unicode_font)

    report = validate_pdf(pdf_path)

    assert extract_pdf_text(pdf_path).strip() == original
    assert report["detected_language"] == "VI"
    assert report["fonts_embedded"] is True
    assert report["encoding_valid"] is True
    assert report["status"] == "passed"


def test_english_document_extracts_exact_text_and_passes(tmp_path, unicode_font):
    original = "COMMERCIAL INVOICE 2026-303: The customer shall pay the total amount."
    pdf_path = _write_text_pdf(tmp_path / "invoice.pdf", original, unicode_font)

    report = validate_pdf(pdf_path)

    assert extract_pdf_text(pdf_path).strip() == original
    assert report["detected_language"] == "EN"
    assert report["fonts_embedded"] is True
    assert report["encoding_valid"] is True
    assert report["status"] == "passed"


def test_bilingual_document_extracts_vietnamese_and_english(tmp_path, unicode_font):
    original = "Hóa đơn của khách hàng Nguyễn An. Invoice total is due today."
    pdf_path = _write_text_pdf(tmp_path / "bilingual.pdf", original, unicode_font)

    report = validate_pdf(pdf_path)

    assert extract_pdf_text(pdf_path).strip() == original
    assert report["detected_language"] == "MIXED"
    assert report["fonts_embedded"] is True
    assert report["encoding_valid"] is True
    assert report["status"] == "passed"


@pytest.mark.parametrize(
    "damaged_text",
    [
        "Nguy?n Th? Ánh �",
        "The customer said â€™yesâ€œ to the invoice.",
    ],
)
def test_reports_vietnamese_or_english_encoding_damage(
    tmp_path, unicode_font, damaged_text
):
    pdf_path = _write_text_pdf(tmp_path / "damaged.pdf", damaged_text, unicode_font)

    report = validate_pdf(pdf_path)

    assert report["encoding_valid"] is False
    assert report["status"] == "failed"
    assert "mojibake" in report["detail"] or "replacement character" in report["detail"]


def test_unembedded_font_and_missing_tounicode_are_reported(tmp_path):
    pdf_path = tmp_path / "unembedded.pdf"
    document = pymupdf.open()
    document.new_page().insert_text((36, 72), "English invoice total.", fontname="helv")
    document.save(pdf_path)
    document.close()

    report = validate_pdf(pdf_path)

    assert report["fonts_embedded"] is False
    assert report["encoding_valid"] is False
    assert "not embedded" in report["detail"]
    assert "/ToUnicode" in report["detail"]
    assert report["status"] == "failed"


def test_image_only_pdf_is_flagged_for_ocr(tmp_path):
    pdf_path = tmp_path / "scanned.pdf"
    document = pymupdf.open()
    page = document.new_page()
    image = pymupdf.Pixmap(pymupdf.csRGB, (0, 0, 16, 16), 0)
    image.clear_with(255)
    page.insert_image(page.rect, pixmap=image)
    document.save(pdf_path)
    document.close()

    report = validate_pdf(pdf_path)

    assert report["page_count"] == 1
    assert report["detected_language"] is None
    assert report["status"] == "needs_ocr"
    assert "OCR" in report["detail"]
    standardization = standardize_pdf(pdf_path, tmp_path / "ocr-output.pdf")
    assert standardization["status"] == "needs_ocr"
    assert standardization["output_path"] is None


def test_standardization_embeds_unicode_font_and_checks_output(
    tmp_path, unicode_font
):
    original = (
        "Hóa đơn của khách hàng Nguyễn An. Invoice total is due today. "
        "The office uses ﬁles and ﬂow."
    )
    source = _write_text_pdf(tmp_path / "source.pdf", original, unicode_font)
    destination = tmp_path / "normalized.pdf"

    result = standardize_pdf(source, destination, unicode_font)

    assert result["status"] == "passed"
    assert result["source_check"]["status"] == "passed"
    assert result["output_check"]["fonts_embedded"] is True
    assert result["output_check"]["encoding_valid"] is True
    assert "Hóa đơn" in extract_pdf_text(destination)
    assert "Invoice total" in extract_pdf_text(destination)
    assert "files and flow" in extract_pdf_text(destination)


def test_workspace_pdfs_are_scanned_and_compared_with_crosswalk(capsys):
    pdf_paths = sorted(PROJECT_ROOT.rglob("*.pdf"))
    reports = scan_pdfs(PROJECT_ROOT)
    crosswalk_path = PROJECT_ROOT / "data_cleaning" / "data" / "identity" / "crosswalk.csv"
    with crosswalk_path.open(encoding="utf-8-sig", newline="") as stream:
        source_files = {
            row["source_system"]
            for row in csv.DictReader(stream)
            if row["source_system"].casefold().endswith(".pdf")
        }
    existing_names = {path.name for path in pdf_paths}
    print(
        json.dumps(
            {
                "workspace_pdf_count": len(pdf_paths),
                "crosswalk_pdf_sources": len(source_files),
                "crosswalk_sources_present": len(source_files & existing_names),
                "crosswalk_sources_missing": len(source_files - existing_names),
                "reports": reports,
            },
            ensure_ascii=False,
            indent=2,
        )
    )

    output = capsys.readouterr().out
    assert len(reports) == len(pdf_paths)
    assert "workspace_pdf_count" in output
    assert all(
        {
            "file_name",
            "page_count",
            "detected_language",
            "fonts_embedded",
            "encoding_valid",
            "status",
            "detail",
        }
        <= report.keys()
        for report in reports
    )
