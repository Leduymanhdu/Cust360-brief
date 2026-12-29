import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from pathlib import PurePosixPath
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app import config
from app.database import get_db
from app.models import Account, Crosswalk, CrosswalkSourcePdf
from app.schemas import (
    CrosswalkCreateRequest,
    CrosswalkMappingDraftRequest,
    CrosswalkPdfUploadResponse,
    CrosswalkResponse,
    CrosswalkReviewRequest,
    CrosswalkReviewStatus,
    ErrorResponse,
    UnmappedCrosswalkPdfResponse,
    UserRole,
)
from app.security import check_account_access, require_role
from app.services.pdf_text_service import (
    PdfTextExtractionError,
    extract_crosswalk_pdf_pages,
)
from app.services.security_import_service import SecurityImportService

router = APIRouter(prefix="/crosswalk", tags=["Crosswalk"])

read_access = require_role(UserRole.ADMIN, UserRole.REVIEWER, UserRole.SALES)
create_access = require_role(UserRole.ADMIN, UserRole.SALES)
review_access = require_role(UserRole.ADMIN, UserRole.REVIEWER)
upload_access = require_role(UserRole.ADMIN, UserRole.SALES)


def _crosswalk_storage_dir(*, create: bool = False) -> Path:
    storage_root = config.UPLOAD_DIR.resolve()
    storage_dir = storage_root / "crosswalk"
    if create:
        storage_dir.mkdir(parents=True, exist_ok=True)
    resolved_dir = storage_dir.resolve()
    if resolved_dir != storage_dir:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Crosswalk storage directory must not be a symbolic link.",
        )
    return resolved_dir


def _resolve_pdf_path(pdf: CrosswalkSourcePdf) -> Path:
    expected_relative_path = PurePosixPath("crosswalk") / f"{pdf.id}.pdf"
    if PurePosixPath(pdf.storage_path) != expected_relative_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Crosswalk PDF not found.",
        )

    storage_root = config.UPLOAD_DIR.resolve()
    try:
        pdf_path = (storage_root.joinpath(*expected_relative_path.parts)).resolve(strict=True)
        pdf_path.relative_to(storage_root)
    except (OSError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Crosswalk PDF not found.",
        ) from exc

    if pdf_path.parent != _crosswalk_storage_dir() or not pdf_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Crosswalk PDF not found.",
        )
    return pdf_path


def _safe_file_name(file_name: str) -> str:
    basename = Path(file_name.replace("\\", "/")).name
    safe_name = re.sub(r"[\x00-\x1f\x7f]", "_", basename).strip()
    return safe_name[:500] or "source.pdf"


def _response(row: Crosswalk) -> CrosswalkResponse:
    source_pdf = row.source_pdf
    return CrosswalkResponse(
        id=row.id,
        source_system=row.source_system,
        source_account_id=row.source_account_id,
        source_account_name=row.source_account_name,
        account_id=row.account_id,
        account_name=row.account.legal_name if row.account else None,
        mapped_by=row.mapped_by,
        source_pdf_upload_id=row.source_pdf_upload_id,
        source_pdf_name=row.source_pdf_name,
        source_pdf_path=row.source_pdf_path,
        pdf_uploaded_by=source_pdf.uploaded_by if source_pdf else None,
        review_status=CrosswalkReviewStatus(row.review_status),
        reviewed_by=row.reviewed_by,
        reviewed_at=row.reviewed_at,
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
    query = db.query(Crosswalk).options(
        joinedload(Crosswalk.account),
        joinedload(Crosswalk.source_pdf),
    )
    if user["user"].role == UserRole.SALES:
        query = query.filter(
            Crosswalk.mapped_by == user["db_user"].id,
            Crosswalk.account_id.in_(user["account_ids"]),
        )
    if review_status is not None:
        query = query.filter(Crosswalk.review_status == review_status.value)

    return [_response(row) for row in query.order_by(Crosswalk.created_at.desc()).all()]


@router.get(
    "/uploads/unmapped",
    response_model=list[UnmappedCrosswalkPdfResponse],
    summary="List uploaded Crosswalk PDFs that still need a human mapping",
    dependencies=[Depends(review_access)],
)
def list_unmapped_crosswalk_pdfs(db: Session = Depends(get_db)) -> list[UnmappedCrosswalkPdfResponse]:
    mapped_upload_ids = db.query(Crosswalk.source_pdf_upload_id).filter(
        Crosswalk.source_pdf_upload_id.isnot(None)
    )
    rows = (
        db.query(CrosswalkSourcePdf)
        .filter(~CrosswalkSourcePdf.id.in_(mapped_upload_ids))
        .order_by(CrosswalkSourcePdf.created_at.desc())
        .all()
    )
    return [
        UnmappedCrosswalkPdfResponse(
            upload_id=row.id,
            file_name=row.file_name,
            uploaded_by=row.uploaded_by,
            created_at=row.created_at,
        )
        for row in rows
    ]


@router.get(
    "/uploads/{upload_id}/pdf",
    summary="Download an uploaded PDF that has not yet been mapped",
    dependencies=[Depends(review_access)],
    responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}, 404: {"model": ErrorResponse}},
)
def download_unmapped_crosswalk_pdf(upload_id: UUID, db: Session = Depends(get_db)) -> FileResponse:
    source_pdf = db.query(CrosswalkSourcePdf).filter(CrosswalkSourcePdf.id == upload_id).first()
    if source_pdf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Crosswalk PDF not found.")
    if db.query(Crosswalk.id).filter(Crosswalk.source_pdf_upload_id == upload_id).first() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This PDF already has a mapping.")
    return FileResponse(
        _resolve_pdf_path(source_pdf),
        media_type="application/pdf",
        filename=_safe_file_name(source_pdf.file_name),
    )


@router.post(
    "/uploads/{upload_id}/mapping",
    response_model=CrosswalkResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a pending Crosswalk mapping after a human identifies the PDF source",
    responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}, 404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
)
def create_mapping_for_uploaded_pdf(
    upload_id: UUID,
    payload: CrosswalkMappingDraftRequest,
    user: dict = Depends(create_access),
    db: Session = Depends(get_db),
) -> CrosswalkResponse:
    source_pdf = db.query(CrosswalkSourcePdf).filter(CrosswalkSourcePdf.id == upload_id).first()
    if source_pdf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Uploaded Crosswalk PDF not found.")
    if db.query(Crosswalk.id).filter(Crosswalk.source_pdf_upload_id == upload_id).first() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This PDF is already attached to a mapping.")
    return create_crosswalk_mapping(
        CrosswalkCreateRequest(
            source_system=payload.source_system,
            source_account_id=payload.source_account_id,
            source_account_name=payload.source_account_name,
            account_id=payload.account_id,
            source_pdf_upload_id=upload_id,
        ),
        user,
        db,
    )


@router.post(
    "/pdf",
    response_model=CrosswalkPdfUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a validated PDF for a Crosswalk mapping",
    responses={
        400: {"model": ErrorResponse},
        401: {"model": ErrorResponse},
        403: {"model": ErrorResponse},
        413: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
    },
)
async def upload_crosswalk_pdf(
    file: UploadFile = File(
        ...,
        description="PDF source file; maximum size is set by MAX_UPLOAD_BYTES.",
    ),
    user: dict = Depends(upload_access),
    db: Session = Depends(get_db),
) -> CrosswalkPdfUploadResponse:
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="A .pdf file is required.")
    if file.content_type != "application/pdf":
        raise HTTPException(status_code=400, detail="Unsupported file content type.")

    content = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(content) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the configured {config.MAX_UPLOAD_BYTES} byte limit.",
        )

    file_name = _safe_file_name(file.filename)
    with tempfile.TemporaryDirectory(prefix="crosswalk-pdf-") as temp_name:
        temp_dir = Path(temp_name)
        staged_path = temp_dir / "source.pdf"
        staged_path.write_bytes(content)
        validation = SecurityImportService(
            report_dir=temp_dir,
            output_dir=temp_dir / "output",
        ).import_file(str(staged_path), stop_on_gate1_failure=True)

    if validation.get("decision") != "ACCEPT":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=validation.get("rejection_reason") or "PDF did not pass security validation.",
        )

    upload_id = uuid4()
    storage_dir = _crosswalk_storage_dir(create=True)
    storage_path = PurePosixPath("crosswalk") / f"{upload_id}.pdf"
    destination = storage_dir / f"{upload_id}.pdf"
    with destination.open("xb") as stored_file:
        stored_file.write(content)
    pdf = CrosswalkSourcePdf(
        id=upload_id,
        uploaded_by=user["db_user"].id,
        file_name=file_name,
        storage_path=str(storage_path),
    )
    try:
        db.add(pdf)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        destination.unlink(missing_ok=True)
        raise

    return CrosswalkPdfUploadResponse(
        upload_id=upload_id,
        file_name=file_name,
        review_status=CrosswalkReviewStatus.PENDING.value,
    )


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
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Source system and source account ID cannot be blank.",
        )

    account = (
        db.query(Account)
        .filter(Account.id == payload.account_id, Account.status == "ACTIVE")
        .first()
    )
    if account is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active account not found.")
    check_account_access(user, account.id)

    source_pdf = (
        db.query(CrosswalkSourcePdf)
        .filter(CrosswalkSourcePdf.id == payload.source_pdf_upload_id)
        .first()
    )
    if source_pdf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Uploaded Crosswalk PDF not found.")
    source_pdf_path = _resolve_pdf_path(source_pdf)
    if (
        db.query(Crosswalk.id)
        .filter(Crosswalk.source_pdf_upload_id == source_pdf.id)
        .first()
        is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This PDF is already attached to a mapping.",
        )

    try:
        pdf_text_pages = extract_crosswalk_pdf_pages(
            source_pdf_path,
            account_id=account.id,
            source_pdf_id=source_pdf.id,
            file_name=source_pdf.file_name,
        )
    except PdfTextExtractionError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    row = Crosswalk(
        source_system=source_system,
        source_account_id=source_account_id,
        source_account_name=payload.source_account_name,
        account_id=account.id,
        mapped_by=user["db_user"].id,
        source_pdf_upload_id=source_pdf.id,
        source_pdf_name=source_pdf.file_name,
        source_pdf_path=source_pdf.storage_path,
        review_status=CrosswalkReviewStatus.PENDING.value,
    )
    db.add(row)
    db.add_all(pdf_text_pages)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A mapping already exists for this source identity or PDF upload.",
        ) from exc
    db.refresh(row)
    return _response(row)


@router.get(
    "/{crosswalk_id}/pdf",
    summary="Download the source PDF for a Crosswalk mapping",
    dependencies=[Depends(require_role(UserRole.ADMIN, UserRole.REVIEWER))],
    responses={
        401: {"model": ErrorResponse},
        403: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
    },
)
def download_crosswalk_pdf(
    crosswalk_id: UUID,
    db: Session = Depends(get_db),
) -> FileResponse:
    row = db.query(Crosswalk).filter(Crosswalk.id == crosswalk_id).first()
    if row is None or row.source_pdf_upload_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Crosswalk PDF not found.",
        )
    source_pdf = (
        db.query(CrosswalkSourcePdf)
        .filter(CrosswalkSourcePdf.id == row.source_pdf_upload_id)
        .first()
    )
    if source_pdf is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Crosswalk PDF not found.",
        )

    return FileResponse(
        _resolve_pdf_path(source_pdf),
        media_type="application/pdf",
        filename=_safe_file_name(source_pdf.file_name),
    )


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
    row = (
        db.query(Crosswalk)
        .options(joinedload(Crosswalk.account), joinedload(Crosswalk.source_pdf))
        .filter(Crosswalk.id == crosswalk_id)
        .first()
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Crosswalk mapping not found.")
    if row.review_status != CrosswalkReviewStatus.PENDING.value:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only pending mappings can be reviewed.")
    if row.mapped_by is not None and row.mapped_by == user["db_user"].id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="A mapper cannot review their own mapping.")
    source_pdf = row.source_pdf
    if source_pdf is not None and source_pdf.uploaded_by == user["db_user"].id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="A PDF uploader cannot review their own upload.")

    updated = (
        db.query(Crosswalk)
        .filter(
            Crosswalk.id == crosswalk_id,
            Crosswalk.review_status == CrosswalkReviewStatus.PENDING.value,
        )
        .update(
            {
                Crosswalk.review_status: payload.review_status,
                Crosswalk.reviewed_by: user["db_user"].id,
                Crosswalk.reviewed_at: datetime.now(timezone.utc),
            },
            synchronize_session="fetch",
        )
    )
    if updated != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only pending mappings can be reviewed.",
        )
    db.commit()
    reviewed_row = (
        db.query(Crosswalk)
        .options(joinedload(Crosswalk.account), joinedload(Crosswalk.source_pdf))
        .filter(Crosswalk.id == crosswalk_id)
        .one()
    )
    return _response(reviewed_row)
