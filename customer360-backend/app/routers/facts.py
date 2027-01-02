"""Hàng chờ duyệt và chi tiết fact trích từ PDF Crosswalk đã duyệt (KAN-83).

Router chỉ đọc. Tác vụ này phục vụ người đánh giá tìm fact đang chờ, đối chiếu
giá trị GPT đề xuất với nội dung trang PDF nguồn; thao tác duyệt không thuộc
phạm vi nhiệm vụ này.
"""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Account, CrosswalkSourcePdf, ExtractedFact, PdfText
from app.schemas import (
    ErrorResponse,
    FactPageContent,
    FactPageFact,
    FactReviewDetailResponse,
    FactFilterOption,
    FactReviewFilterOptions,
    FactReviewListResponse,
    FactReviewQueueItem,
    FactReviewStatus,
    FactSectionKey,
    FactType,
    UserRole,
)
from app.security import require_role

router = APIRouter(prefix="/facts", tags=["Facts"])

# Hàng chờ fact chỉ dành cho Data Steward/Reviewer: ADMIN và REVIEWER.
read_access = require_role(UserRole.ADMIN, UserRole.REVIEWER)

_AUTH_RESPONSES = {401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}}


def _scoped(query, user: dict):
    """Giới hạn truy vấn theo Account Scope cho người dùng không phải ADMIN.

    ADMIN bỏ qua ràng buộc Account; REVIEWER chỉ thấy Account còn hoạt động
    (toàn bộ phạm vi của mình). Mọi truy vấn đều lọc trên bảng extracted_facts.
    """
    if user["user"].role == UserRole.ADMIN:
        return query
    return query.filter(ExtractedFact.account_id.in_(user["account_ids"]))


def _filter_options(db: Session, user: dict) -> FactReviewFilterOptions:
    """Tập Account và PDF nguồn có trong hàng chờ, không phụ thuộc bộ lọc hiện tại."""
    account_rows = (
        _scoped(
            db.query(ExtractedFact.account_id, Account.legal_name).join(
                Account, Account.id == ExtractedFact.account_id
            ),
            user,
        )
        .distinct()
        .order_by(Account.legal_name)
        .all()
    )
    pdf_rows = (
        _scoped(
            db.query(
                ExtractedFact.source_pdf_upload_id, CrosswalkSourcePdf.file_name
            ).join(
                CrosswalkSourcePdf,
                CrosswalkSourcePdf.id == ExtractedFact.source_pdf_upload_id,
            ),
            user,
        )
        .distinct()
        .order_by(CrosswalkSourcePdf.file_name)
        .all()
    )
    return FactReviewFilterOptions(
        accounts=[
            FactFilterOption(value=str(account_id), label=name or str(account_id))
            for account_id, name in account_rows
        ],
        source_pdfs=[
            FactFilterOption(value=str(upload_id), label=name or str(upload_id))
            for upload_id, name in pdf_rows
        ],
    )


def _queue_item(
    row: ExtractedFact,
    account_name: str | None,
    source_pdf_name: str | None,
) -> FactReviewQueueItem:
    """Map ORM row sang schema hàng chờ, chuẩn hóa enum và confidence."""
    return FactReviewQueueItem(
        id=row.id,
        account_id=row.account_id,
        account_name=account_name,
        source_pdf_upload_id=row.source_pdf_upload_id,
        source_pdf_name=source_pdf_name,
        pdf_text_id=row.pdf_text_id,
        page_number=row.page_number,
        section_key=FactSectionKey(row.section_key),
        fact_type=FactType(row.fact_type),
        value=row.value,
        evidence_quote=row.evidence_quote,
        confidence=float(row.confidence),
        review_status=FactReviewStatus(row.review_status),
        created_at=row.created_at,
    )


@router.get(
    "",
    response_model=FactReviewListResponse,
    summary="Liệt kê fact chờ người đánh giá xử lý",
    responses=_AUTH_RESPONSES,
)
def list_extracted_facts(
    account_id: UUID | None = Query(default=None, description="Lọc theo Account."),
    source_pdf_upload_id: UUID | None = Query(
        default=None, description="Lọc theo PDF nguồn (upload)."
    ),
    section_key: FactSectionKey | None = Query(
        default=None, description="Lọc theo phần (section)."
    ),
    review_status: FactReviewStatus | None = Query(
        default=FactReviewStatus.PENDING,
        description="Lọc theo trạng thái duyệt; mặc định chỉ PENDING để tránh lẫn fact đã xử lý.",
    ),
    user: dict = Depends(read_access),
    db: Session = Depends(get_db),
) -> FactReviewListResponse:
    query = _scoped(db.query(ExtractedFact), user)
    if account_id is not None:
        query = query.filter(ExtractedFact.account_id == account_id)
    if source_pdf_upload_id is not None:
        query = query.filter(
            ExtractedFact.source_pdf_upload_id == source_pdf_upload_id
        )
    if section_key is not None:
        query = query.filter(ExtractedFact.section_key == section_key.value)
    if review_status is not None:
        query = query.filter(ExtractedFact.review_status == review_status.value)

    rows = (
        query.add_columns(Account.legal_name, CrosswalkSourcePdf.file_name)
        .outerjoin(Account, Account.id == ExtractedFact.account_id)
        .outerjoin(
            CrosswalkSourcePdf,
            CrosswalkSourcePdf.id == ExtractedFact.source_pdf_upload_id,
        )
        .order_by(ExtractedFact.created_at.desc())
        .all()
    )
    items = [
        _queue_item(row, account_name, source_pdf_name)
        for row, account_name, source_pdf_name in rows
    ]
    return FactReviewListResponse(
        items=items,
        total=len(items),
        filter_options=_filter_options(db, user),
    )


@router.get(
    "/{fact_id}",
    response_model=FactReviewDetailResponse,
    summary="Chi tiết một fact kèm các fact cùng trang và nội dung trang PDF",
    responses={**_AUTH_RESPONSES, 404: {"model": ErrorResponse}},
)
def get_extracted_fact_detail(
    fact_id: UUID,
    user: dict = Depends(read_access),
    db: Session = Depends(get_db),
) -> FactReviewDetailResponse:
    row = (
        _scoped(db.query(ExtractedFact), user)
        .filter(ExtractedFact.id == fact_id)
        .first()
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Extracted fact not found.",
        )

    account_name = (
        db.query(Account.legal_name).filter(Account.id == row.account_id).scalar()
    )
    source_pdf_name = (
        db.query(CrosswalkSourcePdf.file_name)
        .filter(CrosswalkSourcePdf.id == row.source_pdf_upload_id)
        .scalar()
    )
    fact = _queue_item(row, account_name, source_pdf_name)

    page: FactPageContent | None = None
    pdf_text = db.query(PdfText).filter(PdfText.id == row.pdf_text_id).first()
    if pdf_text is not None:
        page = FactPageContent(
            pdf_text_id=pdf_text.id,
            file_name=pdf_text.file_name,
            page_number=pdf_text.page_number or row.page_number,
            extracted_text=pdf_text.extracted_text,
            is_usable=pdf_text.is_usable,
            injection_flag=pdf_text.injection_flag,
        )

    page_rows = (
        db.query(ExtractedFact)
        .filter(
            ExtractedFact.pdf_text_id == row.pdf_text_id,
            ExtractedFact.page_number == row.page_number,
        )
        .order_by(ExtractedFact.fact_index)
        .all()
    )
    page_facts = [
        FactPageFact(
            id=item.id,
            fact_index=item.fact_index,
            section_key=FactSectionKey(item.section_key),
            fact_type=FactType(item.fact_type),
            value=item.value,
            evidence_quote=item.evidence_quote,
            confidence=float(item.confidence),
            review_status=FactReviewStatus(item.review_status),
            is_target=item.id == row.id,
        )
        for item in page_rows
    ]

    return FactReviewDetailResponse(fact=fact, page=page, page_facts=page_facts)
