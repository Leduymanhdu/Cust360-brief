"""Pure commercial totals calculation for already-scoped records."""

from collections.abc import Iterable, Mapping
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import TypeAlias
from uuid import UUID

from app.models import CommercialRecord

CALCULATION_RULES_VERSION = "1.0"

# ERP/ORDER and SAP ERP/ORDER are represented in the repository's sample data.
# SAP ERP/QUOTATION/APPROVED remains a proposal pending leader approval.
COMMERCIAL_STATUS_ALLOWLIST: dict[tuple[str, str], frozenset[str]] = {
    ("ERP", "ORDER"): frozenset({"COMPLETED"}),
    ("SAP ERP", "ORDER"): frozenset({"CONFIRMED"}),
    ("SAP ERP", "QUOTATION"): frozenset({"APPROVED"}),
}

STATUS_NOT_ALLOWED = "STATUS_NOT_ALLOWED"
UNKNOWN_SOURCE = "UNKNOWN_SOURCE"
_CURRENCY_QUANTA = {"VND": Decimal("1"), "USD": Decimal("0.01")}
_TYPE_TO_TOTAL = {"QUOTATION": "quotation_total", "ORDER": "order_total"}

CommercialRecordInput: TypeAlias = CommercialRecord | Mapping[str, object]


def _get_value(record: CommercialRecordInput, field: str) -> object:
    if isinstance(record, Mapping):
        if field not in record:
            raise ValueError(f"Commercial record is missing required field {field!r}.")
        return record[field]
    if not isinstance(record, CommercialRecord):
        raise TypeError("Records must be CommercialRecord instances or mappings.")
    return getattr(record, field)


def _required_string(record: CommercialRecordInput, field: str) -> str:
    value = _get_value(record, field)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Commercial record field {field!r} must be a non-empty string.")
    return value


def _required_id(record: CommercialRecordInput) -> str:
    value = _get_value(record, "id")
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, str) and value.strip():
        return value
    raise ValueError("Commercial record field 'id' must be a UUID or non-empty string.")


def _as_decimal(value: object) -> Decimal:
    if isinstance(value, Decimal):
        amount = value
    elif isinstance(value, str):
        try:
            amount = Decimal(value)
        except InvalidOperation as exc:
            raise ValueError("total_amount must be a valid decimal string or Decimal.") from exc
    else:
        raise ValueError("total_amount must be a decimal string or Decimal; float is not supported.")

    if not amount.is_finite():
        raise ValueError("total_amount must be finite.")
    if amount < 0:
        raise ValueError("total_amount cannot be negative.")
    return amount


def calculate_commercial_totals(
    records: Iterable[CommercialRecordInput],
) -> dict[str, object]:
    """Calculate currency/type totals for records already filtered to one account."""
    sums = {
        (currency, record_type): Decimal("0")
        for currency in _CURRENCY_QUANTA
        for record_type in _TYPE_TO_TOTAL
    }
    included_records: list[str] = []
    excluded_records: list[dict[str, str]] = []

    for record in records:
        record_id = _required_id(record)
        source_system = _required_string(record, "source_system")
        record_type = _required_string(record, "record_type")
        status = _required_string(record, "status")
        currency = _required_string(record, "currency")
        if currency not in _CURRENCY_QUANTA:
            raise ValueError(f"Unsupported commercial currency: {currency!r}.")
        amount = _as_decimal(_get_value(record, "total_amount"))

        allowed_statuses = COMMERCIAL_STATUS_ALLOWLIST.get((source_system, record_type))
        if allowed_statuses is None:
            excluded_records.append({"id": record_id, "reason": UNKNOWN_SOURCE})
            continue
        if status.strip().upper() not in allowed_statuses:
            excluded_records.append({"id": record_id, "reason": STATUS_NOT_ALLOWED})
            continue

        included_records.append(record_id)
        sums[(currency, record_type)] += amount

    totals: dict[str, dict[str, str]] = {}
    for currency, quantum in _CURRENCY_QUANTA.items():
        totals[currency] = {
            total_name: format(
                sums[(currency, record_type)].quantize(quantum, rounding=ROUND_HALF_UP),
                "f",
            )
            for record_type, total_name in _TYPE_TO_TOTAL.items()
        }

    return {
        "totals": totals,
        "vat_amount": None,
        "vat_status": "UNKNOWN",
        "included_records": included_records,
        "excluded_records": excluded_records,
        "calculation_rules_version": CALCULATION_RULES_VERSION,
    }