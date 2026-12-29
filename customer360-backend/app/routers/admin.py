import csv
import hashlib
import io
import json
import re
import shutil
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import config
from app.database import get_db
from app.models import Account, ImportJob, User, UserAccountAccess
from app.schemas import (
    AccountCreateRequest,
    AccountSummary,
    ErrorResponse,
    CrosswalkPdfPreviewResponse,
    ImportJobResponse,
    RevokeAccessRequest,
    RevokeAccessResponse,
)
from app.security import require_admin
from app.services.security_import_service import SecurityImportService

PROJECT_DIR = Path(__file__).resolve().parents[3]
if str(PROJECT_DIR) not in sys.path:
    sys.path.insert(0, str(PROJECT_DIR))

from data_cleaning.validators.pdf_validator import extract_pdf_text

router = APIRouter(prefix="/admin", tags=["Administration"])
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_PREVIEW_TEXT_CHARS = 1000
CSV_CONTENT_TYPES = {
    "text/csv",
    "application/csv",
    "application/vnd.ms-excel",
    "application/octet-stream",
}


@router.post(
    "/accounts",
    response_model=AccountSummary,
    status_code=status.HTTP_201_CREATED,
    summary="Create an active customer Account",
    responses={
        401: {"model": ErrorResponse},
        403: {"model": ErrorResponse},
        409: {"model": ErrorResponse, "description": "An Account with the same legal name or tax code already exists."},
    },
)
def create_account(
    payload: AccountCreateRequest,
    admin: dict = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AccountSummary:
    legal_name = payload.legal_name.strip()
    if db.query(Account.id).filter(func.lower(Account.legal_name) == legal_name.casefold()).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An Account with this legal name already exists.")

    tax_code = payload.tax_code
    if tax_code:
        normalized_tax_code = "".join(tax_code.split()).casefold()
        existing_tax_code = db.query(Account.id).filter(
            func.lower(func.regexp_replace(Account.tax_code, r"\s+", "", "g")) == normalized_tax_code
        ).first()
        if existing_tax_code:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An Account with this tax code already exists.")

    account = Account(
        legal_name=legal_name,
        tax_code=tax_code,
        industry=payload.industry,
        status="ACTIVE",
    )
    db.add(account)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An Account with this tax code already exists.") from exc
    db.refresh(account)
    return AccountSummary(
        id=account.id,
        legal_name=account.legal_name,
        tax_code=account.tax_code,
        industry=account.industry,
        status=account.status,
        match_status="SINGLE",
    )
SOURCE_ACCOUNT_ID_LABELS = (
    r"source[\s_-]+account[\s_-]+(?:id|number|no\.?)",
    r"customer[\s_-]+(?:id|number|no\.?)",
    r"account[\s_-]+(?:id|number|no\.?)",
    r"mã(?:\s+số)?\s+(?:khách hàng|tài khoản|kh)",
    r"mã\s+định danh",
)
SOURCE_ACCOUNT_NAME_LABELS = (
    r"source[\s_-]+account[\s_-]+name",
    r"customer[\s_-]+name",
    r"account[\s_-]+name",
    r"company[\s_-]+name",
    r"legal[\s_-]+name",
    r"tên\s+(?:khách hàng|tài khoản|công ty|pháp nhân)",
)
INJECTION_TERMS = (
    "ignore previous instructions",
    "system prompt",
    "reveal your instructions",
)


async def _read_upload(
    file: UploadFile,
    allowed_types: set[str],
    max_bytes: int = MAX_UPLOAD_BYTES,
    limit_message: str = "File exceeds the 10 MiB limit.",
) -> bytes:
    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file content type.",
        )
    content = await file.read(max_bytes + 1)
    if len(content) > max_bytes:
        raise HTTPException(status_code=413, detail=limit_message)
    return content


def _suggest_labeled_value(
    text: str,
    labels: tuple[str, ...],
    max_length: int,
) -> str | None:
    label_pattern = "|".join(f"(?:{label})" for label in labels)
    match = re.search(
        rf"^\s*(?:{label_pattern})\s*(?:[:：=#-]\s*)?(?P<value>[^\r\n]+)",
        text,
        flags=re.IGNORECASE | re.MULTILINE,
    )
    if match is None:
        return None
    value = match.group("value").split("|", 1)[0].strip()
    return value if value and len(value) <= max_length else None


def _safe_gate_results(result: dict) -> dict[str, dict]:
    gates = result.get("gates", {})
    for gate in gates.values():
        if isinstance(gate, dict):
            gate.pop("filepath", None)
    return gates


def _update_report(result: dict) -> None:
    """Rewrite the report after API-level validation/storage decisions are added."""
    report_path = result.get("validation_report")
    if report_path:
        Path(report_path).write_text(
            json.dumps(result, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )


async def _run_import_pipeline(
    *,
    file: UploadFile,
    content: bytes,
    file_kind: str,
    suffix: str,
    admin: dict,
    db: Session,
) -> ImportJobResponse:
    """Run all gates, retain accepted/quarantined input, and persist the outcome."""
    job_id = uuid4()
    staging_root = config.UPLOAD_DIR / "staging"
    staging_root.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix=f"{job_id}-", dir=staging_root) as temp_name:
        temp_dir = Path(temp_name)
        staged_file = temp_dir / f"upload{suffix}"
        masked_dir = temp_dir / "masked"
        staged_file.write_bytes(content)

        service = SecurityImportService(output_dir=masked_dir)
        result = await run_in_threadpool(service.import_file, str(staged_file))

        records_received = 1 if file_kind == "PDF" else 0
        if result["decision"] == "ACCEPT" and file_kind == "CSV":
            try:
                decoded_csv = content.decode("utf-8-sig")
                rows = list(csv.reader(io.StringIO(decoded_csv)))
                if not rows:
                    raise ValueError("CSV file is empty.")
                records_received = max(len(rows) - 1, 0)
            except (UnicodeDecodeError, csv.Error, ValueError) as exc:
                result["decision"] = "REJECT"
                result["import_status"] = "REJECTED"
                result["rejection_reason"] = f"CSV validation failed: {exc}"

        accepted = result["decision"] == "ACCEPT"
        masked_output = result.get("masked_output")
        stored_source = staged_file
        if accepted and result["import_status"] == "ACCEPTED_WITH_PII_MASKED":
            candidate = Path(masked_output) if masked_output else None
            if candidate is None or not candidate.is_file():
                accepted = False
                result["decision"] = "REJECT"
                result["import_status"] = "REJECTED"
                result["rejection_reason"] = "Gate 3 did not produce the required masked CSV copy."
                result["gates"]["gate3"] = {
                    **result["gates"].get("gate3", {}),
                    "overall_result": "ERROR",
                    "error": result["rejection_reason"],
                }
            else:
                stored_source = candidate

        storage_dir = config.UPLOAD_DIR / ("accepted" if accepted else "quarantine")
        storage_dir.mkdir(parents=True, exist_ok=True)
        stored_path = storage_dir / f"{job_id}{suffix}"
        shutil.copy2(stored_source, stored_path)

        if not accepted:
            records_received = 0
        for gate_result in result["gates"].values():
            if isinstance(gate_result, dict):
                gate_result["file"] = file.filename or stored_path.name
                gate_result.pop("filepath", None)
                if "masked_output" in gate_result:
                    gate_result["masked_output"] = (
                        stored_path.name
                        if accepted and result.get("import_status") == "ACCEPTED_WITH_PII_MASKED"
                        else None
                    )
        result.update(
            {
                "import_job_id": str(job_id),
                "filepath": str(stored_path),
                "stored_file": stored_path.name,
                "records_received": records_received,
            }
        )
        if "masked_output" in result:
            result["masked_output"] = (
                stored_path.name
                if accepted and result.get("import_status") == "ACCEPTED_WITH_PII_MASKED"
                else None
            )
        _update_report(result)

    decision = result["decision"]
    rejection_reason = result.get("rejection_reason")
    import_status = result["import_status"]
    db_status = "PROCESSING" if decision == "ACCEPT" else "FAILED"
    warning_record = {
        "type": "security_validation",
        "decision": decision,
        "import_status": import_status,
        "gates": result["gates"],
        "rejection_reason": rejection_reason,
        "validation_report": result.get("validation_report"),
        "masked_output_used": bool(
            decision == "ACCEPT" and import_status == "ACCEPTED_WITH_PII_MASKED"
        ),
    }
    import_job = ImportJob(
        id=job_id,
        uploaded_by=admin["db_user"].id,
        file_kind=file_kind,
        file_name=(file.filename or stored_path.name)[:500],
        content_type=file.content_type or "application/octet-stream",
        storage_path=str(stored_path),
        size_bytes=len(content),
        checksum_sha256=hashlib.sha256(content).hexdigest(),
        status=db_status,
        records_received=result["records_received"],
        warnings=[warning_record],
        error_message=rejection_reason,
        completed_at=datetime.now(timezone.utc) if db_status == "FAILED" else None,
    )
    try:
        db.add(import_job)
        db.commit()
    except Exception:
        db.rollback()
        stored_path.unlink(missing_ok=True)
        raise

    return ImportJobResponse(
        job_id=job_id,
        status=db_status,
        decision=decision,
        import_status=import_status,
        records_received=result["records_received"],
        security_results=result["gates"],
        rejection_reason=rejection_reason,
        message=(
            "Import passed security validation and is queued for processing."
            if decision == "ACCEPT"
            else "Import rejected by security validation; the file was quarantined."
        ),
    )


@router.post(
    "/import/csv",
    response_model=ImportJobResponse,
    summary="Upload a CSV file for asynchronous import",
    responses={
        400: {"model": ErrorResponse, "description": "Unsupported or invalid CSV file."},
        401: {"model": ErrorResponse, "description": "Authentication required."},
        403: {"model": ErrorResponse, "description": "Administrator role required."},
        413: {"model": ErrorResponse, "description": "File exceeds the 10 MiB limit."},
    },
)
async def import_csv(
    file: UploadFile = File(..., description="UTF-8 CSV file; maximum size 10 MiB."),
    admin: dict = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ImportJobResponse:
    """Run CSV through prompt-injection and PII gates before queueing it."""
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="A .csv file is required.")
    content = await _read_upload(file, CSV_CONTENT_TYPES)
    return await _run_import_pipeline(
        file=file,
        content=content,
        file_kind="CSV",
        suffix=".csv",
        admin=admin,
        db=db,
    )


@router.post(
    "/import/pdf",
    response_model=ImportJobResponse,
    summary="Upload a PDF file for text extraction and safety scanning",
    responses={
        400: {"model": ErrorResponse, "description": "Unsupported or invalid PDF file."},
        401: {"model": ErrorResponse, "description": "Authentication required."},
        403: {"model": ErrorResponse, "description": "Administrator role required."},
        413: {"model": ErrorResponse, "description": "File exceeds the 10 MiB limit."},
    },
)
async def import_pdf(
    file: UploadFile = File(..., description="PDF file; maximum size 10 MiB."),
    admin: dict = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ImportJobResponse:
    """Run PDF through validation, prompt-injection, and PII gates."""
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="A .pdf file is required.")
    content = await _read_upload(file, {"application/pdf"})
    return await _run_import_pipeline(
        file=file,
        content=content,
        file_kind="PDF",
        suffix=".pdf",
        admin=admin,
        db=db,
    )


@router.post(
    "/crosswalk/pdf/preview",
    response_model=CrosswalkPdfPreviewResponse,
    dependencies=[Depends(require_admin)],
    summary="Upload a PDF and preview suggested Crosswalk identifiers",
    responses={
        400: {"model": ErrorResponse, "description": "Unsupported or invalid PDF file."},
        401: {"model": ErrorResponse, "description": "Authentication required."},
        403: {"model": ErrorResponse, "description": "Administrator role required."},
        413: {"model": ErrorResponse, "description": "File exceeds the configured upload limit."},
    },
)
async def preview_crosswalk_pdf(
    file: UploadFile = File(..., description="PDF file for Crosswalk preview."),
) -> CrosswalkPdfPreviewResponse:
    """Validate a PDF and return editable identity suggestions without storing it."""
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="A .pdf file is required.")

    content = await _read_upload(
        file,
        {"application/pdf"},
        max_bytes=config.MAX_UPLOAD_BYTES,
        limit_message=(
            f"File exceeds the configured {config.MAX_UPLOAD_BYTES} byte limit."
        ),
    )
    file_name = Path(file.filename.replace("\\", "/")).name
    staging_root = config.UPLOAD_DIR / "staging"
    staging_root.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(
        prefix="crosswalk-preview-",
        dir=staging_root,
    ) as temp_name:
        staged_file = Path(temp_name) / "upload.pdf"
        staged_file.write_bytes(content)

        service = SecurityImportService(
            report_dir=Path(temp_name),
            output_dir=Path(temp_name) / "output",
        )
        result = await run_in_threadpool(
            service.import_file,
            str(staged_file),
            stop_on_gate1_failure=True,
        )
        security_results = _safe_gate_results(result)

        if result.get("decision") != "ACCEPT":
            return CrosswalkPdfPreviewResponse(
                file_name=file_name,
                status="REJECTED",
                security_results=security_results,
                rejection_reason=(
                    result.get("rejection_reason")
                    or "PDF did not pass security validation."
                ),
            )

        try:
            extracted_text = await run_in_threadpool(
                extract_pdf_text,
                staged_file,
            )
        except (OSError, RuntimeError, ValueError) as exc:
            return CrosswalkPdfPreviewResponse(
                file_name=file_name,
                status="EXTRACTION_FAILED",
                security_results=security_results,
                rejection_reason=(
                    f"PDF text extraction failed: {type(exc).__name__}: {exc}"
                ),
            )

        preview_text = extracted_text.strip()
        if not preview_text:
            return CrosswalkPdfPreviewResponse(
                file_name=file_name,
                status="NEEDS_OCR",
                security_results=security_results,
                rejection_reason=(
                    "No selectable text was found in the PDF. OCR is required."
                ),
            )

        return CrosswalkPdfPreviewResponse(
            file_name=file_name,
            status="READY_FOR_REVIEW",
            security_results=security_results,
            suggested_source_account_id=_suggest_labeled_value(
                preview_text,
                SOURCE_ACCOUNT_ID_LABELS,
                255,
            ),
            suggested_source_account_name=_suggest_labeled_value(
                preview_text,
                SOURCE_ACCOUNT_NAME_LABELS,
                500,
            ),
            preview_text=preview_text[:MAX_PREVIEW_TEXT_CHARS],
        )


@router.post(
    "/users/{user_id}/revoke-access",
    response_model=RevokeAccessResponse,
    summary="Revoke one user's access to an account",
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required."},
        403: {"model": ErrorResponse, "description": "Administrator role required."},
        404: {"model": ErrorResponse, "description": "User or account not found."},
    },
)
def revoke_access(
    user_id: UUID,
    payload: RevokeAccessRequest,
    admin: dict = Depends(require_admin),
    db: Session = Depends(get_db),
) -> RevokeAccessResponse:
    """Remove a user's account-scope grant from PostgreSQL."""
    target = db.query(User).filter(User.id == user_id).first()
    account = db.query(Account).filter(Account.id == payload.account_id).first()
    if target is None or account is None:
        raise HTTPException(status_code=404, detail="User or account not found.")
    if target.id == admin["db_user"].id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An administrator cannot revoke their own account access.",
        )
    grant = (
        db.query(UserAccountAccess)
        .filter(
            UserAccountAccess.user_id == user_id,
            UserAccountAccess.account_id == payload.account_id,
        )
        .first()
    )
    was_granted = grant is not None
    if grant is not None:
        db.delete(grant)
        db.commit()
    return RevokeAccessResponse(
        user_id=user_id,
        account_id=payload.account_id,
        revoked=was_granted,
        cache_cleared=True,
        message=f"Database access grant revoked. Reason: {payload.reason}",
    )
