"""Account-scoped commercial summary built from the deterministic calculator."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.models import CommercialRecord
from app.schemas import (
    CommercialCurrencySummary,
    CommercialExcludedRecord,
    CommercialSummaryResponse,
)
from app.services.commercial_calc import calculate_commercial_totals


def get_account_commercial_summary(
    db: Session,
    *,
    account_id: UUID,
) -> CommercialSummaryResponse:
    """Fetch an account's commercial records and map Task 2 calculator output."""
    records = (
        db.query(CommercialRecord)
        .filter(CommercialRecord.account_id == account_id)
        .order_by(CommercialRecord.record_date.asc(), CommercialRecord.id.asc())
        .all()
    )
    result = calculate_commercial_totals(records)

    totals = result["totals"]
    vat_amount = result["vat_amount"]
    vat_status = result["vat_status"]

    currency_summaries = [
        CommercialCurrencySummary(
            currency=currency,
            quotation_total=currency_totals["quotation_total"],
            order_total=currency_totals["order_total"],
            vat_amount=vat_amount,
            vat_status=vat_status,
        )
        for currency, currency_totals in totals.items()
    ]
    excluded_records = [
        CommercialExcludedRecord(id=entry["id"], reason=entry["reason"])
        for entry in result["excluded_records"]
    ]

    return CommercialSummaryResponse(
        currency_summaries=currency_summaries,
        included_records=result["included_records"],
        excluded_records=excluded_records,
        calculation_rules_version=result["calculation_rules_version"],
    )
