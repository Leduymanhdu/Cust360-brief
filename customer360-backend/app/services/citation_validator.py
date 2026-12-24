"""
Citation source validation for Issue 11 — Hoàn thiện Citation và khả năng truy vết nguồn.

Acceptance Criteria được enforce tại đây:
- AC3: Citation không được tạo từ PDF chưa duyệt (injection_flag=True),
       không usable (is_usable=False), hoặc thuộc Account khác.
- AC1: Trả đủ loại nguồn, ID bản ghi, tên file, số trang, đoạn trích và trạng thái kiểm tra.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from sqlalchemy.orm import Session

from app.models import CommercialRecord, PdfText


@dataclass(frozen=True)
class PdfSourceValidation:
    """Kết quả kiểm tra một bản ghi PdfText trước khi dùng làm nguồn citation."""

    pdf_text_id: UUID
    is_valid: bool
    reason: Literal[
        "OK",
        "INJECTION_FLAGGED",   # injection_flag = True → bị từ chối
        "NOT_USABLE",          # is_usable = False   → bị từ chối
        "WRONG_ACCOUNT",       # account_id không khớp → bị từ chối
        "MISSING",             # row không tồn tại    → bị từ chối
    ]


@dataclass(frozen=True)
class CommercialSourceValidation:
    """Kết quả kiểm tra một bản ghi CommercialRecord trước khi dùng làm nguồn citation."""

    commercial_record_id: UUID
    is_valid: bool
    reason: Literal["OK", "WRONG_ACCOUNT", "MISSING"]


def validate_pdf_source(
    db: Session,
    pdf_text_id: UUID,
    expected_account_id: UUID,
) -> PdfSourceValidation:
    """
    Kiểm tra PdfText theo AC3:
    - Không được có injection_flag = True
    - Phải có is_usable = True
    - Phải thuộc account_id tương ứng
    """
    row = db.get(PdfText, pdf_text_id)
    if row is None:
        return PdfSourceValidation(pdf_text_id=pdf_text_id, is_valid=False, reason="MISSING")
    if row.account_id != expected_account_id:
        return PdfSourceValidation(pdf_text_id=pdf_text_id, is_valid=False, reason="WRONG_ACCOUNT")
    if row.injection_flag:
        return PdfSourceValidation(pdf_text_id=pdf_text_id, is_valid=False, reason="INJECTION_FLAGGED")
    if not row.is_usable:
        return PdfSourceValidation(pdf_text_id=pdf_text_id, is_valid=False, reason="NOT_USABLE")
    return PdfSourceValidation(pdf_text_id=pdf_text_id, is_valid=True, reason="OK")


def validate_commercial_source(
    db: Session,
    commercial_record_id: UUID,
    expected_account_id: UUID,
) -> CommercialSourceValidation:
    """
    Kiểm tra CommercialRecord theo AC3:
    - Phải thuộc account_id tương ứng
    """
    row = db.get(CommercialRecord, commercial_record_id)
    if row is None:
        return CommercialSourceValidation(
            commercial_record_id=commercial_record_id,
            is_valid=False,
            reason="MISSING",
        )
    if row.account_id != expected_account_id:
        return CommercialSourceValidation(
            commercial_record_id=commercial_record_id,
            is_valid=False,
            reason="WRONG_ACCOUNT",
        )
    return CommercialSourceValidation(
        commercial_record_id=commercial_record_id,
        is_valid=True,
        reason="OK",
    )


def filter_valid_pdf_sources(
    db: Session,
    account_id: UUID,
    pdf_texts: list[PdfText],
) -> list[tuple[PdfText, PdfSourceValidation]]:
    """
    Lọc danh sách PdfText, trả về chỉ những bản ghi hợp lệ kèm kết quả validation.
    Dùng trong generate_briefing() để đảm bảo AC3.
    """
    result = []
    for page in pdf_texts:
        v = validate_pdf_source(db, page.id, account_id)
        if v.is_valid:
            result.append((page, v))
    return result


def filter_valid_commercial_sources(
    db: Session,
    account_id: UUID,
    records: list[CommercialRecord],
) -> list[tuple[CommercialRecord, CommercialSourceValidation]]:
    """
    Lọc danh sách CommercialRecord, trả về chỉ những bản ghi hợp lệ kèm kết quả validation.
    """
    result = []
    for record in records:
        v = validate_commercial_source(db, record.id, account_id)
        if v.is_valid:
            result.append((record, v))
    return result
