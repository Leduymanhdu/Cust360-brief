"""
Issue 11 — Hoàn thiện Citation và khả năng truy vết nguồn.

Acceptance Criteria:
  AC1: Citation PDF trả loại nguồn, ID bản ghi PDF text, tên file, số trang, đoạn trích, trạng thái kiểm tra.
  AC2: Citation chỉ thuộc Briefing và Account tương ứng; API kiểm tra quyền truy cập Account.
  AC3: Citation không được tạo từ PDF có injection_flag=True, is_usable=False, hoặc thuộc Account khác.
  AC4: Số Citation trong sections dẫn tới Citation tương ứng; danh sách đủ tên file, trang, đoạn trích, trạng thái.
  AC5: Account không có nguồn phù hợp trả danh sách Citation rỗng theo schema.
  AC6: Kiểm thử với nhiều PDF, nhiều trang, Citation hợp lệ và nguồn không đủ điều kiện.

Tests run against SQLite in-memory — no live PostgreSQL required.
"""

from __future__ import annotations

from uuid import UUID

import pytest

from app.services.citation_validator import (
    validate_commercial_source,
    validate_pdf_source,
)
from tests.conftest import (
    ACCOUNT_ABC_ID,
    ACCOUNT_EMPTY_ID,
    ACCOUNT_OTHER_ID,
    COMMERCIAL_VALID_ID,
    COMMERCIAL_WRONG_ID,
    PDF_INJECTION_ID,
    PDF_NOT_USABLE_ID,
    PDF_VALID_P2_ID,
    PDF_VALID_P3_ID,
    PDF_WRONG_ACC_ID,
    SITE_ID,
    admin_headers,
    generate_briefing,
    sales_headers,
)


# ═══════════════════════════════════════════════════════════════════════════════
# AC1 — Full source trace fields
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC1CitationSourceFields:
    """AC1: Citation PDF/COMMERCIAL trả đủ loại nguồn, ID, tên file, trang, đoạn trích, trạng thái."""

    def test_pdf_citation_has_all_required_fields(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        assert resp.status_code == 200

        pdf_cits = [c for c in resp.json()["citations"] if c["source_type"] == "PDF"]
        assert pdf_cits, "Expected at least one PDF citation"

        for c in pdf_cits:
            assert c["citation_number"] >= 1,  "citation_number must be >= 1"
            assert c["claim_text"],            "claim_text must not be empty"
            assert c["source_type"] == "PDF",  "source_type must be PDF"
            assert c["source_id"],             "source_id (pdf_text_id) must be present"
            assert c["source_name"],           "source_name (file name) must be present"
            assert c["page_number"] is not None, "page_number must be present for PDF"
            assert c["source_excerpt"],        "source_excerpt must not be empty"
            assert c["validation_status"] in ("PENDING", "VALID", "INVALID", "REJECTED")

    def test_commercial_citation_has_all_required_fields(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        assert resp.status_code == 200

        comm_cits = [c for c in resp.json()["citations"] if c["source_type"] == "COMMERCIAL"]
        assert comm_cits, "Expected at least one COMMERCIAL citation"

        for c in comm_cits:
            assert c["citation_number"] >= 1
            assert c["claim_text"]
            assert c["source_id"]
            assert c["source_name"]    # source_system name
            assert c["source_excerpt"]
            assert c["validation_status"] == "VALID"

    def test_pdf_citation_references_correct_filename(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        pdf_cits = [c for c in resp.json()["citations"] if c["source_type"] == "PDF"]
        file_names = {c["source_name"] for c in pdf_cits}
        assert "ABC_overview.pdf" in file_names


# ═══════════════════════════════════════════════════════════════════════════════
# AC2 — Briefing & Account scope
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC2BriefingAccountScope:
    """AC2: Citation chỉ thuộc Briefing và Account tương ứng; API kiểm tra quyền."""

    def test_response_contains_correct_briefing_id(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        assert resp.status_code == 200
        assert resp.json()["briefing_id"] == briefing_id

    def test_sales_cannot_read_citations_for_out_of_scope_account(self, client, db):
        """Sales user has no access to ACCOUNT_OTHER_ID → should get 403."""
        admin_briefing_id = generate_briefing(client, ACCOUNT_OTHER_ID, None, admin_headers())
        resp = client.get(f"/api/v1/briefings/{admin_briefing_id}/citations", headers=sales_headers())
        assert resp.status_code == 403

    def test_unauthenticated_request_returns_401(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations")
        assert resp.status_code == 401

    def test_nonexistent_briefing_returns_404(self, client, db):
        fake = "ffffffff-ffff-4fff-bfff-ffffffffffff"
        resp = client.get(f"/api/v1/briefings/{fake}/citations", headers=sales_headers())
        assert resp.status_code == 404


# ═══════════════════════════════════════════════════════════════════════════════
# AC3 — Invalid sources excluded (unit tests via validator + integration)
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC3InvalidSourcesExcluded:
    """AC3: Không tạo citation từ PDF injection_flag=True, is_usable=False, hoặc thuộc account khác."""

    # -- unit: validator rejects injection-flagged PDF
    def test_validator_rejects_injection_flagged_pdf(self, db):
        result = validate_pdf_source(db, PDF_INJECTION_ID, ACCOUNT_ABC_ID)
        assert result.is_valid is False
        assert result.reason == "INJECTION_FLAGGED"

    # -- unit: validator rejects not-usable PDF
    def test_validator_rejects_not_usable_pdf(self, db):
        result = validate_pdf_source(db, PDF_NOT_USABLE_ID, ACCOUNT_ABC_ID)
        assert result.is_valid is False
        assert result.reason == "NOT_USABLE"

    # -- unit: validator rejects PDF belonging to another account
    def test_validator_rejects_wrong_account_pdf(self, db):
        result = validate_pdf_source(db, PDF_WRONG_ACC_ID, ACCOUNT_ABC_ID)
        assert result.is_valid is False
        assert result.reason == "WRONG_ACCOUNT"

    # -- unit: validator accepts valid PDF
    def test_validator_accepts_valid_pdf(self, db):
        result = validate_pdf_source(db, PDF_VALID_P3_ID, ACCOUNT_ABC_ID)
        assert result.is_valid is True
        assert result.reason == "OK"

    # -- unit: validator rejects commercial record of wrong account
    def test_validator_rejects_wrong_account_commercial(self, db):
        result = validate_commercial_source(db, COMMERCIAL_WRONG_ID, ACCOUNT_ABC_ID)
        assert result.is_valid is False
        assert result.reason == "WRONG_ACCOUNT"

    # -- unit: validator accepts valid commercial record
    def test_validator_accepts_valid_commercial(self, db):
        result = validate_commercial_source(db, COMMERCIAL_VALID_ID, ACCOUNT_ABC_ID)
        assert result.is_valid is True
        assert result.reason == "OK"

    # -- unit: missing PDF ID returns MISSING
    def test_validator_handles_missing_pdf_id(self, db):
        missing = UUID("eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee")
        result = validate_pdf_source(db, missing, ACCOUNT_ABC_ID)
        assert result.is_valid is False
        assert result.reason == "MISSING"

    # -- integration: invalid sources never appear in generated citations
    def test_invalid_sources_absent_from_generated_citations(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        assert resp.status_code == 200
        cited_ids = {c["source_id"] for c in resp.json()["citations"]}

        assert str(PDF_INJECTION_ID)   not in cited_ids, "injection PDF must not be cited"
        assert str(PDF_NOT_USABLE_ID)  not in cited_ids, "non-usable PDF must not be cited"
        assert str(PDF_WRONG_ACC_ID)   not in cited_ids, "wrong-account PDF must not be cited"
        assert str(COMMERCIAL_WRONG_ID) not in cited_ids, "wrong-account commercial must not be cited"


# ═══════════════════════════════════════════════════════════════════════════════
# AC4 — Section citation numbers resolve to list entries
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC4SectionNumbersResolveToCitations:
    """AC4: Số Citation trong sections dẫn tới Citation tương ứng; danh sách có đủ tên file, trang, trích, trạng thái."""

    def test_every_section_citation_number_exists_in_list(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        sections = client.get(f"/api/v1/briefings/{briefing_id}", headers=sales_headers()).json()["sections"]
        cit_list  = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers()).json()["citations"]

        numbers_in_list = {c["citation_number"] for c in cit_list}
        for section_key, section in sections.items():
            for num in section.get("citations", []):
                assert num in numbers_in_list, (
                    f"Section '{section_key}' references #{num} which is missing from the citations list"
                )

    def test_pdf_citations_in_list_have_display_fields(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        for c in resp.json()["citations"]:
            assert "source_name"      in c    # AC4: tên file
            assert "source_excerpt"   in c    # AC4: đoạn trích
            assert "validation_status" in c   # AC4: trạng thái
            if c["source_type"] == "PDF":
                assert c["page_number"] is not None  # AC4: số trang


# ═══════════════════════════════════════════════════════════════════════════════
# AC5 — Empty list when account has no eligible sources
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC5EmptyCitationList:
    """AC5: Account không có nguồn phù hợp trả danh sách Citation rỗng theo schema."""

    def test_account_without_sources_returns_empty_list(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_EMPTY_ID, None, admin_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=admin_headers())
        assert resp.status_code == 200
        body = resp.json()
        assert body["citations"] == []
        assert body["briefing_id"] == briefing_id

    def test_empty_response_has_correct_schema_shape(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_EMPTY_ID, None, admin_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=admin_headers())
        body = resp.json()
        # Exactly these two keys — no more, no less
        assert set(body.keys()) == {"briefing_id", "citations"}
        assert isinstance(body["citations"], list)


# ═══════════════════════════════════════════════════════════════════════════════
# AC6 — Multi-PDF, multi-page, mixed valid/invalid
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC6MultiPdfMultiPage:
    """AC6: Kiểm thử với nhiều PDF, nhiều trang, Citation hợp lệ và nguồn không đủ điều kiện."""

    def test_two_valid_pdf_pages_produce_separate_citations(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        pdf_cits = [c for c in resp.json()["citations"] if c["source_type"] == "PDF"]
        assert len(pdf_cits) >= 2, "Both valid PDF pages should produce citations"
        pages = {c["page_number"] for c in pdf_cits}
        assert 2 in pages and 3 in pages

    def test_citation_numbers_are_sequential_from_one(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        numbers = sorted(c["citation_number"] for c in resp.json()["citations"])
        assert numbers == list(range(1, len(numbers) + 1)), "Citation numbers must be 1, 2, 3, ..."

    def test_exactly_three_valid_sources_produce_three_citations(self, client, db):
        """
        Seeded: 2 valid PDFs + 1 valid commercial = 3 valid sources.
        3 invalid sources (injection, not-usable, wrong-account) must be excluded.
        """
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        citations = resp.json()["citations"]
        assert len(citations) == 3, f"Expected 3 citations, got {len(citations)}"

        source_ids = {c["source_id"] for c in citations}
        assert str(PDF_VALID_P3_ID)      in source_ids
        assert str(PDF_VALID_P2_ID)      in source_ids
        assert str(COMMERCIAL_VALID_ID)  in source_ids

    def test_all_citations_have_non_empty_source_excerpt(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        for c in resp.json()["citations"]:
            assert c["source_excerpt"], f"Citation #{c['citation_number']} has empty source_excerpt"

    def test_all_citations_have_valid_validation_status(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        allowed = {"PENDING", "VALID", "INVALID", "REJECTED"}
        for c in resp.json()["citations"]:
            assert c["validation_status"] in allowed

    def test_commercial_citation_has_no_page_number(self, client, db):
        briefing_id = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=sales_headers())
        comm = [c for c in resp.json()["citations"] if c["source_type"] == "COMMERCIAL"]
        for c in comm:
            # Commercial records have no page concept
            assert c.get("page_number") is None
