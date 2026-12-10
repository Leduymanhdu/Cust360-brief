from datetime import timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Account, CommercialRecord, PdfText
from app.schemas import (
    AccountSearchResponse,
    AccountSummary,
    CommercialEvidence,
    EvidenceLineage,
    EvidenceListResponse,
    EvidencePagination,
    ErrorResponse,
    PdfEvidence,
)
from app.security import check_account_access, get_current_user
from app.services.user_service import search_accounts_by_scope

router = APIRouter(prefix="/accounts", tags=["Accounts"])


@router.get(
    "/search",
    response_model=AccountSearchResponse,
    summary="Search accounts by legal name or tax code within caller's account scope",
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required."},
    },
)
def search_accounts(
    q: str = Query(
        default="",
        min_length=0,
        max_length=200,
        description="Partial account name or exact/partial tax code.",
        examples=["ABC"],
    ),
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccountSearchResponse:
    """Return only accounts in the caller's authorized account scope from the database.

    Multiple matches require manual selection by the client.
    """
    query = q.strip()
    allowed_ids = user["account_ids"]

    db_accounts = search_accounts_by_scope(db, query, allowed_ids)

    # Chuyển entity database sang schema phản hồi công khai.
    results = []
    total_matches = len(db_accounts)

    for acc in db_accounts:
        match_status = (
            "EXACT"
            if acc.tax_code and acc.tax_code.casefold() == query.casefold()
            else "AMBIGUOUS"
            if total_matches > 1
            else "SINGLE"
        )
        results.append(
            AccountSummary(
                id=acc.id,
                legal_name=acc.legal_name,
                tax_code=acc.tax_code,
                industry=acc.industry,
                status=acc.status,
                match_status=match_status,
            )
        )

    return AccountSearchResponse(
        results=results,
        requires_manual_selection=len(results) > 1,
    )


@router.get(
    "/{account_id}/evidence",
    response_model=EvidenceListResponse,
    summary="List commercial and PDF evidence for an authorized account",
    description=(
        "Returns stored, usable PDF page text and commercial quotation/order records. "
        "Commercial filters apply only to commercial records; PDF records are unaffected "
        "by those filters when evidence_type is ALL. Results are ordered by refresh_at "
        "descending, then evidence_type and evidence_id ascending. Pagination uses "
        "limit/offset; cursor pagination is not supported."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required."},
        403: {"model": ErrorResponse, "description": "ACC-002 Account access denied."},
        404: {"model": ErrorResponse, "description": "ACC-001 Account not found."},
    },
)
def list_account_evidence(
    account_id: UUID,
    evidence_type: str = Query(
        default="ALL",
        pattern="^(ALL|COMMERCIAL|PDF)$",
        description=(
            "Evidence category: ALL (default), COMMERCIAL, or PDF. PDFs returned by "
            "this endpoint are limited to usable extracted text."
        ),
    ),
    source_system: str | None = Query(
        default=None,
        max_length=100,
        description="Exact commercial source system; not applied to PDF records.",
    ),
    record_type: str | None = Query(
        default=None,
        pattern="^(QUOTATION|ORDER)$",
        description="Commercial record type: QUOTATION or ORDER.",
    ),
    status: str | None = Query(
        default=None,
        max_length=30,
        description="Exact commercial record status.",
    ),
    currency: str | None = Query(
        default=None,
        pattern="^(VND|USD)$",
        description="Commercial record currency: VND or USD.",
    ),
    limit: int = Query(
        default=50,
        ge=1,
        le=100,
        description="Maximum number of results (1-100; default 50).",
    ),
    offset: int = Query(default=0, ge=0, description="Zero-based result offset."),
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EvidenceListResponse:
    """Trả về evidence thật trong database, không tự tạo dữ liệu khi thiếu."""
    check_account_access(user, account_id)

    account = (
        db.query(Account)
        .filter(Account.id == account_id, Account.status == "ACTIVE")
        .first()
    )
    if account is None:
        raise HTTPException(status_code=404, detail="Account not found.")

    # Gom hai loại evidence về cùng danh sách trước khi phân trang.
    items: list[CommercialEvidence | PdfEvidence] = []

    if evidence_type in ("ALL", "COMMERCIAL"):
        query = db.query(CommercialRecord).filter(CommercialRecord.account_id == account_id)
        if source_system:
            query = query.filter(CommercialRecord.source_system == source_system.strip())
        if record_type:
            query = query.filter(CommercialRecord.record_type == record_type)
        if status:
            query = query.filter(CommercialRecord.status == status.strip())
        if currency:
            query = query.filter(CommercialRecord.currency == currency)

        commercial_rows = (
            query
            .order_by(CommercialRecord.record_date.desc(), CommercialRecord.id.asc())
            .all()
        )
        for row in commercial_rows:
            refresh_at = row.created_at
            if refresh_at.tzinfo is None:
                refresh_at = refresh_at.replace(tzinfo=timezone.utc)
            items.append(
                CommercialEvidence(
                    evidence_id=row.id,
                    account_id=row.account_id,
                    source_id=row.source_record_id,
                    source_system=row.source_system,
                    source_record_id=row.source_record_id,
                    record_type=row.record_type,
                    status=row.status,
                    currency=row.currency,
                    amount=row.total_amount,
                    record_date=row.record_date,
                    refresh_at=refresh_at,
                    lineage=EvidenceLineage(
                        evidence_id=row.id,
                        source_system=row.source_system,
                        source_record_id=row.source_record_id,
                    ),
                )
            )

    if evidence_type in ("ALL", "PDF"):
        pdf_rows = (
            db.query(PdfText)
            .filter(PdfText.account_id == account_id, PdfText.is_usable.is_(True))
            .order_by(PdfText.extracted_at.desc(), PdfText.page_number.asc().nullsfirst(), PdfText.id.asc())
            .all()
        )
        for row in pdf_rows:
            refresh_at = row.extracted_at
            if refresh_at.tzinfo is None:
                refresh_at = refresh_at.replace(tzinfo=timezone.utc)
            items.append(
                PdfEvidence(
                    evidence_id=row.id,
                    account_id=row.account_id,
                    file_name=row.file_name,
                    file_hash=row.file_hash,
                    source_id=row.file_hash,
                    page_number=row.page_number,
                    extracted_text=row.extracted_text,
                    source_date=None,
                    refresh_at=refresh_at,
                    is_usable=row.is_usable,
                    lineage=EvidenceLineage(
                        evidence_id=row.id,
                        file_name=row.file_name,
                        file_hash=row.file_hash,
                        page_number=row.page_number,
                    ),
                )
            )

    # Sắp xếp phụ để kết quả ổn định khi nhiều evidence có cùng refresh_at.
    items.sort(key=lambda item: (item.evidence_type, str(item.evidence_id)))
    items.sort(key=lambda item: item.refresh_at, reverse=True)
    total = len(items)
    paged_items = items[offset:offset + limit]

    return EvidenceListResponse(
        account_id=account_id,
        items=paged_items,
        pagination=EvidencePagination(
            limit=limit,
            offset=offset,
            total=total,
            has_more=offset + limit < total,
        ),
    )
