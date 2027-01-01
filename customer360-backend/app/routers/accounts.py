from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Account
from app.schemas import (
    AccountSearchResponse,
    AccountSummary,
    CommercialSummaryResponse,
    ErrorResponse,
    EvidenceListResponse,
)
from app.security import check_account_access, get_current_user
from app.services.commercial_summary_service import get_account_commercial_summary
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
    summary="List commercial and approved PDF evidence for an authorized account",
    description=(
        "Returns usable, non-flagged extracted PDF text backed by an APPROVED "
        "Crosswalk mapping for the same account, together with stored commercial "
        "quotation/order records. Commercial filters do not filter PDF items. "
        "Results are ordered by refresh time descending, then evidence type and ID "
        "ascending, and paginated with limit/offset."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required."},
        403: {"model": ErrorResponse, "description": "ACC-002 Account access denied."},
        404: {"model": ErrorResponse, "description": "ACC-001 Account not found."},
    },
)
def get_account_evidence(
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
    limit: int = Query(
        default=50,
        ge=1,
        le=100,
        description="Maximum number of results.",
    ),
    offset: int = Query(
        default=0,
        ge=0,
        description="Zero-based result offset.",
    ),
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EvidenceListResponse:
    """Return eligible evidence for an active account within the caller's scope."""
    account = (
        db.query(Account)
        .filter(Account.id == account_id, Account.status == "ACTIVE")
        .first()
    )
    if account is None:
        raise HTTPException(status_code=404, detail="Account not found.")
    check_account_access(user, account_id)

    return list_account_evidence(
        db,
        account_id=account_id,
        evidence_type=evidence_type,
        source_system=source_system,
        record_type=record_type,
        status=status,
        currency=currency,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{account_id}/commercial-summary",
    response_model=CommercialSummaryResponse,
    summary="Get deterministic commercial summary for an authorized account",
    description=(
        "Delegates all commercial totals, status filtering, and currency rounding "
        "to the Task 2 deterministic commercial calculator. Returns separate VND "
        "and USD summaries with zero totals matching each currency's precision "
        "when no eligible commercial records exist."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required."},
        403: {"model": ErrorResponse, "description": "ACC-002 Account access denied."},
        404: {"model": ErrorResponse, "description": "ACC-001 Account not found."},
    },
)
def get_commercial_summary(
    account_id: UUID,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommercialSummaryResponse:
    """Return calculated commercial totals for an active account within the caller's scope."""
    account = (
        db.query(Account)
        .filter(Account.id == account_id, Account.status == "ACTIVE")
        .first()
    )
    if account is None:
        raise HTTPException(status_code=404, detail="Account not found.")
    check_account_access(user, account_id)

    return get_account_commercial_summary(db, account_id=account_id)
