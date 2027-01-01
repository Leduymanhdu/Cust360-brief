"""Integration and contract tests for GET /api/v1/accounts/{account_id}/commercial-summary."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import app
from app.models import Account, CommercialRecord
from app.services import commercial_summary_service
from app.services.commercial_calc import CALCULATION_RULES_VERSION, calculate_commercial_totals
from app.services.jwt_service import create_access_token
from tests.conftest import (
    ACCOUNT_ABC_ID,
    ACCOUNT_EMPTY_ID,
    ACCOUNT_OTHER_ID,
    COMMERCIAL_VALID_ID,
    SALES_USER_ID,
    admin_headers,
    sales_headers,
)


def _add_record(
    db: Session,
    *,
    account_id: UUID,
    source_system: str,
    record_type: str,
    status: str,
    currency: str,
    total_amount: Decimal,
    record_date: date = date(2026, 12, 1),
) -> CommercialRecord:
    record = CommercialRecord(
        id=uuid4(),
        account_id=account_id,
        source_system=source_system,
        source_record_id=f"REC-{uuid4().hex[:8]}",
        record_type=record_type,
        status=status,
        currency=currency,
        total_amount=total_amount,
        record_date=record_date,
    )
    db.add(record)
    db.commit()
    return record


def _summary_by_currency(body: dict) -> dict[str, dict]:
    return {item["currency"]: item for item in body["currency_summaries"]}


def test_commercial_summary_requires_valid_token(client: TestClient) -> None:
    url = f"/api/v1/accounts/{ACCOUNT_ABC_ID}/commercial-summary"

    # Missing token -> 401
    assert client.get(url).status_code == 401

    # Invalid / forged token -> 401
    assert (
        client.get(url, headers={"Authorization": "Bearer not-a-valid-jwt"}).status_code
        == 401
    )

    # Expired token -> 401
    expired_token = create_access_token(
        data={"sub": str(SALES_USER_ID), "email": "sales@test.vn", "role": "SALES"},
        expires_delta=timedelta(minutes=-10),
    )
    assert (
        client.get(url, headers={"Authorization": f"Bearer {expired_token}"}).status_code
        == 401
    )


def test_commercial_summary_enforces_scope_and_not_found(
    client: TestClient, db: Session
) -> None:
    # SALES can access assigned active account -> 200
    in_scope = client.get(
        f"/api/v1/accounts/{ACCOUNT_ABC_ID}/commercial-summary",
        headers=sales_headers(),
    )
    assert in_scope.status_code == 200

    # SALES denied for out-of-scope account -> 403
    out_of_scope = client.get(
        f"/api/v1/accounts/{ACCOUNT_OTHER_ID}/commercial-summary",
        headers=sales_headers(),
    )
    assert out_of_scope.status_code == 403

    # Nonexistent account -> 404
    assert (
        client.get(
            f"/api/v1/accounts/{uuid4()}/commercial-summary",
            headers=sales_headers(),
        ).status_code
        == 404
    )

    # ADMIN follows existing Account Scope policy (active account without explicit grant -> 200)
    ungranted_active = Account(
        id=uuid4(),
        legal_name="Admin Visible Corp",
        tax_code="9999999991",
        industry="Logistics",
        status="ACTIVE",
    )
    inactive_account = Account(
        id=uuid4(),
        legal_name="Inactive Corp",
        tax_code="9999999992",
        industry="Logistics",
        status="INACTIVE",
    )
    db.add_all([ungranted_active, inactive_account])
    db.commit()

    admin_ok = client.get(
        f"/api/v1/accounts/{ungranted_active.id}/commercial-summary",
        headers=admin_headers(),
    )
    assert admin_ok.status_code == 200

    # Inactive account -> 404 for both SALES and ADMIN (matches accounts router policy)
    assert (
        client.get(
            f"/api/v1/accounts/{inactive_account.id}/commercial-summary",
            headers=admin_headers(),
        ).status_code
        == 404
    )


def test_commercial_summary_empty_state(client: TestClient) -> None:
    response = client.get(
        f"/api/v1/accounts/{ACCOUNT_EMPTY_ID}/commercial-summary",
        headers=admin_headers(),
    )
    assert response.status_code == 200
    body = response.json()

    assert set(body.keys()) == {
        "currency_summaries",
        "included_records",
        "excluded_records",
        "calculation_rules_version",
    }
    assert body["included_records"] == []
    assert body["excluded_records"] == []
    assert body["calculation_rules_version"] == CALCULATION_RULES_VERSION

    by_currency = _summary_by_currency(body)
    assert by_currency == {
        "VND": {
            "currency": "VND",
            "quotation_total": "0",
            "order_total": "0",
            "vat_amount": None,
            "vat_status": "UNKNOWN",
        },
        "USD": {
            "currency": "USD",
            "quotation_total": "0.00",
            "order_total": "0.00",
            "vat_amount": None,
            "vat_status": "UNKNOWN",
        },
    }


def test_commercial_summary_excludes_disallowed_statuses_and_unknown_sources(
    client: TestClient, db: Session
) -> None:
    included_order = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="ERP",
        record_type="ORDER",
        status=" completed ",
        currency="VND",
        total_amount=Decimal("500000.00"),
    )
    disallowed_pending_order = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="ERP",
        record_type="ORDER",
        status="PENDING",
        currency="VND",
        total_amount=Decimal("200000.00"),
    )
    disallowed_cancelled_order = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="ERP",
        record_type="ORDER",
        status="CANCELLED",
        currency="VND",
        total_amount=Decimal("300000.00"),
    )
    disallowed_pending_quote = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="SAP ERP",
        record_type="QUOTATION",
        status="PENDING",
        currency="USD",
        total_amount=Decimal("99.99"),
    )
    unknown_source = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="CRM",
        record_type="ORDER",
        status="COMPLETED",
        currency="USD",
        total_amount=Decimal("50.00"),
    )

    response = client.get(
        f"/api/v1/accounts/{ACCOUNT_EMPTY_ID}/commercial-summary",
        headers=admin_headers(),
    )
    assert response.status_code == 200
    body = response.json()

    assert body["included_records"] == [str(included_order.id)]
    assert {
        (entry["id"], entry["reason"]) for entry in body["excluded_records"]
    } == {
        (str(disallowed_pending_order.id), "STATUS_NOT_ALLOWED"),
        (str(disallowed_cancelled_order.id), "STATUS_NOT_ALLOWED"),
        (str(disallowed_pending_quote.id), "STATUS_NOT_ALLOWED"),
        (str(unknown_source.id), "UNKNOWN_SOURCE"),
    }

    by_currency = _summary_by_currency(body)
    assert by_currency["VND"]["order_total"] == "500000"
    assert by_currency["VND"]["quotation_total"] == "0"
    assert by_currency["USD"]["order_total"] == "0.00"
    assert by_currency["USD"]["quotation_total"] == "0.00"


def test_commercial_summary_rounding_sum_before_round_half_up(
    client: TestClient, db: Session
) -> None:
    rec1 = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="ERP",
        record_type="ORDER",
        status="COMPLETED",
        currency="VND",
        total_amount=Decimal("100.50"),
    )
    rec2 = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="ERP",
        record_type="ORDER",
        status="COMPLETED",
        currency="VND",
        total_amount=Decimal("100.50"),
    )
    rec3 = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="SAP ERP",
        record_type="QUOTATION",
        status="APPROVED",
        currency="VND",
        total_amount=Decimal("100.50"),
    )

    response = client.get(
        f"/api/v1/accounts/{ACCOUNT_EMPTY_ID}/commercial-summary",
        headers=admin_headers(),
    )
    assert response.status_code == 200
    body = response.json()

    assert set(body["included_records"]) == {str(rec1.id), str(rec2.id), str(rec3.id)}
    by_currency = _summary_by_currency(body)
    # 100.50 + 100.50 = 201 (not 101 + 101 = 202)
    assert by_currency["VND"]["order_total"] == "201"
    # Single 100.50 rounds half up to 101
    assert by_currency["VND"]["quotation_total"] == "101"
    assert by_currency["USD"]["order_total"] == "0.00"
    assert by_currency["USD"]["quotation_total"] == "0.00"


def test_commercial_summary_multiple_currencies_and_account_isolation(
    client: TestClient, db: Session
) -> None:
    vnd_order = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="ERP",
        record_type="ORDER",
        status="COMPLETED",
        currency="VND",
        total_amount=Decimal("1500000.00"),
    )
    vnd_quote = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="SAP ERP",
        record_type="QUOTATION",
        status="APPROVED",
        currency="VND",
        total_amount=Decimal("250000.00"),
    )
    usd_order = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="SAP ERP",
        record_type="ORDER",
        status="CONFIRMED",
        currency="USD",
        total_amount=Decimal("125.45"),
    )
    usd_quote = _add_record(
        db,
        account_id=ACCOUNT_EMPTY_ID,
        source_system="SAP ERP",
        record_type="QUOTATION",
        status="APPROVED",
        currency="USD",
        total_amount=Decimal("40.05"),
    )
    # Record on another account must NOT leak into ACCOUNT_EMPTY_ID
    other_account_record = _add_record(
        db,
        account_id=ACCOUNT_OTHER_ID,
        source_system="ERP",
        record_type="ORDER",
        status="COMPLETED",
        currency="USD",
        total_amount=Decimal("9999.99"),
    )

    response = client.get(
        f"/api/v1/accounts/{ACCOUNT_EMPTY_ID}/commercial-summary",
        headers=admin_headers(),
    )
    assert response.status_code == 200
    body = response.json()

    assert set(body["included_records"]) == {
        str(vnd_order.id),
        str(vnd_quote.id),
        str(usd_order.id),
        str(usd_quote.id),
    }
    assert str(other_account_record.id) not in body["included_records"]

    by_currency = _summary_by_currency(body)
    assert by_currency["VND"]["order_total"] == "1500000"
    assert by_currency["VND"]["quotation_total"] == "250000"
    assert by_currency["USD"]["order_total"] == "125.45"
    assert by_currency["USD"]["quotation_total"] == "40.05"


def test_commercial_summary_delegates_to_task2_calculator(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[list[UUID]] = []

    def spy_calculator(records):
        record_list = list(records)
        calls.append([r.id for r in record_list])
        return calculate_commercial_totals(record_list)

    monkeypatch.setattr(
        commercial_summary_service,
        "calculate_commercial_totals",
        spy_calculator,
    )

    response = client.get(
        f"/api/v1/accounts/{ACCOUNT_ABC_ID}/commercial-summary",
        headers=sales_headers(),
    )
    assert response.status_code == 200
    assert calls == [[COMMERCIAL_VALID_ID]]

    body = response.json()
    assert body["included_records"] == [str(COMMERCIAL_VALID_ID)]
    assert _summary_by_currency(body)["VND"]["order_total"] == "1000000000"


def test_commercial_summary_endpoint_and_schema_in_openapi() -> None:
    spec = app.openapi()
    path_item = spec["paths"]["/api/v1/accounts/{account_id}/commercial-summary"]
    operation = path_item["get"]

    for code in ("200", "401", "403", "404"):
        assert code in operation["responses"]

    schemas = spec["components"]["schemas"]
    assert "CommercialSummaryResponse" in schemas
    assert "CommercialCurrencySummary" in schemas
    assert "CommercialExcludedRecord" in schemas

    summary_props = schemas["CommercialSummaryResponse"]["properties"]
    assert {
        "currency_summaries",
        "included_records",
        "excluded_records",
        "calculation_rules_version",
    }.issubset(summary_props.keys())

    currency_props = schemas["CommercialCurrencySummary"]["properties"]
    assert {
        "currency",
        "quotation_total",
        "order_total",
        "vat_amount",
        "vat_status",
    }.issubset(currency_props.keys())

    excluded_props = schemas["CommercialExcludedRecord"]["properties"]
    assert {"id", "reason"}.issubset(excluded_props.keys())

    response_ref = operation["responses"]["200"]["content"]["application/json"]["schema"]["$ref"]
    assert response_ref.endswith("/CommercialSummaryResponse")
