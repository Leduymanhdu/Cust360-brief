"""Build persisted account briefings from reviewed PostgreSQL source records."""

from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import exists
from sqlalchemy.orm import Session

from app.models import Briefing, Citation, CommercialRecord, Crosswalk, PdfText
from app.schemas import BriefingResponse, BriefingSections, BriefingSection, BriefingStatus, CitationItem


def generate_briefing(db: Session, *, account, site_id: UUID | None, user_id: UUID) -> Briefing:
    records = (
        db.query(CommercialRecord)
        .filter(CommercialRecord.account_id == account.id)
        .order_by(CommercialRecord.record_date.desc())
        .limit(20)
        .all()
    )
    approved_pdf_mapping = exists().where(
        Crosswalk.account_id == PdfText.account_id,
        Crosswalk.source_pdf_name == PdfText.file_name,
        Crosswalk.review_status == "APPROVED",
    )
    pdf_pages = (
        db.query(PdfText)
        .filter(
            PdfText.account_id == account.id,
            PdfText.is_usable.is_(True),
            approved_pdf_mapping,
        )
        .order_by(PdfText.extracted_at.desc())
        .all()
    )

    section_data: dict[str, dict] = {
        "account_and_site": {"content": f"{account.legal_name}; industry: {account.industry or 'not provided'}.", "citations": []},
        "contacts_and_roles": {"content": "No contact records are available in the connected database.", "citations": []},
        "recent_interactions": {"content": "No interaction records are available in the connected database.", "citations": []},
        "commercial_facts": {"content": "No commercial records are available.", "citations": []},
        "service_issues": {"content": "No service issue records are available in the connected database.", "citations": []},
        "suggested_questions_and_gaps": {
            "content": "No structured contact, interaction, or service data is available. Confirm the current decision maker, open service needs, and next commercial milestone.",
            "citations": [],
        },
    }
    citations: list[Citation] = []

    for record in records:
        number = len(citations) + 1
        claim = f"{record.record_type.title()} {record.status.lower()}: {record.total_amount:,.2f} {record.currency} ({record.record_date.isoformat()})."
        citations.append(Citation(
            citation_number=number,
            claim_text=claim,
            source_type="COMMERCIAL",
            commercial_record_id=record.id,
            source_excerpt=f"{record.source_system}/{record.source_record_id}: {claim}",
            validation_status="VALID",
        ))
        section_data["commercial_facts"]["citations"].append(number)
    if records:
        totals: dict[str, float] = {}
        for record in records:
            if record.status.upper() in {"CONFIRMED", "COMPLETED", "CLOSED", "ACTIVE"}:
                totals[record.currency] = totals.get(record.currency, 0.0) + float(record.total_amount)
        summary = "; ".join(f"{currency} {amount:,.2f}" for currency, amount in sorted(totals.items())) or f"{len(records)} commercial records found."
        section_data["commercial_facts"]["content"] = f"{len(records)} recent records. Confirmed-value summary: {summary}."

    for page in pdf_pages:
        if not page.extracted_text:
            continue
        number = len(citations) + 1
        excerpt = " ".join(page.extracted_text.split())[:500]
        citations.append(Citation(
            citation_number=number,
            claim_text=f"Usable text is available from {page.file_name}, page {page.page_number or 'unknown'}.",
            source_type="PDF",
            pdf_text_id=page.id,
            source_excerpt=excerpt,
            validation_status="VALID",
        ))
        section_data["account_and_site"]["citations"].append(number)

    if any(page.extracted_text and page.extracted_text.strip() for page in pdf_pages):
        page_count = sum(
            1 for page in pdf_pages if page.extracted_text and page.extracted_text.strip()
        )
        document_count = len({
            page.file_name
            for page in pdf_pages
            if page.extracted_text and page.extracted_text.strip()
        })
        section_data["account_and_site"]["content"] += (
            f" Approved Crosswalk documents provide usable text for {page_count} "
            f"pages across {document_count} PDF file(s)."
        )

    briefing = Briefing(
        account_id=account.id,
        site_id=site_id,
        generated_by=user_id,
        briefing_status="COMPLETED",
        sections=section_data,
        validation_status="PASSED",
        created_at=datetime.now(timezone.utc),
        completed_at=datetime.now(timezone.utc),
    )
    db.add(briefing)
    db.flush()
    for citation in citations:
        citation.briefing_id = briefing.id
        db.add(citation)
    db.commit()
    db.refresh(briefing)
    return briefing


def to_briefing_response(briefing: Briefing) -> BriefingResponse:
    return BriefingResponse(
        briefing_id=briefing.id,
        account_id=briefing.account_id,
        site_id=briefing.site_id,
        status=BriefingStatus(briefing.briefing_status),
        is_stale=briefing.is_stale,
        sections=BriefingSections(**{
            name: BriefingSection(**value) for name, value in briefing.sections.items()
        }),
        validation_status=briefing.validation_status,
        created_at=briefing.created_at,
        completed_at=briefing.completed_at,
    )


def citation_items(db: Session, briefing_id: UUID) -> list[CitationItem]:
    rows = db.query(Citation).filter(Citation.briefing_id == briefing_id).order_by(Citation.citation_number).all()
    items = []
    for row in rows:
        if row.source_type == "PDF":
            source = db.get(PdfText, row.pdf_text_id) if row.pdf_text_id else None
            source_name = source.file_name if source else "PDF source"
            page_number = source.page_number if source else None
        else:
            source = db.get(CommercialRecord, row.commercial_record_id) if row.commercial_record_id else None
            source_name = source.source_system if source else "Commercial record"
            page_number = None
        items.append(CitationItem(
            citation_number=row.citation_number,
            claim_text=row.claim_text,
            source_type=row.source_type,
            source_id=row.pdf_text_id or row.commercial_record_id,
            source_name=source_name,
            page_number=page_number,
            source_excerpt=row.source_excerpt,
            validation_status=row.validation_status,
        ))
    return items
