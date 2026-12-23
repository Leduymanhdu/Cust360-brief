from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Account
from app.schemas import (
    AccountSearchResponse,
    AccountSummary,
    ErrorResponse,
    EvidenceListResponse,
    EvidenceSourceType,
)
from app.security import check_account_access, get_current_user
from app.services.evidence_service import list_account_evidence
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
    summary="List account evidence (PDF text and commercial records) within account scope",
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required."},
        403: {"model": ErrorResponse, "description": "ACC-002 Account access denied."},
        404: {"model": ErrorResponse, "description": "ACC-001 Account not found."},
    },
)
def list_account_evidence_endpoint(
    account_id: UUID,
    source_type: EvidenceSourceType | None = Query(
        default=None,
        description="Filter by evidence type: PDF or COMMERCIAL. Omit for all types.",
    ),
    record_type: str | None = Query(
        default=None,
        max_length=30,
        description="Filter commercial records by record type (e.g. ORDER, QUOTATION).",
    ),
    page: int = Query(default=1, ge=1, description="1-based page number."),
    page_size: int = Query(default=20, ge=1, le=100, description="Rows per page."),
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EvidenceListResponse:
    """Return only evidence belonging to the requested account in the caller's scope.

    PDF evidence is eligible only when the account owns it, the extracted text is
    usable, and an APPROVED Crosswalk mapping references the same PDF file name.
    """
    account = db.query(Account).filter(Account.id == account_id).first()
    if account is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )
    check_account_access(user, account_id)

    return list_account_evidence(
        db,
        account_id=account_id,
        source_type=source_type,
        record_type=record_type,
        page=page,
        page_size=page_size,
    )
