"""Validate bilingual PDF text extraction and font resources."""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any

try:
    import pymupdf
except ImportError:
    try:
        import fitz as pymupdf
    except ImportError:
        pymupdf = None


PROJECT_ROOT = Path(__file__).resolve().parents[2]
VIETNAMESE_CHARACTERS = re.compile(
    r"[ăâđêôơưĂÂĐÊÔƠƯ"
    r"áàảãạấầẩẫậắằẳẵặ"
    r"éèẻẽẹếềểễệ"
    r"íìỉĩị"
    r"óòỏõọốồổỗộớờởỡợ"
    r"úùủũụứừửữự"
    r"ýỳỷỹỵ"
    r"ÁÀẢÃẠẤẦẨẪẬẮẰẲẴẶ"
    r"ÉÈẺẼẸẾỀỂỄỆ"
    r"ÍÌỈĨỊ"
    r"ÓÒỎÕỌỐỒỔỖỘỚỜỞỠỢ"
    r"ÚÙỦŨỤỨỪỬỮỰ"
    r"ÝỲỶỸỴ]"
)
VIETNAMESE_TERMS = (
    "báo giá",
    "hóa đơn",
    "hợp đồng",
    "khách hàng",
    "không",
    "nguyễn",
    "người",
    "thanh toán",
    "tiếng việt",
    "và",
)
ENGLISH_TERMS = (
    "agreement",
    "amount",
    "and",
    "contract",
    "customer",
    "date",
    "invoice",
    "notes",
    "pay",
    "quotation",
    "the",
    "total",
)
ENCODING_ERROR_PATTERNS = (
    ("replacement character", re.compile("\ufffd")),
    ("Vietnamese mojibake", re.compile(r"Ã|Æ|Ð|Þ|á»|Nguy\?n", re.IGNORECASE)),
    ("English punctuation mojibake", re.compile(r"â€™|â€œ|â€|â€“|â€”|ï¬")),
)
CONTROL_CHARACTERS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
PDF_REFERENCE = re.compile(r"(\d+)\s+\d+\s+R")


def _require_pdf_engine() -> Any:
    if pymupdf is None:
        raise RuntimeError(
            "PDF validation requires PyMuPDF. Install it with "
            "'python -m pip install PyMuPDF'."
        )
    return pymupdf


def _normalize_extracted_text(text: str) -> str:
    return (
        unicodedata.normalize("NFKC", text)
        .replace("\u00a0", " ")
        .replace("\u00ad", "-")
        .replace("\u2011", "-")
    )


def _language_for_text(text: str) -> str | None:
    if not text.strip():
        return None

    normalized = text.casefold()
    has_vietnamese = bool(VIETNAMESE_CHARACTERS.search(text)) or any(
        term in normalized for term in VIETNAMESE_TERMS
    )
    has_english = any(
        re.search(rf"\b{re.escape(term)}\b", normalized) for term in ENGLISH_TERMS
    )
    if has_vietnamese and has_english:
        return "MIXED"
    if has_vietnamese:
        return "VI"
    return "EN"


def _references(document: Any, xref: int, key: str) -> list[int]:
    value_type, value = document.xref_get_key(xref, key)
    if value_type == "xref":
        match = PDF_REFERENCE.search(value)
        return [int(match.group(1))] if match else []
    return [int(value) for value in PDF_REFERENCE.findall(value)]


def _has_font_program(document: Any, font_xref: int) -> bool:
    descendants = _references(document, font_xref, "DescendantFonts")
    font_objects = [font_xref, *descendants]
    descriptors = [
        descriptor
        for font_object in font_objects
        for descriptor in _references(document, font_object, "FontDescriptor")
    ]
    for descriptor in descriptors:
        for key in ("FontFile", "FontFile2", "FontFile3"):
            value_type, value = document.xref_get_key(descriptor, key)
            if value_type == "xref" and value != "null":
                return True
    return False


def _font_findings(document: Any) -> tuple[bool, list[str]]:
    fonts: dict[int, str] = {}
    for page in document:
        for font_info in page.get_fonts(full=True):
            xref = int(font_info[0])
            if xref > 0:
                fonts.setdefault(xref, str(font_info[3]))

    if not fonts:
        return False, ["No extractable font resources were found."]

    findings: list[str] = []
    all_embedded = True
    for xref, name in fonts.items():
        if not _has_font_program(document, xref):
            all_embedded = False
            findings.append(f"Font {name} is not embedded.")
        to_unicode = document.xref_get_key(xref, "ToUnicode")
        if to_unicode[0] == "null" or to_unicode[1] == "null":
            findings.append(f"Font {name} has no /ToUnicode map.")
    return all_embedded, findings


def _encoding_findings(text: str) -> list[str]:
    findings = [
        message
        for message, pattern in ENCODING_ERROR_PATTERNS
        if pattern.search(text)
    ]
    control_count = len(CONTROL_CHARACTERS.findall(text))
    if text and control_count / len(text) > 0.01:
        findings.append(
            f"Abnormal control-character rate: {control_count}/{len(text)}."
        )
    return findings


def extract_pdf_text(pdf_path: str | Path) -> str:
    """Extract all page text, retaining page boundaries as newlines."""
    engine = _require_pdf_engine()
    with engine.open(pdf_path) as document:
        return "\n".join(
            _normalize_extracted_text(page.get_text("text")) for page in document
        )


def validate_pdf(pdf_path: str | Path) -> dict[str, object]:
    """Return bilingual text and embedded-font checks for one PDF."""
    engine = _require_pdf_engine()
    path = Path(pdf_path)
    if not path.is_file():
        raise FileNotFoundError(f"PDF not found: {path}")

    with engine.open(path) as document:
        page_count = document.page_count
        page_texts = [
            _normalize_extracted_text(page.get_text("text")) for page in document
        ]
        text = "\n".join(page_texts)
        if not text.strip():
            return {
                "file_name": path.name,
                "page_count": page_count,
                "detected_language": None,
                "fonts_embedded": False,
                "encoding_valid": None,
                "status": "needs_ocr",
                "detail": "No extractable text layer was found. OCR is required.",
            }

        fonts_embedded, font_findings = _font_findings(document)
        encoding_findings = _encoding_findings(text)
        if font_findings:
            encoding_findings.extend(
                finding for finding in font_findings if "/ToUnicode" in finding
            )
        encoding_valid = not encoding_findings
        details = font_findings + [
            finding for finding in encoding_findings if finding not in font_findings
        ]
        if not details:
            details.append("Embedded fonts and bilingual text encoding are valid.")

        return {
            "file_name": path.name,
            "page_count": page_count,
            "detected_language": _language_for_text(text),
            "fonts_embedded": fonts_embedded,
            "encoding_valid": encoding_valid,
            "status": "passed" if fonts_embedded and encoding_valid else "failed",
            "detail": " ".join(details),
        }


def scan_pdfs(target: str | Path) -> list[dict[str, object]]:
    """Validate a PDF file or recursively scan all PDFs under a directory."""
    path = Path(target)
    if path.is_file():
        paths = [path] if path.suffix.casefold() == ".pdf" else []
    elif path.is_dir():
        excluded = {".git", ".venv", "node_modules", "__pycache__"}
        paths = sorted(
            candidate
            for candidate in path.rglob("*.pdf")
            if not any(part in excluded for part in candidate.parts)
        )
        paths.extend(
            candidate
            for candidate in path.rglob("*.PDF")
            if not any(part in excluded for part in candidate.parts)
        )
        paths = sorted(set(paths))
    else:
        raise FileNotFoundError(f"PDF scan target not found: {path}")
    return [validate_pdf(pdf_path) for pdf_path in paths]


def _default_font_path() -> Path:
    candidates = (
        Path("C:/Windows/Fonts/arial.ttf"),
        Path("C:/Windows/Fonts/times.ttf"),
        Path("/System/Library/Fonts/Supplemental/Arial.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"),
        Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"),
    )
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(
        "No supported Unicode font was found. Pass font_path pointing to an "
        "installed Arial, Times New Roman, Roboto, Inter, or DejaVu Sans font."
    )


def _wrap_paragraph(paragraph: str, font: Any, font_size: float, width: float) -> list[str]:
    if not paragraph:
        return [""]
    words = paragraph.split()
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if font.text_length(candidate, fontsize=font_size) <= width:
            current = candidate
            continue
        if current:
            lines.append(current)
            current = ""
        if font.text_length(word, fontsize=font_size) <= width:
            current = word
            continue
        fragment = ""
        for character in word:
            if fragment and font.text_length(fragment + character, fontsize=font_size) > width:
                lines.append(fragment)
                fragment = character
            else:
                fragment += character
        current = fragment
    if current:
        lines.append(current)
    return lines


def standardize_pdf(
    input_path: str | Path,
    output_path: str | Path,
    font_path: str | Path | None = None,
) -> dict[str, object]:
    """Reflow a text PDF with an embedded Unicode font and validate the output.

    Scanned PDFs are not rewritten; the returned result marks them as needing OCR.
    """
    engine = _require_pdf_engine()
    source = Path(input_path)
    destination = Path(output_path)
    if source.resolve() == destination.resolve():
        raise ValueError("The output PDF must not overwrite the source PDF.")
    source_result = validate_pdf(source)
    if source_result["status"] == "needs_ocr":
        return {
            "status": "needs_ocr",
            "source_check": source_result,
            "output_check": None,
            "output_path": None,
        }

    selected_font = Path(font_path) if font_path is not None else _default_font_path()
    if not selected_font.is_file():
        raise FileNotFoundError(f"Unicode font not found: {selected_font}")

    with engine.open(source) as source_document:
        page_texts = [page.get_text("text") for page in source_document]

    normalized_pages = [
        _normalize_extracted_text(page_text)
        for page_text in page_texts
    ]
    font = engine.Font(fontfile=str(selected_font))
    unsupported = sorted(
        {
            character
            for page_text in normalized_pages
            for character in page_text
            if not character.isspace() and not font.has_glyph(ord(character))
        }
    )
    if unsupported:
        raise ValueError(
            "Selected Unicode font does not support extracted characters: "
            + ", ".join(repr(character) for character in unsupported[:12])
        )

    page_width, page_height = 595.0, 842.0
    margin, font_size, line_height = 42.0, 10.5, 14.0
    output_document = engine.open()
    current_page = output_document.new_page(width=page_width, height=page_height)
    current_page.insert_font(fontname="UnicodeFont", fontfile=str(selected_font))
    y = margin + font_size

    for page_text in normalized_pages:
        for paragraph in page_text.splitlines():
            lines = _wrap_paragraph(
                paragraph, font, font_size, page_width - 2 * margin
            )
            for line in lines:
                if y + line_height > page_height - margin:
                    current_page = output_document.new_page(
                        width=page_width, height=page_height
                    )
                    current_page.insert_font(
                        fontname="UnicodeFont", fontfile=str(selected_font)
                    )
                    y = margin + font_size
                if line:
                    current_page.insert_text(
                        (margin, y),
                        line,
                        fontname="UnicodeFont",
                        fontsize=font_size,
                    )
                y += line_height
            y += line_height / 2

    destination.parent.mkdir(parents=True, exist_ok=True)
    output_document.save(destination, garbage=4, deflate=True)
    output_document.close()
    output_result = validate_pdf(destination)
    status = str(output_result["status"])
    return {
        "status": status,
        "source_check": source_result,
        "output_check": output_result,
        "output_path": str(destination),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate bilingual PDF fonts and text encoding."
    )
    parser.add_argument(
        "target",
        nargs="?",
        type=Path,
        default=PROJECT_ROOT,
        help="PDF file or directory to scan (default: project workspace).",
    )
    parser.add_argument("--output", type=Path, help="Write the JSON report to a file.")
    args = parser.parse_args(argv)

    results = scan_pdfs(args.target)
    report = json.dumps(results, ensure_ascii=False, indent=2)
    if args.output:
        args.output.write_text(report + "\n", encoding="utf-8")
    else:
        if hasattr(sys.stdout, "reconfigure"):
            sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
        print(report)
    return 1 if any(result["status"] != "passed" for result in results) else 0


if __name__ == "__main__":
    raise SystemExit(main())
