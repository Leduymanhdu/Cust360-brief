import asyncio
from typing import Any
from datetime import date, datetime, timezone
from uuid import uuid4
import jwt
import httpx
import pytest

from app.main import app
from app.models import CommercialRecord, PdfText
from app.mock_data import (
    ACCOUNT_ABC_COMPANY_ID,
    ACCOUNT_ABC_VIETNAM_ID,
    ACCOUNT_RESTRICTED_ID,
    SALES_USER_ID,
    ADMIN_USER_ID,
    SITE_HANOI_ID,
)
from app.services.jwt_service import create_access_token
from app.database import SessionLocal
from app.services.db_seeder import seed_initial_data

# ASGITransport does not trigger app lifespan; ensure the migrated test database
# has development users/account grants before exercising protected endpoints.
with SessionLocal() as _test_db:
    seed_initial_data(_test_db)


def get_token_headers(user_id: str, email: str, role: str, full_name: str) -> dict[str, str]:
    token = create_access_token(
        data={
            "sub": user_id,
            "email": email,
            "role": role,
            "full_name": full_name,
        }
    )
    return {"Authorization": f"Bearer {token}"}


SALES_HEADERS = get_token_headers(
    str(SALES_USER_ID),
    "sales@songnhat.com.vn",
    "SALES",
    "Nguyen Van A",
)
ADMIN_HEADERS = get_token_headers(
    str(ADMIN_USER_ID),
    "admin@songnhat.com.vn",
    "ADMIN",
    "SongNhat Admin",
)


def request(method: str, path: str, **kwargs: Any) -> httpx.Response:
    async def send() -> httpx.Response:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test",
        ) as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(send())


def test_openapi_documents_api_contract_and_bearer_security() -> None:
    docs = request("GET", "/docs")
    assert docs.status_code == 200
    assert "swagger-ui" in docs.text.lower()

    response = request("GET", "/openapi.json")
    assert response.status_code == 200
    document = response.json()
    assert "/api/v1/auth/login" in document["paths"]
    assert "/api/v1/admin/import/csv" in document["paths"]
    assert "/api/v1/admin/import/pdf" in document["paths"]
    assert "/api/v1/admin/users/{user_id}/revoke-access" in document["paths"]
    assert "/api/v1/briefings/{briefing_id}/export" in document["paths"]
    evidence_operation = document["paths"]["/api/v1/accounts/{account_id}/evidence"]["get"]
    assert evidence_operation["security"] == [{"BearerAuth": []}]
    assert {"200", "401", "403", "404", "422"} <= set(evidence_operation["responses"])
    evidence_parameters = {
        parameter["name"]: parameter
        for parameter in evidence_operation["parameters"]
    }
    assert evidence_parameters["limit"]["schema"]["default"] == 50
    assert evidence_parameters["limit"]["schema"]["maximum"] == 100
    assert evidence_parameters["offset"]["schema"]["default"] == 0
    evidence_models = document["components"]["schemas"]
    assert evidence_models["EvidenceListResponse"]["properties"]["items"]["items"]["anyOf"]
    assert "source_id" in evidence_models["PdfEvidence"]["required"]
    assert evidence_models["EvidencePagination"]["required"] == [
        "limit",
        "offset",
        "total",
        "has_more",
    ]
    assert "BearerAuth" in document["components"]["securitySchemes"]
    assert document["paths"]["/api/v1/accounts/search"]["get"]["security"] == [
        {"BearerAuth": []}
    ]
    briefing_schema = document["components"]["schemas"]["BriefingSections"]
    assert set(briefing_schema["required"]) == {
        "account_and_site",
        "contacts_and_roles",
        "recent_interactions",
        "commercial_facts",
        "service_issues",
        "suggested_questions_and_gaps",
    }


def test_login_and_ambiguous_account_search() -> None:
    login = request(
        "POST",
        "/api/v1/auth/login",
        json={
            "email": "sales@songnhat.com.vn",
            "password": "SecurePass123!",
        },
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    assert token is not None
    assert len(token) > 20

    # Search using the returned real JWT token
    headers = {"Authorization": f"Bearer {token}"}
    search = request(
        "GET",
        "/api/v1/accounts/search",
        params={"q": "ABC"},
        headers=headers,
    )
    assert search.status_code == 200
    body = search.json()
    assert len(body["results"]) == 2
    assert body["requires_manual_selection"] is True


def test_briefing_citations_and_pdf_export() -> None:
    accepted = request(
        "POST",
        "/api/v1/briefings/generate",
        headers=SALES_HEADERS,
        json={"account_id": str(ACCOUNT_ABC_VIETNAM_ID), "site_id": str(SITE_HANOI_ID)},
    )
    briefing_id = accepted.json()["briefing_id"]
    briefing = request("GET", f"/api/v1/briefings/{briefing_id}", headers=SALES_HEADERS)
    assert briefing.status_code == 200
    assert briefing.json()["status"] == "COMPLETED"
    assert len(briefing.json()["sections"]) == 6

    citations = request(
        "GET",
        f"/api/v1/briefings/{briefing_id}/citations",
        headers=SALES_HEADERS,
    )
    assert citations.status_code == 200
    assert citations.json()["citations"] == []

    export = request(
        "GET",
        f"/api/v1/briefings/{briefing_id}/export",
        headers=SALES_HEADERS,
    )
    assert export.status_code == 200
    assert export.headers["content-type"] == "application/pdf"
    assert export.content.startswith(b"%PDF-1.4")


def test_generate_briefing_returns_accepted_and_can_be_retrieved() -> None:
    accepted = request(
        "POST",
        "/api/v1/briefings/generate",
        headers=SALES_HEADERS,
        json={
            "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
            "site_id": str(SITE_HANOI_ID),
        },
    )
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "COMPLETED"

    briefing = request(
        "GET",
        f"/api/v1/briefings/{accepted.json()['briefing_id']}",
        headers=SALES_HEADERS,
    )
    assert briefing.status_code == 200
    assert briefing.json()["status"] == "COMPLETED"


def test_account_scope_blocks_cross_account_access() -> None:
    response = request(
        "POST",
        "/api/v1/briefings/generate",
        headers=SALES_HEADERS,
        json={"account_id": str(ACCOUNT_RESTRICTED_ID)},
    )
    assert response.status_code == 403


def test_admin_import_requires_admin_and_accepts_csv() -> None:
    denied = request(
        "POST",
        "/api/v1/admin/import/csv",
        headers=SALES_HEADERS,
        files={"file": ("accounts.csv", b"name,tax_code\nExample,123", "text/csv")},
    )
    assert denied.status_code == 403

    accepted = request(
        "POST",
        "/api/v1/admin/import/csv",
        headers=ADMIN_HEADERS,
        files={"file": ("accounts.csv", b"name,tax_code\nExample,123", "text/csv")},
    )
    assert accepted.status_code == 200
    assert accepted.json()["records_received"] == 1


def test_missing_bearer_token_is_rejected() -> None:
    response = request("GET", "/api/v1/accounts/search", params={"q": "ABC"})
    assert response.status_code == 401


def test_login_locks_after_five_failed_attempts() -> None:
    payload = {"email": "lockout-check@example.com", "password": "wrong"}
    responses = [
        request("POST", "/api/v1/auth/login", json=payload)
        for _ in range(5)
    ]
    assert [response.status_code for response in responses] == [
        401,
        401,
        401,
        401,
        423,
    ]
    locked = request("POST", "/api/v1/auth/login", json=payload)
    assert locked.status_code == 423


def test_seeded_user_id_is_stable() -> None:
    login = request(
        "POST",
        "/api/v1/auth/login",
        json={"email": "sales@songnhat.com.vn", "password": "SecurePass123!"},
    )
    assert login.json()["user"]["id"] == str(SALES_USER_ID)


def test_account_evidence_returns_real_commercial_and_pdf_records() -> None:
    commercial_id = uuid4()
    pdf_id = uuid4()
    source_record_id = f"EVIDENCE-TEST-{commercial_id}"

    with SessionLocal() as db:
        db.add(
            CommercialRecord(
                id=commercial_id,
                account_id=ACCOUNT_ABC_VIETNAM_ID,
                source_system="TEST-ERP",
                source_record_id=source_record_id,
                record_type="ORDER",
                status="CONFIRMED",
                currency="VND",
                total_amount="125000000",
                record_date=date(2026, 12, 1),
                created_at=datetime(2026, 12, 8, 8, 30, tzinfo=timezone.utc),
            )
        )
        db.add(
            PdfText(
                id=pdf_id,
                account_id=ACCOUNT_ABC_VIETNAM_ID,
                file_name="evidence-test.pdf",
                file_hash="a" * 128,
                page_number=3,
                extracted_text="Screened test evidence.",
                injection_flag=False,
                is_usable=True,
                extracted_at=datetime(2026, 12, 8, 9, 0, tzinfo=timezone.utc),
            )
        )
        db.commit()

    try:
        response = request(
            "GET",
            f"/api/v1/accounts/{ACCOUNT_ABC_VIETNAM_ID}/evidence",
            headers=SALES_HEADERS,
            params={"limit": 50, "offset": 0},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["account_id"] == str(ACCOUNT_ABC_VIETNAM_ID)
        assert body["pagination"]["total"] >= 2

        commercial = next(
            item for item in body["items"]
            if item["evidence_id"] == str(commercial_id)
        )
        assert commercial["evidence_type"] == "COMMERCIAL"
        assert commercial["source_record_id"] == source_record_id
        assert commercial["lineage"]["source_record_id"] == source_record_id
        assert commercial["amount"] == "125000000.00"

        pdf = next(
            item for item in body["items"]
            if item["evidence_id"] == str(pdf_id)
        )
        assert pdf["evidence_type"] == "PDF"
        assert pdf["source_id"] == "a" * 128
        assert pdf["page_number"] == 3
        assert pdf["lineage"]["file_hash"] == "a" * 128

        first_page = request(
            "GET",
            f"/api/v1/accounts/{ACCOUNT_ABC_VIETNAM_ID}/evidence",
            headers=SALES_HEADERS,
            params={"limit": 1, "offset": 0},
        )
        assert first_page.status_code == 200
        assert len(first_page.json()["items"]) == 1
        assert first_page.json()["pagination"]["limit"] == 1
        assert first_page.json()["pagination"]["offset"] == 0
        assert first_page.json()["pagination"]["total"] == body["pagination"]["total"]
        assert first_page.json()["pagination"]["has_more"] is True

        filtered = request(
            "GET",
            f"/api/v1/accounts/{ACCOUNT_ABC_VIETNAM_ID}/evidence",
            headers=SALES_HEADERS,
            params={
                "evidence_type": "COMMERCIAL",
                "record_type": "ORDER",
                "currency": "VND",
                "source_system": "TEST-ERP",
            },
        )
        assert filtered.status_code == 200
        assert all(item["evidence_type"] == "COMMERCIAL" for item in filtered.json()["items"])
        assert any(item["evidence_id"] == str(commercial_id) for item in filtered.json()["items"])
    finally:
        with SessionLocal() as db:
            commercial = db.get(CommercialRecord, commercial_id)
            pdf = db.get(PdfText, pdf_id)
            if commercial is not None:
                db.delete(commercial)
            if pdf is not None:
                db.delete(pdf)
            db.commit()


def test_account_evidence_empty_for_account_without_evidence() -> None:
    response = request(
        "GET",
        f"/api/v1/accounts/{ACCOUNT_ABC_COMPANY_ID}/evidence",
        headers=SALES_HEADERS,
    )
    assert response.status_code == 200
    body = response.json()
    assert body["account_id"] == str(ACCOUNT_ABC_COMPANY_ID)
    assert body["items"] == []
    assert body["pagination"]["total"] == 0
    assert body["pagination"]["has_more"] is False
    assert body["pagination"]["limit"] == 50
    assert body["pagination"]["offset"] == 0


def test_account_evidence_status_errors() -> None:
    missing_bearer = request(
        "GET",
        f"/api/v1/accounts/{ACCOUNT_ABC_VIETNAM_ID}/evidence",
    )
    assert missing_bearer.status_code == 401

    denied = request(
        "GET",
        f"/api/v1/accounts/{ACCOUNT_RESTRICTED_ID}/evidence",
        headers=SALES_HEADERS,
    )
    assert denied.status_code == 403

    missing_account = request(
        "GET",
        f"/api/v1/accounts/{uuid4()}/evidence",
        headers=ADMIN_HEADERS,
    )
    assert missing_account.status_code == 404
