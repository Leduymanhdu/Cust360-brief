"""API tests cho hàng chờ và chi tiết fact (KAN-83).

Dùng fixture SQLite in-memory trong `tests/conftest.py` để không cần PostgreSQL.
Fact được seed trực tiếp vào session để kiểm tra lọc, chi tiết và phân quyền.
"""

from __future__ import annotations

from decimal import Decimal
from uuid import UUID, uuid4

import pytest

from app.models import ExtractedFact, User
from app.services.jwt_service import create_access_token
from app.services.password_service import hash_password
from tests.conftest import (
    ACCOUNT_ABC_ID,
    ACCOUNT_OTHER_ID,
    ADMIN_USER_ID,
    PDF_CROSSWALK_ID,
    PDF_UPLOAD_ID,
    PDF_VALID_P2_ID,
    PDF_VALID_P3_ID,
    SALES_USER_ID,
)

REVIEWER_USER_ID = UUID("10000000-0000-4000-8000-00000000000a")

PAGE3_TEXT = (
    "ABC Vietnam Ltd operates a manufacturing facility in Hanoi. "
    "The site produces industrial components for export."
)
PAGE3_QUOTE_A = "ABC Vietnam Ltd operates a manufacturing facility in Hanoi."
PAGE3_QUOTE_B = "The site produces industrial components for export."


def _reviewer_headers() -> dict[str, str]:
    token = create_access_token(
        {
            "sub": str(REVIEWER_USER_ID),
            "email": "reviewer@test.vn",
            "role": "REVIEWER",
            "full_name": "Reviewer",
        }
    )
    return {"Authorization": f"Bearer {token}"}


def _admin_headers() -> dict[str, str]:
    token = create_access_token(
        {
            "sub": str(ADMIN_USER_ID),
            "email": "admin@test.vn",
            "role": "ADMIN",
            "full_name": "Admin",
        }
    )
    return {"Authorization": f"Bearer {token}"}


def _sales_headers() -> dict[str, str]:
    token = create_access_token(
        {
            "sub": str(SALES_USER_ID),
            "email": "sales@test.vn",
            "role": "SALES",
            "full_name": "Sales",
        }
    )
    return {"Authorization": f"Bearer {token}"}


def _seed(db) -> dict[str, UUID]:
    """Thêm user REVIEWER và các fact mẫu trên hai trang PDF đã seed sẵn."""
    db.add(
        User(
            id=REVIEWER_USER_ID,
            email="reviewer@test.vn",
            password_hash=hash_password("pass"),
            full_name="Reviewer",
            role="REVIEWER",
            is_active=True,
            failed_login_attempts=0,
        )
    )
    run_id = uuid4()
    fact_a = ExtractedFact(
        run_id=run_id,
        account_id=ACCOUNT_ABC_ID,
        crosswalk_id=PDF_CROSSWALK_ID,
        source_pdf_upload_id=PDF_UPLOAD_ID,
        pdf_text_id=PDF_VALID_P3_ID,
        page_number=3,
        fact_index=0,
        section_key="account_and_site",
        fact_type="account_profile",
        value={
            "legal_name": "ABC Vietnam Ltd",
            "tax_code": "0123456789",
            "industry": "Manufacturing",
            "status": None,
        },
        evidence_quote=PAGE3_QUOTE_A,
        confidence=Decimal("0.900"),
        review_status="PENDING",
    )
    fact_b = ExtractedFact(
        run_id=run_id,
        account_id=ACCOUNT_ABC_ID,
        crosswalk_id=PDF_CROSSWALK_ID,
        source_pdf_upload_id=PDF_UPLOAD_ID,
        pdf_text_id=PDF_VALID_P3_ID,
        page_number=3,
        fact_index=1,
        section_key="recent_interactions",
        fact_type="interaction",
        value={
            "interaction_date": None,
            "interaction_type": "site_visit",
            "participants": ["Nguyen Van A"],
            "summary": "Site produces industrial components for export.",
            "follow_up": None,
        },
        evidence_quote=PAGE3_QUOTE_B,
        confidence=Decimal("0.750"),
        review_status="PENDING",
    )
    fact_c = ExtractedFact(
        run_id=run_id,
        account_id=ACCOUNT_ABC_ID,
        crosswalk_id=PDF_CROSSWALK_ID,
        source_pdf_upload_id=PDF_UPLOAD_ID,
        pdf_text_id=PDF_VALID_P2_ID,
        page_number=2,
        fact_index=0,
        section_key="commercial_facts",
        fact_type="commercial_document",
        value={
            "document_type": "quotation",
            "document_number": "DEMO-Q-0042",
            "document_date": None,
            "status": "SENT",
            "amount_kind": "quotation_total",
            "amount": "850000000.00",
            "currency": "VND",
            "tax_amount": None,
            "tax_rate_percent": None,
        },
        evidence_quote="Production capacity: 50,000 units per month.",
        confidence=Decimal("0.970"),
        review_status="APPROVED",
    )
    db.add_all([fact_a, fact_b, fact_c])
    db.commit()
    return {"fact_a": fact_a.id, "fact_b": fact_b.id, "fact_c": fact_c.id}


def test_facts_requires_authentication(client) -> None:
    response = client.get("/api/v1/facts")
    assert response.status_code == 401


def test_facts_forbidden_for_sales_role(client, db) -> None:
    _seed(db)
    response = client.get("/api/v1/facts", headers=_sales_headers())
    assert response.status_code == 403


def test_queue_lists_only_pending_by_default(client, db) -> None:
    ids = _seed(db)
    response = client.get("/api/v1/facts", headers=_reviewer_headers())
    assert response.status_code == 200
    body = response.json()

    assert body["total"] == 2
    returned_ids = {item["id"] for item in body["items"]}
    assert returned_ids == {str(ids["fact_a"]), str(ids["fact_b"])}
    assert str(ids["fact_c"]) not in returned_ids  # APPROVED không hiện mặc định

    item = next(i for i in body["items"] if i["id"] == str(ids["fact_a"]))
    assert item["section_key"] == "account_and_site"
    assert item["fact_type"] == "account_profile"
    assert item["review_status"] == "PENDING"
    assert item["page_number"] == 3
    assert item["confidence"] == pytest.approx(0.9)
    assert item["value"]["legal_name"] == "ABC Vietnam Ltd"
    assert item["evidence_quote"] == PAGE3_QUOTE_A
    assert item["source_pdf_name"] == "ABC_overview.pdf"
    assert item["account_name"] == "ABC Vietnam Ltd"

    option_values = {option["value"] for option in body["filter_options"]["accounts"]}
    assert str(ACCOUNT_ABC_ID) in option_values
    pdf_values = {option["value"] for option in body["filter_options"]["source_pdfs"]}
    assert str(PDF_UPLOAD_ID) in pdf_values


def test_queue_filters_by_section_status_account_and_pdf(client, db) -> None:
    ids = _seed(db)
    headers = _reviewer_headers()

    by_section = client.get(
        "/api/v1/facts", headers=headers, params={"section_key": "account_and_site"}
    ).json()
    assert [item["id"] for item in by_section["items"]] == [str(ids["fact_a"])]

    approved = client.get(
        "/api/v1/facts", headers=headers, params={"review_status": "APPROVED"}
    ).json()
    assert [item["id"] for item in approved["items"]] == [str(ids["fact_c"])]

    by_account = client.get(
        "/api/v1/facts", headers=headers, params={"account_id": str(ACCOUNT_ABC_ID)}
    ).json()
    assert by_account["total"] == 2

    other_account = client.get(
        "/api/v1/facts", headers=headers, params={"account_id": str(ACCOUNT_OTHER_ID)}
    ).json()
    assert other_account["total"] == 0

    by_pdf = client.get(
        "/api/v1/facts",
        headers=headers,
        params={"source_pdf_upload_id": str(PDF_UPLOAD_ID)},
    ).json()
    assert by_pdf["total"] == 2

    unknown_pdf = client.get(
        "/api/v1/facts",
        headers=headers,
        params={"source_pdf_upload_id": str(uuid4())},
    ).json()
    assert unknown_pdf["total"] == 0


def test_detail_returns_fact_page_text_and_page_facts(client, db) -> None:
    ids = _seed(db)
    response = client.get(
        f"/api/v1/facts/{ids['fact_a']}", headers=_reviewer_headers()
    )
    assert response.status_code == 200
    body = response.json()

    assert body["fact"]["id"] == str(ids["fact_a"])
    assert body["fact"]["evidence_quote"] == PAGE3_QUOTE_A

    assert body["page"]["file_name"] == "ABC_overview.pdf"
    assert body["page"]["page_number"] == 3
    assert body["page"]["extracted_text"] == PAGE3_TEXT
    assert body["page"]["is_usable"] is True
    assert body["page"]["injection_flag"] is False

    page_fact_ids = [item["id"] for item in body["page_facts"]]
    assert page_fact_ids == [str(ids["fact_a"]), str(ids["fact_b"])]
    target = next(item for item in body["page_facts"] if item["is_target"])
    assert target["id"] == str(ids["fact_a"])


def test_detail_404_for_unknown_fact(client, db) -> None:
    _seed(db)
    response = client.get(f"/api/v1/facts/{uuid4()}", headers=_reviewer_headers())
    assert response.status_code == 404


def test_detail_available_to_admin(client, db) -> None:
    ids = _seed(db)
    response = client.get(f"/api/v1/facts/{ids['fact_b']}", headers=_admin_headers())
    assert response.status_code == 200
    assert response.json()["fact"]["id"] == str(ids["fact_b"])


def test_facts_routes_are_in_openapi() -> None:
    from app.main import app

    paths = app.openapi()["paths"]
    assert "/api/v1/facts" in paths
    assert "/api/v1/facts/{fact_id}" in paths
