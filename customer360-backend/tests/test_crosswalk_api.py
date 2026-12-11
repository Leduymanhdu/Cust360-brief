import asyncio
from typing import Any
from uuid import uuid4

import httpx

from app.database import SessionLocal
from app.main import app
from app.models import Crosswalk, User
from app.services.db_seeder import (
    ACCOUNT_ABC_VIETNAM_ID,
    ADMIN_USER_ID,
    REVIEWER_USER_ID,
    SALES_USER_ID,
    seed_initial_data,
)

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


def login_headers(email: str, password: str) -> dict[str, str]:
    response = request(
        "POST",
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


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


def test_crosswalk_creation_persists_provenance_and_reviewer() -> None:
    source_system = f"api-test-{uuid4()}"
    source_account_id = str(uuid4())
    payload = {
        "source_system": source_system,
        "source_account_id": source_account_id,
        "source_account_name": "Imported account",
        "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
        "source_pdf_name": "account-source.pdf",
        "source_pdf_path": "uploads/crosswalk/account-source.pdf",
    }
    sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")
    created = request("POST", "/api/v1/crosswalk", headers=sales_headers, json=payload)

    assert created.status_code == 201
    mapping = created.json()
    try:
        assert mapping["mapped_by"] == str(SALES_USER_ID)
        assert mapping["source_pdf_name"] == payload["source_pdf_name"]
        assert mapping["source_pdf_path"] == payload["source_pdf_path"]
        assert mapping["review_status"] == "PENDING"
        assert mapping["reviewed_by"] is None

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

        with SessionLocal() as db:
            persisted = db.query(Crosswalk).filter_by(id=mapping["id"]).one()
            assert persisted.mapped_by == SALES_USER_ID
            assert persisted.reviewed_by == REVIEWER_USER_ID
            assert persisted.source_pdf_name == payload["source_pdf_name"]
            assert persisted.source_pdf_path == payload["source_pdf_path"]
    finally:
        with SessionLocal() as db:
            db.query(Crosswalk).filter_by(id=mapping["id"]).delete()
            db.commit()


def test_mapper_cannot_review_own_mapping() -> None:
    payload = {
        "source_system": f"self-review-test-{uuid4()}",
        "source_account_id": str(uuid4()),
        "account_id": str(ACCOUNT_ABC_VIETNAM_ID),
    }
    admin_headers = login_headers("admin@songnhat.com.vn", "AdminPass123!")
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
            db.commit()


def test_crosswalk_router_is_in_openapi() -> None:
    paths = app.openapi()["paths"]
    assert "/api/v1/crosswalk" in paths
    assert "/api/v1/crosswalk/{crosswalk_id}/review" in paths
