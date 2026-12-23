from uuid import UUID, uuid4

from app.database import SessionLocal
from app.models import (
    Account,
    Briefing,
    Citation,
    Crosswalk,
    CrosswalkSourcePdf,
    PdfText,
)
from app.services.briefing_service import generate_briefing
from app.services.db_seeder import ADMIN_USER_ID, seed_initial_data


with SessionLocal() as _test_db:
    seed_initial_data(_test_db)


def _create_account(db, name: str) -> Account:
    account = Account(legal_name=name, status="ACTIVE")
    db.add(account)
    db.flush()
    return account


def _create_crosswalk_pdf_text(
    db,
    *,
    mapping_account_id: UUID,
    review_status: str,
    file_name: str,
    usable: bool = True,
    injection_flag: bool = False,
    text_account_id: UUID | None = None,
) -> tuple[UUID, UUID, UUID]:
    upload_id = uuid4()
    crosswalk_id = uuid4()
    pdf_text_id = uuid4()
    db.add(
        CrosswalkSourcePdf(
            id=upload_id,
            uploaded_by=ADMIN_USER_ID,
            file_name=file_name,
            storage_path=f"crosswalk/{upload_id}.pdf",
        )
    )
    db.add(
        Crosswalk(
            id=crosswalk_id,
            source_system=f"briefing-test-{uuid4()}",
            source_account_id=str(uuid4()),
            account_id=mapping_account_id,
            mapped_by=ADMIN_USER_ID,
            source_pdf_upload_id=upload_id,
            source_pdf_name=file_name,
            source_pdf_path=f"crosswalk/{upload_id}.pdf",
            review_status=review_status,
            reviewed_by=ADMIN_USER_ID if review_status != "PENDING" else None,
        )
    )
    db.add(
        PdfText(
            id=pdf_text_id,
            account_id=text_account_id or mapping_account_id,
            crosswalk_source_pdf_id=upload_id,
            file_name=file_name,
            file_hash=str(uuid4()),
            page_number=1,
            extracted_text=f"Source text from {file_name}.",
            injection_flag=injection_flag,
            is_usable=usable,
        )
    )
    db.flush()
    return upload_id, crosswalk_id, pdf_text_id


def test_briefing_uses_only_approved_usable_same_account_crosswalk_pdfs() -> None:
    with SessionLocal() as db:
        account = _create_account(db, f"PDF eligibility {uuid4()}")
        other_account = _create_account(db, f"Other PDF account {uuid4()}")
        upload_ids: list[UUID] = []
        crosswalk_ids: list[UUID] = []
        expected_page_ids: set[UUID] = set()
        legacy_page_id = uuid4()
        briefing_id = None

        try:
            db.add(
                PdfText(
                    id=legacy_page_id,
                    account_id=account.id,
                    file_name="legacy-unlinked.pdf",
                    file_hash=str(uuid4()),
                    page_number=1,
                    extracted_text="Unlinked legacy PDF text.",
                    injection_flag=False,
                    is_usable=True,
                )
            )
            for file_name in ("approved-one.pdf", "approved-two.pdf"):
                upload_id, crosswalk_id, page_id = _create_crosswalk_pdf_text(
                    db,
                    mapping_account_id=account.id,
                    review_status="APPROVED",
                    file_name=file_name,
                )
                upload_ids.append(upload_id)
                crosswalk_ids.append(crosswalk_id)
                expected_page_ids.add(page_id)

            excluded_cases = (
                ("PENDING", True, False, account.id, account.id),
                ("REJECTED", True, False, account.id, account.id),
                ("APPROVED", False, False, account.id, account.id),
                ("APPROVED", True, True, account.id, account.id),
                ("APPROVED", True, False, other_account.id, account.id),
                ("APPROVED", True, False, account.id, other_account.id),
            )
            for index, (
                review_status,
                usable,
                injection_flag,
                mapping_account_id,
                text_account_id,
            ) in enumerate(excluded_cases):
                upload_id, crosswalk_id, _ = _create_crosswalk_pdf_text(
                    db,
                    mapping_account_id=mapping_account_id,
                    review_status=review_status,
                    file_name=f"excluded-{index}.pdf",
                    usable=usable,
                    injection_flag=injection_flag,
                    text_account_id=text_account_id,
                )
                upload_ids.append(upload_id)
                crosswalk_ids.append(crosswalk_id)

            briefing = generate_briefing(
                db,
                account=account,
                site_id=None,
                user_id=ADMIN_USER_ID,
            )
            briefing_id = briefing.id
            pdf_citations = (
                db.query(Citation)
                .filter(
                    Citation.briefing_id == briefing.id,
                    Citation.source_type == "PDF",
                )
                .all()
            )
            assert {citation.pdf_text_id for citation in pdf_citations} == expected_page_ids
            assert set(briefing.sections) == {
                "account_and_site",
                "contacts_and_roles",
                "recent_interactions",
                "commercial_facts",
                "service_issues",
                "suggested_questions_and_gaps",
            }
        finally:
            if briefing_id is not None:
                db.query(Citation).filter_by(briefing_id=briefing_id).delete()
                db.query(Briefing).filter_by(id=briefing_id).delete()
            if upload_ids:
                db.query(PdfText).filter(
                    PdfText.crosswalk_source_pdf_id.in_(upload_ids)
                ).delete()
            db.query(PdfText).filter_by(id=legacy_page_id).delete()
            if crosswalk_ids:
                db.query(Crosswalk).filter(Crosswalk.id.in_(crosswalk_ids)).delete()
            if upload_ids:
                db.query(CrosswalkSourcePdf).filter(
                    CrosswalkSourcePdf.id.in_(upload_ids)
                ).delete()
            db.delete(other_account)
            db.delete(account)
            db.commit()


def test_briefing_reports_when_no_approved_pdf_text_is_available() -> None:
    with SessionLocal() as db:
        account = _create_account(db, f"No PDF source {uuid4()}")
        briefing_id = None
        try:
            briefing = generate_briefing(
                db,
                account=account,
                site_id=None,
                user_id=ADMIN_USER_ID,
            )
            briefing_id = briefing.id
            assert len(briefing.sections) == 6
            assert "No usable text from an approved Crosswalk PDF is available." in (
                briefing.sections["account_and_site"]["content"]
            )
            assert (
                db.query(Citation)
                .filter_by(briefing_id=briefing.id, source_type="PDF")
                .count()
                == 0
            )
        finally:
            if briefing_id is not None:
                db.query(Citation).filter_by(briefing_id=briefing_id).delete()
                db.query(Briefing).filter_by(id=briefing_id).delete()
            db.delete(account)
            db.commit()
