"""Integration checks for security-gated uploads and persisted import outcomes."""

from pathlib import Path
from uuid import UUID
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import ImportJob
from app.services.db_seeder import seed_initial_data

PROJECT_DIR = Path(__file__).resolve().parents[2]
SECURITY_DIR = PROJECT_DIR / "security_scripts"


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
