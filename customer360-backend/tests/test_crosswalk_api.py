import asyncio
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4
from unittest.mock import Mock, patch

import httpx

from app.database import SessionLocal
from app.main import app
from app.models import Crosswalk, CrosswalkSourcePdf, PdfText, User
from app.services.jwt_service import create_access_token
from app.services.pdf_text_service import PdfTextExtractionError
from app.services.db_seeder import (
    ACCOUNT_ABC_VIETNAM_ID,
    ADMIN_USER_ID,
    REVIEWER_USER_ID,
    SALES_USER_ID,
    seed_initial_data,
)

try:
    import pymupdf
except ImportError:  # pragma: no cover - mirrors the scanners' fitz fallback
    import fitz as pymupdf


with SessionLocal() as _test_db:
    seed_initial_data(_test_db)


def request(method: str, path: str, **kwargs: Any) -> httpx.Response:
    async def send() -> httpx.Response:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test",
        ) as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(send())


def build_text_pdf(text: str | list[str]) -> bytes:
    document = pymupdf.open()
    pages = [text] if isinstance(text, str) else text
    for page_text in pages:
        page = document.new_page()
        if page_text:
            page.insert_text((72, 72), page_text)
    payload = document.tobytes()
    document.close()
    return payload


def login_headers(email: str, password: str) -> dict[str, str]:
    response = request(
        "POST",
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def token_headers(user_id: UUID, email: str, role: str, full_name: str) -> dict[str, str]:
    token = create_access_token(
        data={
            "sub": str(user_id),
            "email": email,
            "role": role,
            "full_name": full_name,
        }
    )
    return {"Authorization": f"Bearer {token}"}


def upload_pdf(
    headers: dict[str, str],
    file_name: str = "account-source.pdf",
    text_pages: list[str] | None = None,
) -> httpx.Response:
    with patch("app.routers.crosswalk.SecurityImportService") as service_factory:
        service_factory.return_value.import_file.return_value = {"decision": "ACCEPT"}
        return request(
            "POST",
            "/api/v1/crosswalk/pdf",
            headers=headers,
            files={
                "file": (
                    file_name,
                    build_text_pdf(text_pages or ["Validated Crosswalk source text."]),
                    "application/pdf",
                )
            },
        )


def test_crosswalk_mapping_persists_text_pages_with_upload_lineage(
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.setattr("app.routers.crosswalk.config.UPLOAD_DIR", tmp_path / "uploads")
    sales_headers = token_headers(
        SALES_USER_ID,
        "sales@songnhat.com.vn",
        "SALES",
        "Nguyen Van A",
    )
    uploaded = upload_pdf(sales_headers)
    assert uploaded.status_code == 201
    assert uploaded.json()["review_status"] == "PENDING"
    upload_id = UUID(uploaded.json()["upload_id"])

    created = request(
        "POST",
        "/api/v1/crosswalk",
        headers=sales_headers,
        json={
            "source_system": f"page-text-test-{uuid4()}",
            "source_account_id": str(uuid4()),
            "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
            "source_pdf_upload_id": str(upload_id),
        },
    )
    assert created.status_code == 201
    mapping_id = UUID(created.json()["id"])

    try:
        with SessionLocal() as db:
            pages = (
                db.query(PdfText)
                .filter_by(crosswalk_source_pdf_id=upload_id)
                .all()
            )
            assert len(pages) == 1
            assert pages[0].account_id == ACCOUNT_ABC_VIETNAM_ID
            assert pages[0].page_number == 1
            assert pages[0].is_usable is True
            assert pages[0].extracted_text == "Validated Crosswalk source text."
    finally:
        with SessionLocal() as db:
            db.query(PdfText).filter_by(crosswalk_source_pdf_id=upload_id).delete()
            db.query(Crosswalk).filter_by(id=mapping_id).delete()
            db.query(CrosswalkSourcePdf).filter_by(id=upload_id).delete()
            db.commit()


def test_reviewer_is_seeded_idempotently_and_has_global_account_scope() -> None:
    with SessionLocal() as db:
        seed_initial_data(db)
        reviewers = db.query(User).filter_by(email="reviewer@songnhat.com.vn").all()
        assert len(reviewers) == 1
        assert reviewers[0].id == REVIEWER_USER_ID
        assert reviewers[0].role == "REVIEWER"

    reviewer_headers = login_headers("reviewer@songnhat.com.vn", "ReviewerPass123!")
    response = request(
        "GET",
        "/api/v1/accounts/search?q=Hai Ha",
        headers=reviewer_headers,
    )
    assert response.status_code == 200
    assert any(
        account["id"] == "20000000-0000-4000-8000-000000000003"
        for account in response.json()["results"]
    )


def test_crosswalk_creation_persists_provenance_and_reviewer(
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.setattr("app.routers.crosswalk.config.UPLOAD_DIR", tmp_path / "uploads")
    source_system = f"api-test-{uuid4()}"
    source_account_id = str(uuid4())
    sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")
    admin_headers = login_headers("admin@songnhat.com.vn", "AdminPass123!")
    request_data = {
        "source_system": source_system,
        "source_account_id": source_account_id,
        "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
    }
    missing_upload = request(
        "POST",
        "/api/v1/crosswalk",
        headers=sales_headers,
        json=request_data,
    )
    assert missing_upload.status_code == 422
    unknown_upload = request(
        "POST",
        "/api/v1/crosswalk",
        headers=sales_headers,
        json={**request_data, "source_pdf_upload_id": str(uuid4())},
    )
    assert unknown_upload.status_code == 404

    uploaded = upload_pdf(sales_headers)
    assert uploaded.status_code == 201
    upload_id = uploaded.json()["upload_id"]
    payload = {
        "source_system": source_system,
        "source_account_id": source_account_id,
        "source_account_name": "Imported account",
        "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
        "source_pdf_upload_id": upload_id,
    }
    created = request("POST", "/api/v1/crosswalk", headers=sales_headers, json=payload)

    assert created.status_code == 201
    mapping = created.json()
    try:
        assert mapping["mapped_by"] == str(SALES_USER_ID)
        assert mapping["source_pdf_upload_id"] == upload_id
        assert mapping["source_pdf_name"] == uploaded.json()["file_name"]
        assert Path(mapping["source_pdf_path"]) == Path("crosswalk") / f"{upload_id}.pdf"
        assert mapping["review_status"] == "PENDING"
        assert mapping["reviewed_by"] is None

        pending = request(
            "GET",
            "/api/v1/crosswalk",
            headers=admin_headers,
            params={"review_status": "PENDING"},
        )
        assert any(row["id"] == mapping["id"] for row in pending.json())

        duplicate = request("POST", "/api/v1/crosswalk", headers=sales_headers, json=payload)
        assert duplicate.status_code == 409

        reviewer_headers = login_headers("reviewer@songnhat.com.vn", "ReviewerPass123!")
        reviewed = request(
            "PATCH",
            f"/api/v1/crosswalk/{mapping['id']}/review",
            headers=reviewer_headers,
            json={"review_status": "APPROVED"},
        )
        assert reviewed.status_code == 200
        assert reviewed.json()["review_status"] == "APPROVED"
        assert reviewed.json()["reviewed_by"] == str(REVIEWER_USER_ID)
        assert reviewed.json()["reviewed_at"] is not None
        assert reviewed.json()["account_name"]
        assert reviewed.json()["pdf_uploaded_by"] == str(SALES_USER_ID)
        repeat_review = request(
            "PATCH",
            f"/api/v1/crosswalk/{mapping['id']}/review",
            headers=reviewer_headers,
            json={"review_status": "REJECTED"},
        )
        assert repeat_review.status_code == 409
        pending_transition = request(
            "PATCH",
            f"/api/v1/crosswalk/{mapping['id']}/review",
            headers=reviewer_headers,
            json={"review_status": "PENDING"},
        )
        assert pending_transition.status_code == 422

        approved = request(
            "GET",
            "/api/v1/crosswalk",
            headers=admin_headers,
            params={"review_status": "APPROVED"},
        )
        assert any(row["id"] == mapping["id"] for row in approved.json())

        downloaded = request(
            "GET",
            f"/api/v1/crosswalk/{mapping['id']}/pdf",
            headers=reviewer_headers,
        )
        assert downloaded.status_code == 200
        assert downloaded.headers["content-type"] == "application/pdf"
        assert downloaded.content.startswith(b"%PDF-")

        denied_download = request(
            "GET",
            f"/api/v1/crosswalk/{mapping['id']}/pdf",
            headers=sales_headers,
        )
        assert denied_download.status_code == 403

        with SessionLocal() as db:
            persisted = db.query(Crosswalk).filter_by(id=mapping["id"]).one()
            assert persisted.mapped_by == SALES_USER_ID
            assert persisted.reviewed_by == REVIEWER_USER_ID
            assert persisted.reviewed_at is not None
            assert persisted.source_pdf_upload_id == UUID(upload_id)
            assert persisted.source_pdf_name == uploaded.json()["file_name"]
            pages = (
                db.query(PdfText)
                .filter_by(crosswalk_source_pdf_id=UUID(upload_id))
                .all()
            )
            assert len(pages) == 1
            assert pages[0].account_id == ACCOUNT_ABC_VIETNAM_ID
            assert pages[0].page_number == 1
            assert pages[0].is_usable is True
            assert pages[0].extracted_text == "Validated Crosswalk source text."
    finally:
        with SessionLocal() as db:
            db.query(PdfText).filter_by(
                crosswalk_source_pdf_id=UUID(upload_id)
            ).delete()
            db.query(Crosswalk).filter_by(id=mapping["id"]).delete()
            db.query(CrosswalkSourcePdf).filter_by(id=upload_id).delete()
            db.commit()


def test_mapper_cannot_review_own_mapping(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr("app.routers.crosswalk.config.UPLOAD_DIR", tmp_path / "uploads")
    payload = {
        "source_system": f"self-review-test-{uuid4()}",
        "source_account_id": str(uuid4()),
        "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
    }
    admin_headers = login_headers("admin@songnhat.com.vn", "AdminPass123!")
    uploaded = upload_pdf(admin_headers)
    assert uploaded.status_code == 201
    payload["source_pdf_upload_id"] = uploaded.json()["upload_id"]
    created = request("POST", "/api/v1/crosswalk", headers=admin_headers, json=payload)
    assert created.status_code == 201
    assert created.json()["mapped_by"] == str(ADMIN_USER_ID)

    try:
        response = request(
            "PATCH",
            f"/api/v1/crosswalk/{created.json()['id']}/review",
            headers=admin_headers,
            json={"review_status": "REJECTED"},
        )
        assert response.status_code == 403
        assert response.json()["detail"] == "A mapper cannot review their own mapping."
    finally:
        with SessionLocal() as db:
            db.query(Crosswalk).filter_by(id=created.json()["id"]).delete()
            db.query(PdfText).filter_by(
                crosswalk_source_pdf_id=UUID(uploaded.json()["upload_id"])
            ).delete()
            db.query(CrosswalkSourcePdf).filter_by(
                id=uploaded.json()["upload_id"]
            ).delete()
            db.commit()


def test_pdf_uploader_cannot_review_mapping_created_by_another_user(
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.setattr("app.routers.crosswalk.config.UPLOAD_DIR", tmp_path / "uploads")
    admin_headers = login_headers("admin@songnhat.com.vn", "AdminPass123!")
    sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")
    reviewer_headers = login_headers("reviewer@songnhat.com.vn", "ReviewerPass123!")

    uploaded = upload_pdf(admin_headers)
    assert uploaded.status_code == 201
    upload_id = UUID(uploaded.json()["upload_id"])
    created = request(
        "POST",
        "/api/v1/crosswalk",
        headers=sales_headers,
        json={
            "source_system": f"uploader-self-review-{uuid4()}",
            "source_account_id": str(uuid4()),
            "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
            "source_pdf_upload_id": str(upload_id),
        },
    )
    assert created.status_code == 201
    mapping_id = UUID(created.json()["id"])

    try:
        uploader_review = request(
            "PATCH",
            f"/api/v1/crosswalk/{mapping_id}/review",
            headers=admin_headers,
            json={"review_status": "APPROVED"},
        )
        assert uploader_review.status_code == 403
        assert uploader_review.json()["detail"] == "A PDF uploader cannot review their own upload."

        independent_review = request(
            "PATCH",
            f"/api/v1/crosswalk/{mapping_id}/review",
            headers=reviewer_headers,
            json={"review_status": "REJECTED"},
        )
        assert independent_review.status_code == 200
        assert independent_review.json()["review_status"] == "REJECTED"
        assert independent_review.json()["reviewed_by"] == str(REVIEWER_USER_ID)
        assert independent_review.json()["reviewed_at"] is not None
        repeat_decision = request(
            "PATCH",
            f"/api/v1/crosswalk/{mapping_id}/review",
            headers=reviewer_headers,
            json={"review_status": "APPROVED"},
        )
        assert repeat_decision.status_code == 409
    finally:
        with SessionLocal() as db:
            db.query(PdfText).filter_by(crosswalk_source_pdf_id=upload_id).delete()
            db.query(Crosswalk).filter_by(id=mapping_id).delete()
            db.query(CrosswalkSourcePdf).filter_by(id=upload_id).delete()
            db.commit()


def test_crosswalk_pdf_pages_preserve_empty_page_as_unusable(
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.setattr("app.routers.crosswalk.config.UPLOAD_DIR", tmp_path / "uploads")
    sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")
    uploaded = upload_pdf(
        sales_headers,
        text_pages=["First page text.", "", "Third page text."],
    )
    assert uploaded.status_code == 201
    upload_id = UUID(uploaded.json()["upload_id"])

    created = request(
        "POST",
        "/api/v1/crosswalk",
        headers=sales_headers,
        json={
            "source_system": f"multi-page-{uuid4()}",
            "source_account_id": str(uuid4()),
            "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
            "source_pdf_upload_id": str(upload_id),
        },
    )
    assert created.status_code == 201
    mapping_id = UUID(created.json()["id"])

    try:
        with SessionLocal() as db:
            pages = (
                db.query(PdfText)
                .filter_by(crosswalk_source_pdf_id=upload_id)
                .order_by(PdfText.page_number)
                .all()
            )
            assert [page.page_number for page in pages] == [1, 2, 3]
            assert [page.is_usable for page in pages] == [True, False, True]
            assert pages[1].extracted_text is None
    finally:
        with SessionLocal() as db:
            db.query(PdfText).filter_by(crosswalk_source_pdf_id=upload_id).delete()
            db.query(Crosswalk).filter_by(id=mapping_id).delete()
            db.query(CrosswalkSourcePdf).filter_by(id=upload_id).delete()
            db.commit()


def test_mapping_creation_fails_without_partial_rows_when_text_extraction_fails(
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.setattr("app.routers.crosswalk.config.UPLOAD_DIR", tmp_path / "uploads")
    sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")
    uploaded = upload_pdf(sales_headers)
    assert uploaded.status_code == 201
    upload_id = UUID(uploaded.json()["upload_id"])

    monkeypatch.setattr(
        "app.routers.crosswalk.extract_crosswalk_pdf_pages",
        Mock(side_effect=PdfTextExtractionError("Could not extract test PDF.")),
    )
    response = request(
        "POST",
        "/api/v1/crosswalk",
        headers=sales_headers,
        json={
            "source_system": f"extraction-error-{uuid4()}",
            "source_account_id": str(uuid4()),
            "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
            "source_pdf_upload_id": str(upload_id),
        },
    )
    assert response.status_code == 422

    try:
        with SessionLocal() as db:
            assert db.query(Crosswalk).filter_by(source_pdf_upload_id=upload_id).count() == 0
            assert db.query(PdfText).filter_by(crosswalk_source_pdf_id=upload_id).count() == 0
    finally:
        with SessionLocal() as db:
            db.query(CrosswalkSourcePdf).filter_by(id=upload_id).delete()
            db.commit()


def test_crosswalk_upload_rejects_unsafe_pdf(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr("app.routers.crosswalk.config.UPLOAD_DIR", tmp_path / "uploads")
    sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")

    with patch("app.routers.crosswalk.SecurityImportService") as service_factory:
        service_factory.return_value.import_file.return_value = {
            "decision": "REJECT",
            "rejection_reason": "Prompt injection detected",
        }
        response = request(
            "POST",
            "/api/v1/crosswalk/pdf",
            headers=sales_headers,
            files={"file": ("unsafe.pdf", b"%PDF-unsafe", "application/pdf")},
        )

    assert response.status_code == 422
    assert response.json()["detail"] == "Prompt injection detected"
    assert not (tmp_path / "uploads" / "crosswalk").exists()


def test_crosswalk_upload_rejects_invalid_format_and_oversized_pdf(
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.setattr("app.routers.crosswalk.config.UPLOAD_DIR", tmp_path / "uploads")
    sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")

    invalid_format = request(
        "POST",
        "/api/v1/crosswalk/pdf",
        headers=sales_headers,
        files={"file": ("source.txt", b"not a pdf", "application/pdf")},
    )
    assert invalid_format.status_code == 400
    invalid_content_type = request(
        "POST",
        "/api/v1/crosswalk/pdf",
        headers=sales_headers,
        files={"file": ("source.pdf", b"not a pdf", "text/plain")},
    )
    assert invalid_content_type.status_code == 400

    monkeypatch.setattr("app.routers.crosswalk.config.MAX_UPLOAD_BYTES", 8)
    oversized = request(
        "POST",
        "/api/v1/crosswalk/pdf",
        headers=sales_headers,
        files={"file": ("source.pdf", b"0123456789", "application/pdf")},
    )
    assert oversized.status_code == 413
    assert not (tmp_path / "uploads" / "crosswalk").exists()


def test_crosswalk_pdf_upload_is_not_available_to_service_role() -> None:
    service_headers = login_headers("service@songnhat.com.vn", "ServicePass123!")
    response = request(
        "POST",
        "/api/v1/crosswalk/pdf",
        headers=service_headers,
        files={"file": ("source.pdf", b"%PDF-1.4", "application/pdf")},
    )

    assert response.status_code == 403


def test_crosswalk_file_download_rejects_path_outside_storage(
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.setattr("app.routers.crosswalk.config.UPLOAD_DIR", tmp_path / "uploads")
    sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")
    admin_headers = login_headers("admin@songnhat.com.vn", "AdminPass123!")
    uploaded = upload_pdf(sales_headers)
    upload_id = uploaded.json()["upload_id"]
    created = request(
        "POST",
        "/api/v1/crosswalk",
        headers=sales_headers,
        json={
            "source_system": f"path-test-{uuid4()}",
            "source_account_id": str(uuid4()),
            "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
            "source_pdf_upload_id": upload_id,
        },
    )
    assert created.status_code == 201
    mapping_id = created.json()["id"]

    try:
        with SessionLocal() as db:
            pdf = db.query(CrosswalkSourcePdf).filter_by(id=upload_id).one()
            pdf.storage_path = "../outside.pdf"
            db.commit()

        response = request(
            "GET",
            f"/api/v1/crosswalk/{mapping_id}/pdf",
            headers=admin_headers,
        )
        assert response.status_code == 404
    finally:
        with SessionLocal() as db:
            db.query(Crosswalk).filter_by(id=mapping_id).delete()
            db.query(PdfText).filter_by(
                crosswalk_source_pdf_id=UUID(upload_id)
            ).delete()
            db.query(CrosswalkSourcePdf).filter_by(id=upload_id).delete()
            db.commit()


def test_crosswalk_router_is_in_openapi() -> None:
    paths = app.openapi()["paths"]
    assert "/api/v1/crosswalk" in paths
    assert "/api/v1/crosswalk/pdf" in paths
    assert "/api/v1/crosswalk/{crosswalk_id}/review" in paths
    assert "/api/v1/crosswalk/{crosswalk_id}/pdf" in paths
