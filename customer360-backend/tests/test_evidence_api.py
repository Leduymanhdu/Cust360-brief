import asyncio
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import uuid4

import httpx

from app.database import SessionLocal
from app.main import app
from app.models import CommercialRecord, Crosswalk, PdfText
from app.services.db_seeder import (
    ACCOUNT_ABC_COMPANY_ID,
    ACCOUNT_ABC_VIETNAM_ID,
    ACCOUNT_RESTRICTED_ID,
    seed_initial_data,
)

with SessionLocal() as _test_db:
    seed_initial_data(_test_db)


APPROVED_PDF_NAME = "abc-vietnam-overview.pdf"
PENDING_PDF_NAME = "abc-vietnam-pending.pdf"
UNUSABLE_PDF_NAME = "abc-vietnam-unusable.pdf"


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


def _seed_evidence() -> dict[str, list]:
    """Insert PDF text and commercial records plus their Crosswalk mappings."""
    with SessionLocal() as db:
        approved_pdf = PdfText(
            account_id=ACCOUNT_ABC_VIETNAM_ID,
            file_name=APPROVED_PDF_NAME,
            file_hash="hash-approved",
            page_number=3,
            extracted_text="ABC Vietnam Ltd manufacturing facility overview for 2026.",
            is_usable=True,
        )
        pending_pdf = PdfText(
            account_id=ACCOUNT_ABC_VIETNAM_ID,
            file_name=PENDING_PDF_NAME,
            file_hash="hash-pending",
            page_number=1,
            extracted_text="Pending crosswalk review must stay hidden.",
            is_usable=True,
        )
        unusable_pdf = PdfText(
            account_id=ACCOUNT_ABC_VIETNAM_ID,
            file_name=UNUSABLE_PDF_NAME,
            file_hash="hash-unusable",
            page_number=1,
            extracted_text="Unusable text must never surface.",
            is_usable=False,
        )
        order = CommercialRecord(
            account_id=ACCOUNT_ABC_VIETNAM_ID,
            source_system="Order Management System",
            source_record_id="ORD-1",
            record_type="ORDER",
            status="CONFIRMED",
            currency="VND",
            total_amount=Decimal("1000000000.00"),
            record_date=date(2026, 2, 1),
        )
        quotation = CommercialRecord(
            account_id=ACCOUNT_ABC_VIETNAM_ID,
            source_system="CRM",
            source_record_id="QUO-1",
            record_type="QUOTATION",
            status="PENDING",
            currency="VND",
            total_amount=Decimal("250000000.00"),
            record_date=date(2026, 1, 15),
        )
        approved_crosswalk = Crosswalk(
            source_system=f"evidence-approved-{uuid4()}",
            source_account_id=str(uuid4()),
            account_id=ACCOUNT_ABC_VIETNAM_ID,
            source_pdf_name=APPROVED_PDF_NAME,
            review_status="APPROVED",
        )
        pending_crosswalk = Crosswalk(
            source_system=f"evidence-pending-{uuid4()}",
            source_account_id=str(uuid4()),
            account_id=ACCOUNT_ABC_VIETNAM_ID,
            source_pdf_name=PENDING_PDF_NAME,
            review_status="PENDING",
        )
        db.add_all(
            [
                approved_pdf,
                pending_pdf,
                unusable_pdf,
                order,
                quotation,
                approved_crosswalk,
                pending_crosswalk,
            ]
        )
        db.commit()
        return {
            "pdf": [approved_pdf.id, pending_pdf.id, unusable_pdf.id],
            "commercial": [order.id, quotation.id],
            "crosswalk": [approved_crosswalk.id, pending_crosswalk.id],
        }


def _cleanup(ids: dict[str, list]) -> None:
    with SessionLocal() as db:
        db.query(PdfText).filter(PdfText.id.in_(ids["pdf"])).delete(synchronize_session=False)
        db.query(CommercialRecord).filter(
            CommercialRecord.id.in_(ids["commercial"])
        ).delete(synchronize_session=False)
        db.query(Crosswalk).filter(Crosswalk.id.in_(ids["crosswalk"])).delete(
            synchronize_session=False
        )
        db.commit()


def test_evidence_requires_authentication() -> None:
    response = request("GET", f"/api/v1/accounts/{ACCOUNT_ABC_VIETNAM_ID}/evidence")
    assert response.status_code == 401


def test_evidence_enforces_account_scope() -> None:
    sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")
    response = request(
        "GET",
        f"/api/v1/accounts/{ACCOUNT_RESTRICTED_ID}/evidence",
        headers=sales_headers,
    )
    assert response.status_code == 403


def test_evidence_returns_only_eligible_rows() -> None:
    ids = _seed_evidence()
    try:
        sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")
        response = request(
            "GET",
            f"/api/v1/accounts/{ACCOUNT_ABC_VIETNAM_ID}/evidence",
            headers=sales_headers,
            params={"page_size": 100},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["account_id"] == str(ACCOUNT_ABC_VIETNAM_ID)
        # 1 eligible PDF + 2 commercial records.
        assert body["total"] == 3

        names = {item["source_name"] for item in body["items"]}
        assert APPROVED_PDF_NAME in names
        assert PENDING_PDF_NAME not in names  # Crosswalk not approved
        assert UNUSABLE_PDF_NAME not in names  # is_usable is false

        pdf_items = [item for item in body["items"] if item["source_type"] == "PDF"]
        assert pdf_items and pdf_items[0]["crosswalk_status"] == "APPROVED"
        assert pdf_items[0]["page_number"] == 3

        commercial = [item for item in body["items"] if item["source_type"] == "COMMERCIAL"]
        assert {item["record_type"] for item in commercial} == {"ORDER", "QUOTATION"}
    finally:
        _cleanup(ids)


def test_evidence_filters_and_pagination() -> None:
    ids = _seed_evidence()
    url = f"/api/v1/accounts/{ACCOUNT_ABC_VIETNAM_ID}/evidence"
    try:
        sales_headers = login_headers("sales@songnhat.com.vn", "SecurePass123!")

        pdf_only = request(
            "GET", url, headers=sales_headers, params={"source_type": "PDF"}
        ).json()
        assert pdf_only["total"] == 1
        assert all(item["source_type"] == "PDF" for item in pdf_only["items"])

        commercial_only = request(
            "GET", url, headers=sales_headers, params={"source_type": "COMMERCIAL"}
        ).json()
        assert commercial_only["total"] == 2

        order_only = request(
            "GET",
            url,
            headers=sales_headers,
            params={"source_type": "COMMERCIAL", "record_type": "order"},
        ).json()
        assert order_only["total"] == 1
        assert order_only["items"][0]["record_type"] == "ORDER"

        first_page = request(
            "GET", url, headers=sales_headers, params={"page": 1, "page_size": 2}
        ).json()
        assert first_page["page"] == 1
        assert first_page["page_size"] == 2
        assert first_page["total"] == 3
        assert first_page["has_more"] is True
        assert len(first_page["items"]) == 2

        second_page = request(
            "GET", url, headers=sales_headers, params={"page": 2, "page_size": 2}
        ).json()
        assert len(second_page["items"]) == 1
        assert second_page["has_more"] is False
    finally:
        _cleanup(ids)


def test_evidence_empty_for_account_without_records() -> None:
    admin_headers = login_headers("admin@songnhat.com.vn", "AdminPass123!")
    response = request(
        "GET",
        f"/api/v1/accounts/{ACCOUNT_ABC_COMPANY_ID}/evidence",
        headers=admin_headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert body["items"] == []
    assert body["total"] == 0
    assert body["has_more"] is False


def test_evidence_route_is_in_openapi() -> None:
    paths = app.openapi()["paths"]
    assert "/api/v1/accounts/{account_id}/evidence" in paths
