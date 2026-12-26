from datetime import timezone
from typing import Literal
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

    # Map to AccountSummary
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
        "Returns usable extracted PDF text and stored commercial quotation/order "
        "records for an active account. Commercial filters do not filter PDF items. "
        "Results are ordered by refresh time descending, then evidence type and ID "
        "ascending, and paginated with limit/offset."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required."},
        403: {"model": ErrorResponse, "description": "Account access denied."},
        404: {"model": ErrorResponse, "description": "Account not found."},
    },
)
def list_account_evidence(
    account_id: UUID,
    evidence_type: Literal["ALL", "COMMERCIAL", "PDF"] = Query(
        default="ALL",
        description="Evidence category: ALL, COMMERCIAL, or PDF.",
    ),
    source_system: str | None = Query(
        default=None,
        max_length=100,
        description="Exact commercial source system; not applied to PDF records.",
    ),
    record_type: Literal["QUOTATION", "ORDER"] | None = Query(
        default=None,
        description="Commercial record type.",
    ),
    status: str | None = Query(
        default=None,
        max_length=30,
        description="Exact commercial record status.",
    ),
    currency: Literal["VND", "USD"] | None = Query(
        default=None,
        description="Commercial record currency.",
    ),
    limit: int = Query(default=50, ge=1, le=100, description="Maximum number of results."),
    offset: int = Query(default=0, ge=0, description="Zero-based result offset."),
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EvidenceListResponse:
    """Return stored evidence for an account after checking the caller's scope."""
    check_account_access(user, account_id)

    account = (
        db.query(Account)
        .filter(Account.id == account_id, Account.status == "ACTIVE")
        .first()
    )
    if account is None:
        raise HTTPException(status_code=404, detail="Account not found.")

    fetch_count = offset + limit
    items: list[CommercialEvidence | PdfEvidence] = []
    total = 0

    if evidence_type in ("ALL", "COMMERCIAL"):
        commercial_query = db.query(CommercialRecord).filter(
            CommercialRecord.account_id == account_id
        )
        if source_system is not None:
            commercial_query = commercial_query.filter(
                CommercialRecord.source_system == source_system.strip()
            )
        if record_type is not None:
            commercial_query = commercial_query.filter(
                CommercialRecord.record_type == record_type
            )
        if status is not None:
            commercial_query = commercial_query.filter(
                CommercialRecord.status == status.strip()
            )
        if currency is not None:
            commercial_query = commercial_query.filter(
                CommercialRecord.currency == currency
            )

        total += commercial_query.count()
        commercial_rows = (
            commercial_query.order_by(
                CommercialRecord.created_at.desc(),
                CommercialRecord.id.asc(),
            )
            .limit(fetch_count)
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
        pdf_query = db.query(PdfText).filter(
            PdfText.account_id == account_id,
            PdfText.is_usable.is_(True),
        )
        total += pdf_query.count()
        pdf_rows = (
            pdf_query.order_by(
                PdfText.extracted_at.desc(),
                PdfText.id.asc(),
            )
            .limit(fetch_count)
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
                    is_usable=True,
                    lineage=EvidenceLineage(
                        evidence_id=row.id,
                        file_name=row.file_name,
                        file_hash=row.file_hash,
                        page_number=row.page_number,
                    ),
                )
            )

    items.sort(key=lambda item: (item.evidence_type, str(item.evidence_id)))
    items.sort(key=lambda item: item.refresh_at, reverse=True)
    paged_items = items[offset:fetch_count]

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
