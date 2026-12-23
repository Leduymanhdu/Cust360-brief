"""Account evidence lookup combining usable PDF text and commercial records.

Evidence is strictly limited to one account. PDF text is only eligible when the
account owns it, ``is_usable`` is true, and an APPROVED Crosswalk mapping for the
same account references the same PDF file name.
"""

from datetime import datetime, time, timezone
from uuid import UUID

from sqlalchemy.orm import Session

from app.models import CommercialRecord, Crosswalk, PdfText
from app.schemas import (
    CrosswalkReviewStatus,
    EvidenceItem,
    EvidenceListResponse,
    EvidenceSourceType,
)

MAX_PAGE_SIZE = 100
MAX_PDF_EXCERPT = 2000


def _approved_pdf_file_names(db: Session, account_id: UUID) -> set[str]:
    """File names of approved Crosswalk sources for this account."""
    rows = (
        db.query(Crosswalk.source_pdf_name)
        .filter(
            Crosswalk.account_id == account_id,
            Crosswalk.review_status == CrosswalkReviewStatus.APPROVED.value,
            Crosswalk.source_pdf_name.isnot(None),
        )
        .all()
    )
    return {name for (name,) in rows if name}


def _commercial_items(
    db: Session, account_id: UUID, record_type: str | None
) -> list[tuple[datetime, EvidenceItem]]:
    query = db.query(CommercialRecord).filter(CommercialRecord.account_id == account_id)
    if record_type and record_type.strip():
        query = query.filter(CommercialRecord.record_type.ilike(record_type.strip()))

    results: list[tuple[datetime, EvidenceItem]] = []
    for record in query.all():
        occurred_at = datetime.combine(record.record_date, time.min, tzinfo=timezone.utc)
        results.append(
            (
                occurred_at,
                EvidenceItem(
                    id=record.id,
                    source_type="COMMERCIAL",
                    source_name=record.source_system,
                    source_id=record.source_record_id,
                    source_date=record.record_date,
                    record_type=record.record_type,
                    status=record.status,
                    currency=record.currency,
                    total_amount=record.total_amount,
                    excerpt=(
                        f"{record.record_type} · {record.status} · "
                        f"{record.total_amount:,.2f} {record.currency}"
                    ),
                ),
            )
        )
    return results


def _pdf_items(db: Session, account_id: UUID) -> list[tuple[datetime, EvidenceItem]]:
    approved_names = _approved_pdf_file_names(db, account_id)
    if not approved_names:
        return []

    rows = (
        db.query(PdfText)
        .filter(
            PdfText.account_id == account_id,
            PdfText.is_usable.is_(True),
            PdfText.file_name.in_(approved_names),
        )
        .all()
    )

    results: list[tuple[datetime, EvidenceItem]] = []
    for page in rows:
        excerpt = " ".join(page.extracted_text.split())[:MAX_PDF_EXCERPT] if page.extracted_text else None
        results.append(
            (
                page.extracted_at,
                EvidenceItem(
                    id=page.id,
                    source_type="PDF",
                    source_name=page.file_name,
                    source_id=page.file_hash,
                    page_number=page.page_number,
                    excerpt=excerpt,
                    crosswalk_status=CrosswalkReviewStatus.APPROVED,
                ),
            )
        )
    return results


def list_account_evidence(
    db: Session,
    *,
    account_id: UUID,
    source_type: EvidenceSourceType | None = None,
    record_type: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> EvidenceListResponse:
    """Return a filtered, paginated evidence list for a single account."""
    page = max(page, 1)
    page_size = min(max(page_size, 1), MAX_PAGE_SIZE)

    combined: list[tuple[datetime, EvidenceItem]] = []
    if source_type in (None, EvidenceSourceType.COMMERCIAL):
        combined.extend(_commercial_items(db, account_id, record_type))
    if source_type in (None, EvidenceSourceType.PDF):
        combined.extend(_pdf_items(db, account_id))

    combined.sort(key=lambda pair: (pair[0], str(pair[1].id)), reverse=True)
    total = len(combined)
    start = (page - 1) * page_size
    items = [item for _, item in combined[start : start + page_size]]

    return EvidenceListResponse(
        account_id=account_id,
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        has_more=start + page_size < total,
    )
