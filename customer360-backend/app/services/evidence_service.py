"""Account evidence lookup combining approved usable PDF text and commercial records.

Evidence is strictly scoped to one active account:
- Commercial records belong to ``account_id`` and support exact commercial filters.
- PDF text rows are returned only when they belong to ``account_id``, have
  ``is_usable=True`` and ``injection_flag=False``, and match an ``APPROVED``
  Crosswalk mapping for the same ``account_id`` via the PDF upload ID.
"""

from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import CommercialRecord, Crosswalk, PdfText
from app.schemas import (
    CommercialEvidence,
    CrosswalkReviewStatus,
    EvidenceLineage,
    EvidenceListResponse,
    EvidencePagination,
    PdfEvidence,
)


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _approved_crosswalk_by_upload(db: Session, account_id: UUID) -> dict[UUID, UUID]:
    """Return approved Crosswalk IDs keyed by their source PDF upload IDs."""
    rows = (
        db.query(Crosswalk.source_pdf_upload_id, Crosswalk.id)
        .filter(
            Crosswalk.account_id == account_id,
            Crosswalk.review_status == CrosswalkReviewStatus.APPROVED.value,
            Crosswalk.source_pdf_upload_id.isnot(None),
        )
        .order_by(Crosswalk.created_at.desc(), Crosswalk.id.asc())
        .all()
    )
    approved: dict[UUID, UUID] = {}
    for upload_id, crosswalk_id in rows:
        if upload_id and upload_id not in approved:
            approved[upload_id] = crosswalk_id
    return approved


def list_account_evidence(
    db: Session,
    *,
    account_id: UUID,
    evidence_type: Literal["ALL", "COMMERCIAL", "PDF"] = "ALL",
    source_system: str | None = None,
    record_type: Literal["QUOTATION", "ORDER"] | None = None,
    status: str | None = None,
    currency: Literal["VND", "USD"] | None = None,
    limit: int = 50,
    offset: int = 0,
) -> EvidenceListResponse:
    """Return filtered, deterministically paginated evidence for one account."""
    fetch_count = offset + limit
    items: list[CommercialEvidence | PdfEvidence] = []
    total = 0

    if evidence_type in ("ALL", "COMMERCIAL"):
        commercial_query = db.query(CommercialRecord).filter(
            CommercialRecord.account_id == account_id
        )
        clean_source_system = source_system.strip() if source_system else ""
        if clean_source_system:
            commercial_query = commercial_query.filter(
                CommercialRecord.source_system == clean_source_system
            )
        if record_type is not None:
            commercial_query = commercial_query.filter(
                CommercialRecord.record_type == record_type
            )
        clean_status = status.strip() if status else ""
        if clean_status:
            commercial_query = commercial_query.filter(
                CommercialRecord.status == clean_status
            )
        if currency is not None:
            commercial_query = commercial_query.filter(
                CommercialRecord.currency == currency
            )

        total += commercial_query.count()
        commercial_rows = (
            commercial_query.order_by(
                CommercialRecord.created_at.desc(),
                CommercialRecord.id.asc(),
            )
            .limit(fetch_count)
            .all()
        )
        for row in commercial_rows:
            items.append(
                CommercialEvidence(
                    evidence_id=row.id,
                    account_id=row.account_id,
                    source_id=row.source_record_id,
                    source_system=row.source_system,
                    source_record_id=row.source_record_id,
                    record_type=row.record_type,
                    status=row.status,
                    currency=row.currency,
                    amount=row.total_amount,
                    record_date=row.record_date,
                    refresh_at=_as_utc(row.created_at),
                    lineage=EvidenceLineage(
                        evidence_id=row.id,
                        source_system=row.source_system,
                        source_record_id=row.source_record_id,
                    ),
                )
            )

    if evidence_type in ("ALL", "PDF"):
        approved_by_upload = _approved_crosswalk_by_upload(db, account_id)
        if approved_by_upload:
            pdf_query = db.query(PdfText).filter(
                PdfText.account_id == account_id,
                PdfText.is_usable.is_(True),
                PdfText.injection_flag.is_(False),
                PdfText.extracted_text.isnot(None),
                func.trim(PdfText.extracted_text) != "",
                PdfText.crosswalk_source_pdf_id.in_(approved_by_upload.keys()),
            )
            total += pdf_query.count()
            pdf_rows = (
                pdf_query.order_by(
                    PdfText.extracted_at.desc(),
                    PdfText.id.asc(),
                )
                .limit(fetch_count)
                .all()
            )
            for row in pdf_rows:
                crosswalk_id = approved_by_upload[row.crosswalk_source_pdf_id]
                items.append(
                    PdfEvidence(
                        evidence_id=row.id,
                        account_id=row.account_id,
                        file_name=row.file_name,
                        file_hash=row.file_hash,
                        source_id=row.file_hash,
                        page_number=row.page_number,
                        extracted_text=row.extracted_text,
                        source_date=None,
                        refresh_at=_as_utc(row.extracted_at),
                        is_usable=True,
                        crosswalk_status=CrosswalkReviewStatus.APPROVED,
                        lineage=EvidenceLineage(
                            evidence_id=row.id,
                            file_name=row.file_name,
                            file_hash=row.file_hash,
                            page_number=row.page_number,
                            crosswalk_id=crosswalk_id,
                            crosswalk_status=CrosswalkReviewStatus.APPROVED,
                        ),
                    )
                )

    items.sort(key=lambda item: (item.evidence_type, str(item.evidence_id)))
    items.sort(key=lambda item: item.refresh_at, reverse=True)
    paged_items = items[offset:fetch_count]

    return EvidenceListResponse(
        account_id=account_id,
        items=paged_items,
        pagination=EvidencePagination(
            limit=limit,
            offset=offset,
            total=total,
            has_more=offset + limit < total,
        ),
    )
