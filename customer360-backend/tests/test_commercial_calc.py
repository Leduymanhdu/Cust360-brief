import json
from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import UUID

import pytest

from app.models import CommercialRecord
from app.services.commercial_calc import calculate_commercial_totals


FIXTURE_PATH = Path(__file__).parent / "fixtures" / "commercial_golden.json"
with FIXTURE_PATH.open(encoding="utf-8") as fixture_file:
    GOLDEN_DATA = json.load(fixture_file)


@pytest.mark.parametrize("case", GOLDEN_DATA["cases"], ids=lambda case: case["name"])
def test_calculate_commercial_totals_matches_golden_case(case: dict) -> None:
    result = calculate_commercial_totals(case["input_records"])

    assert result == case["expected"]


def test_unsupported_currency_raises_even_for_excluded_record() -> None:
    record = {
        "id": "60000000-0000-4000-8000-000000000020",
        "source_system": "ERP",
        "record_type": "ORDER",
        "status": "CANCELLED",
        "currency": "EUR",
        "total_amount": "10.00",
    }

    with pytest.raises(ValueError, match="Unsupported commercial currency"):
        calculate_commercial_totals([record])


def test_calculate_accepts_commercial_record_object() -> None:
    record = CommercialRecord(
        id=UUID("60000000-0000-4000-8000-000000000021"),
        account_id=UUID("20000000-0000-4000-8000-000000000001"),
        source_system="ERP",
        source_record_id="ERP-OBJECT-001",
        record_type="ORDER",
        status="COMPLETED",
        currency="VND",
        total_amount=Decimal("100.50"),
        record_date=date(2026, 12, 1),
    )

    result = calculate_commercial_totals([record])

    assert result["totals"]["VND"]["order_total"] == "101"
    assert result["included_records"] == [str(record.id)]


def test_calculates_more_than_twenty_records() -> None:
    records = [
        {
            "id": f"commercial-{index}",
            "source_system": "ERP",
            "record_type": "ORDER",
            "status": "COMPLETED",
            "currency": "VND",
            "total_amount": "1.00",
        }
        for index in range(25)
    ]

    result = calculate_commercial_totals(records)

    assert result["totals"]["VND"]["order_total"] == "25"
    assert len(result["included_records"]) == 25


def test_float_amount_is_rejected() -> None:
    record = {
        "id": "60000000-0000-4000-8000-000000000022",
        "source_system": "ERP",
        "record_type": "ORDER",
        "status": "COMPLETED",
        "currency": "VND",
        "total_amount": 100.5,
    }

    with pytest.raises(ValueError, match="float is not supported"):
        calculate_commercial_totals([record])
