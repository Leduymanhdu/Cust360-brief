"""Integration checks for security-gated uploads and persisted import outcomes."""

import asyncio
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import UUID

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import ImportJob
from app.routers.admin import preview_crosswalk_pdf, router as admin_router
from app.schemas import UserRole
from app.security import get_current_user
from app.services.db_seeder import seed_initial_data

PROJECT_DIR = Path(__file__).resolve().parents[2]
SECURITY_DIR = PROJECT_DIR / "security_scripts"


class _UploadFile:
    def __init__(
        self,
        filename: str,
        content: bytes,
        content_type: str = "application/pdf",
    ) -> None:
        self.filename = filename
        self.content_type = content_type
        self.content = content

    async def read(self, size: int = -1) -> bytes:
        return self.content if size < 0 else self.content[:size]


def _admin_headers(client: TestClient) -> dict[str, str]:
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@songnhat.com.vn", "password": "AdminPass123!"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _delete_job_and_artifacts(job_id: str) -> None:
    with SessionLocal() as db:
        job = db.get(ImportJob, UUID(job_id))
        if job is None:
            return
        Path(job.storage_path).unlink(missing_ok=True)
        for warning in job.warnings or []:
            report = warning.get("validation_report")
            if report:
                Path(report).unlink(missing_ok=True)
        db.delete(job)
        db.commit()


def _security_result(
    decision: str,
    rejection_reason: str | None = None,
) -> dict:
    return {
        "decision": decision,
        "rejection_reason": rejection_reason,
        "gates": {
            "gate1": {"overall_result": "PASS", "filepath": "temporary.pdf"},
            "gate2": {"overall_result": "PASS", "filepath": "temporary.pdf"},
            "gate3": {"overall_result": "PASS", "filepath": "temporary.pdf"},
        },
    }


def test_crosswalk_pdf_preview_returns_suggestions_without_persisting_pdf(
    tmp_path: Path,
    monkeypatch,
) -> None:
    upload_dir = tmp_path / "uploads"
    monkeypatch.setattr("app.routers.admin.config.UPLOAD_DIR", upload_dir)
    extracted_text = (
        "Customer ID: QT-2027-0043\n"
        "Customer Name: Lumen Event Technologies\n"
        "Quotation details follow."
    )
    with (
        patch("app.routers.admin.SecurityImportService") as service_factory,
        patch(
            "app.routers.admin.extract_pdf_text",
            return_value=extracted_text,
        ),
    ):
        service_factory.return_value.import_file.return_value = _security_result(
            "ACCEPT"
        )
        response = asyncio.run(
            preview_crosswalk_pdf(
                file=_UploadFile("quote.pdf", b"%PDF-preview"),
            )
        )

    body = response.model_dump()
    assert body["status"] == "READY_FOR_REVIEW"
    assert body["file_name"] == "quote.pdf"
    assert body["suggested_source_account_id"] == "QT-2027-0043"
    assert body["suggested_source_account_name"] == "Lumen Event Technologies"
    assert body["preview_text"] == extracted_text
    assert "filepath" not in body["security_results"]["gate1"]
    assert list((upload_dir / "staging").iterdir()) == []


def test_rejected_crosswalk_pdf_preview_does_not_extract_or_persist(
    tmp_path: Path,
    monkeypatch,
) -> None:
    upload_dir = tmp_path / "uploads"
    monkeypatch.setattr("app.routers.admin.config.UPLOAD_DIR", upload_dir)
    with (
        patch("app.routers.admin.SecurityImportService") as service_factory,
        patch("app.routers.admin.extract_pdf_text") as extract_text,
    ):
        service_factory.return_value.import_file.return_value = _security_result(
            "REJECT",
            "Prompt injection detected",
        )
        response = asyncio.run(
            preview_crosswalk_pdf(
                file=_UploadFile("unsafe.pdf", b"%PDF-unsafe"),
            )
        )

    body = response.model_dump()
    assert body["status"] == "REJECTED"
    assert body["rejection_reason"] == "Prompt injection detected"
    assert body["preview_text"] is None
    extract_text.assert_not_called()
    assert list((upload_dir / "staging").iterdir()) == []


def test_crosswalk_pdf_preview_requests_ocr_for_scanned_pdf(
    tmp_path: Path,
    monkeypatch,
) -> None:
    upload_dir = tmp_path / "uploads"
    monkeypatch.setattr("app.routers.admin.config.UPLOAD_DIR", upload_dir)
    with (
        patch("app.routers.admin.SecurityImportService") as service_factory,
        patch("app.routers.admin.extract_pdf_text", return_value=" \n "),
    ):
        service_factory.return_value.import_file.return_value = _security_result(
            "ACCEPT"
        )
        response = asyncio.run(
            preview_crosswalk_pdf(
                file=_UploadFile("scan.pdf", b"%PDF-scan"),
            )
        )

    body = response.model_dump()
    assert body["status"] == "NEEDS_OCR"
    assert "OCR" in body["rejection_reason"]
    assert body["preview_text"] is None
    assert list((upload_dir / "staging").iterdir()) == []


def test_crosswalk_pdf_preview_cleans_up_after_extraction_error(
    tmp_path: Path,
    monkeypatch,
) -> None:
    upload_dir = tmp_path / "uploads"
    monkeypatch.setattr("app.routers.admin.config.UPLOAD_DIR", upload_dir)
    with (
        patch("app.routers.admin.SecurityImportService") as service_factory,
        patch(
            "app.routers.admin.extract_pdf_text",
            side_effect=RuntimeError("text extraction failed"),
        ),
    ):
        service_factory.return_value.import_file.return_value = _security_result(
            "ACCEPT"
        )
        response = asyncio.run(
            preview_crosswalk_pdf(
                file=_UploadFile("broken.pdf", b"%PDF-broken"),
            )
        )

    body = response.model_dump()
    assert body["status"] == "EXTRACTION_FAILED"
    assert "text extraction failed" in body["rejection_reason"]
    assert body["preview_text"] is None
    assert list((upload_dir / "staging").iterdir()) == []


def test_crosswalk_pdf_preview_uses_configured_upload_limit(
    monkeypatch,
) -> None:
    monkeypatch.setattr("app.routers.admin.config.MAX_UPLOAD_BYTES", 3)
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(
            preview_crosswalk_pdf(
                file=_UploadFile("large.pdf", b"%PDF"),
            )
        )

    assert exc_info.value.status_code == 413
    assert "3 byte limit" in exc_info.value.detail


def test_crosswalk_pdf_preview_rejects_non_admin_without_database() -> None:
    test_app = FastAPI()
    test_app.include_router(admin_router, prefix="/api/v1")
    test_app.dependency_overrides[get_current_user] = lambda: {
        "user": SimpleNamespace(role=UserRole.SALES)
    }

    with TestClient(test_app) as client:
        response = client.post(
            "/api/v1/admin/crosswalk/pdf/preview",
            files={"file": ("quote.pdf", b"%PDF-test", "application/pdf")},
        )

    assert response.status_code == 403
    assert "Administrator role required" in response.json()["detail"]


def test_rejected_pdf_persists_each_gate_and_rejection_reason() -> None:
    with SessionLocal() as db:
        seed_initial_data(db)

    pdf_path = SECURITY_DIR / "test_data" / "dirty" / "dirty_oversized_25pages.pdf"
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/admin/import/pdf",
            headers=_admin_headers(client),
            files={"file": (pdf_path.name, pdf_path.read_bytes(), "application/pdf")},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["decision"] == "REJECT"
    assert body["status"] == "FAILED"
    assert body["rejection_reason"]
    assert set(body["security_results"]) == {"gate1", "gate2", "gate3"}
    assert body["security_results"]["gate1"]["overall_result"] == "FAIL"

    with SessionLocal() as db:
        job = db.get(ImportJob, UUID(body["job_id"]))
        assert job is not None
        assert job.status == "FAILED"
        assert job.error_message == body["rejection_reason"]
        saved = job.warnings[0]
        assert saved["decision"] == "REJECT"
        assert set(saved["gates"]) == {"gate1", "gate2", "gate3"}

    _delete_job_and_artifacts(body["job_id"])


def test_csv_with_pii_is_masked_before_being_accepted() -> None:
    with SessionLocal() as db:
        seed_initial_data(db)

    csv_path = SECURITY_DIR / "test_data" / "csv_samples" / "contacts_with_pii.csv"
    original = csv_path.read_bytes()
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/admin/import/csv",
            headers=_admin_headers(client),
            files={"file": (csv_path.name, original, "text/csv")},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["decision"] == "ACCEPT"
    assert body["status"] == "PROCESSING"
    assert body["import_status"] == "ACCEPTED_WITH_PII_MASKED"
    assert body["security_results"]["gate3"]["overall_result"] == "PII_FOUND"

    with SessionLocal() as db:
        job = db.get(ImportJob, UUID(body["job_id"]))
        assert job is not None
        assert job.status == "PROCESSING"
        assert job.warnings[0]["masked_output_used"] is True
        stored_path = Path(job.storage_path)
        assert stored_path.is_file()
        assert stored_path.read_bytes() != original

    _delete_job_and_artifacts(body["job_id"])


def test_gate_error_is_persisted_as_a_failed_import() -> None:
    with SessionLocal() as db:
        seed_initial_data(db)

    csv_path = SECURITY_DIR / "test_data" / "csv_samples" / "contacts_with_pii.csv"
    with patch(
        "app.services.security_import_service.scan_and_mask_csv",
        side_effect=RuntimeError("gate unavailable"),
    ):
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/admin/import/csv",
                headers=_admin_headers(client),
                files={"file": (csv_path.name, csv_path.read_bytes(), "text/csv")},
            )

    assert response.status_code == 200
    body = response.json()
    assert body["decision"] == "REJECT"
    assert body["status"] == "FAILED"
    assert body["security_results"]["gate3"]["overall_result"] == "ERROR"
    assert "gate unavailable" in body["rejection_reason"]

    with SessionLocal() as db:
        job = db.get(ImportJob, UUID(body["job_id"]))
        assert job is not None
        assert job.status == "FAILED"
        assert "gate unavailable" in job.error_message

    _delete_job_and_artifacts(body["job_id"])
