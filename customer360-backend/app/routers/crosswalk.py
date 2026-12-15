from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Account, Crosswalk
from app.schemas import (
    CrosswalkCreateRequest,
    CrosswalkResponse,
    CrosswalkReviewRequest,
    CrosswalkReviewStatus,
    ErrorResponse,
    UserRole,
)
from app.security import check_account_access, require_role

router = APIRouter(prefix="/crosswalk", tags=["Crosswalk"])

read_access = require_role(UserRole.ADMIN, UserRole.REVIEWER, UserRole.SALES)
create_access = require_role(UserRole.ADMIN, UserRole.SALES)
review_access = require_role(UserRole.ADMIN, UserRole.REVIEWER)


def _response(row: Crosswalk) -> CrosswalkResponse:
    return CrosswalkResponse(
        id=row.id,
        source_system=row.source_system,
        source_account_id=row.source_account_id,
        source_account_name=row.source_account_name,
        account_id=row.account_id,
        mapped_by=row.mapped_by,
        source_pdf_name=row.source_pdf_name,
        source_pdf_path=row.source_pdf_path,
        review_status=CrosswalkReviewStatus(row.review_status),
        reviewed_by=row.reviewed_by,
        created_at=row.created_at,
    )


@router.get(
    "",
    response_model=list[CrosswalkResponse],
    summary="List Crosswalk mappings visible to the caller",
    responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}},
)
def list_crosswalk_mappings(
    review_status: CrosswalkReviewStatus | None = Query(default=None),
    user: dict = Depends(read_access),
    db: Session = Depends(get_db),
) -> list[CrosswalkResponse]:
    query = db.query(Crosswalk)
    if user["user"].role == UserRole.SALES:
        query = query.filter(
            Crosswalk.mapped_by == user["db_user"].id,
            Crosswalk.account_id.in_(user["account_ids"]),
        )
    if review_status is not None:
        query = query.filter(Crosswalk.review_status == review_status.value)

    return [_response(row) for row in query.order_by(Crosswalk.created_at.desc()).all()]


@router.post(
    "",
    response_model=CrosswalkResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a source-account mapping",
    responses={
        401: {"model": ErrorResponse},
        403: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
    },
)
def create_crosswalk_mapping(
    payload: CrosswalkCreateRequest,
    user: dict = Depends(create_access),
    db: Session = Depends(get_db),
) -> CrosswalkResponse:
    source_system = payload.source_system.strip()
    source_account_id = payload.source_account_id.strip()
    if not source_system or not source_account_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Source system and source account ID cannot be blank.",
        )

    account = (
        db.query(Account)
        .filter(Account.id == payload.account_id, Account.status == "ACTIVE")
        .first()
    )
    if account is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active account not found.",
        )
    check_account_access(user, account.id)

    row = Crosswalk(
        source_system=source_system,
        source_account_id=source_account_id,
        source_account_name=payload.source_account_name,
        account_id=account.id,
        mapped_by=user["db_user"].id,
        source_pdf_name=payload.source_pdf_name,
        source_pdf_path=payload.source_pdf_path,
        review_status=CrosswalkReviewStatus.PENDING.value,
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A mapping already exists for this source system and account ID.",
        ) from exc
    db.refresh(row)
    return _response(row)


@router.patch(
    "/{crosswalk_id}/review",
    response_model=CrosswalkResponse,
    summary="Approve or reject a pending Crosswalk mapping",
    responses={
        401: {"model": ErrorResponse},
        403: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
    },
)
def review_crosswalk_mapping(
    crosswalk_id: UUID,
    payload: CrosswalkReviewRequest,
    user: dict = Depends(review_access),
    db: Session = Depends(get_db),
) -> CrosswalkResponse:
    row = db.query(Crosswalk).filter(Crosswalk.id == crosswalk_id).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Crosswalk mapping not found.",
        )
    if row.review_status != CrosswalkReviewStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only pending mappings can be reviewed.",
        )
    if row.mapped_by is not None and row.mapped_by == user["db_user"].id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="A mapper cannot review their own mapping.",
        )

    row.review_status = payload.review_status
    row.reviewed_by = user["db_user"].id
    db.commit()
    db.refresh(row)
    return _response(row)
