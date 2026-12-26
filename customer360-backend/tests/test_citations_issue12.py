"""
Issue 12 — Hoàn thiện Citation và kiểm thử truy vết.

Acceptance Criteria:
  AC1: Citation PDF có loại nguồn, ID bản ghi PDF text, tên file, số trang,
       đoạn trích và trạng thái kiểm tra.
  AC2: Citation chỉ thuộc đúng Briefing/Account và API kiểm tra quyền.
  AC3: Giao diện hiển thị Citation rõ ràng; nút số Citation mở/đưa người dùng
       tới nguồn tương ứng. (Frontend component — verified via schema shape)
  AC4: Nguồn chưa approve, không usable hoặc thuộc Account khác không tạo Citation.
  AC5: Account không có nguồn phù hợp trả danh sách Citation rỗng đúng schema.
  AC6: Kiểm thử với một PDF nhiều trang, hai PDF cùng Account, trường hợp không có PDF.
  AC7: Nếu cần truy vết bằng file_hash hoặc crosswalk_id — bổ sung các trường đó
       vào contract và response.

Tests run against SQLite in-memory — no live PostgreSQL required.
"""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

import pytest

from tests.conftest import (
    ACCOUNT_ABC_ID,
    ACCOUNT_EMPTY_ID,
    ACCOUNT_OTHER_ID,
    ADMIN_USER_ID,
    COMMERCIAL_VALID_ID,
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
from app.models import Crosswalk, CrosswalkSourcePdf, PdfText
from app.schemas import CitationItem


# ── helpers ──────────────────────────────────────────────────────────────────

def _get_citations(client, briefing_id: str, headers: dict) -> list[dict]:
    resp = client.get(f"/api/v1/briefings/{briefing_id}/citations", headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()["citations"]


# ═══════════════════════════════════════════════════════════════════════════════
# AC1 — Full PDF source trace (same as Issue 11, confirmed still working)
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC1SourceTraceFields:
    """AC1: Citation PDF có loại nguồn, ID, tên file, số trang, đoạn trích, trạng thái."""

    def test_pdf_citation_carries_all_trace_fields(self, client, db):
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        for c in _get_citations(client, bid, sales_headers()):
            if c["source_type"] == "PDF":
                assert c["source_id"]
                assert c["source_name"]
                assert c["page_number"] is not None
                assert c["source_excerpt"]
                assert c["validation_status"] in ("PENDING", "VALID", "INVALID", "REJECTED")

    def test_commercial_citation_has_no_page_number(self, client, db):
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        for c in _get_citations(client, bid, sales_headers()):
            if c["source_type"] == "COMMERCIAL":
                assert c["page_number"] is None


# ═══════════════════════════════════════════════════════════════════════════════
# AC2 — Briefing / Account scope (confirmed still working)
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC2ScopeAndAuth:
    """AC2: Citation chỉ thuộc đúng Briefing/Account; API kiểm tra quyền."""

    def test_response_briefing_id_matches(self, client, db):
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        resp = client.get(f"/api/v1/briefings/{bid}/citations", headers=sales_headers())
        assert resp.json()["briefing_id"] == bid

    def test_out_of_scope_account_returns_403(self, client, db):
        admin_bid = generate_briefing(client, ACCOUNT_OTHER_ID, None, admin_headers())
        resp = client.get(f"/api/v1/briefings/{admin_bid}/citations", headers=sales_headers())
        assert resp.status_code == 403

    def test_missing_token_returns_401(self, client, db):
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        assert client.get(f"/api/v1/briefings/{bid}/citations").status_code == 401

    def test_nonexistent_briefing_returns_404(self, client, db):
        fake = "ffffffff-ffff-4fff-bfff-ffffffffffff"
        assert client.get(f"/api/v1/briefings/{fake}/citations", headers=sales_headers()).status_code == 404


# ═══════════════════════════════════════════════════════════════════════════════
# AC3 — Frontend contract: schema shape enables badge rendering
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC3FrontendContract:
    """
    AC3: Giao diện hiển thị Citation rõ ràng; nút số Citation dẫn tới nguồn tương ứng.
    Verified via API contract — citation_number >= 1 and all display fields present.
    """

    def test_citation_number_enables_badge_link(self, client, db):
        """citation_number >= 1 so frontend can render [N] badge and anchor to #citation-N."""
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        for c in _get_citations(client, bid, sales_headers()):
            assert c["citation_number"] >= 1

    def test_all_display_fields_present_for_frontend(self, client, db):
        """All fields needed for CitationBadge tooltip are present."""
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        required_keys = {"citation_number", "claim_text", "source_type",
                         "source_id", "source_name", "validation_status"}
        for c in _get_citations(client, bid, sales_headers()):
            assert required_keys.issubset(c.keys()), f"Missing keys in citation: {c}"

    def test_section_numbers_link_to_citation_entries(self, client, db):
        """
        Each citation number referenced in a briefing section must resolve
        to a CitationItem in the citations list — the link the badge uses.
        """
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        sections = client.get(f"/api/v1/briefings/{bid}", headers=sales_headers()).json()["sections"]
        cit_numbers = {c["citation_number"] for c in _get_citations(client, bid, sales_headers())}
        for sec_key, sec in sections.items():
            for num in sec.get("citations", []):
                assert num in cit_numbers, f"Section '{sec_key}' ref #{num} not in citations list"


# ═══════════════════════════════════════════════════════════════════════════════
# AC4 — Unapproved / non-usable / wrong-account sources excluded
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC4InvalidSourcesExcluded:
    """
    AC4: Nguồn chưa approve (injection_flag=True), không usable (is_usable=False)
         hoặc thuộc Account khác không tạo Citation.
    """

    def test_injection_flagged_pdf_excluded(self, client, db):
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        cited_ids = {c["source_id"] for c in _get_citations(client, bid, sales_headers())}
        assert str(PDF_INJECTION_ID) not in cited_ids

    def test_not_usable_pdf_excluded(self, client, db):
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        cited_ids = {c["source_id"] for c in _get_citations(client, bid, sales_headers())}
        assert str(PDF_NOT_USABLE_ID) not in cited_ids

    def test_wrong_account_pdf_excluded(self, client, db):
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        cited_ids = {c["source_id"] for c in _get_citations(client, bid, sales_headers())}
        assert str(PDF_WRONG_ACC_ID) not in cited_ids

    def test_only_valid_sources_appear(self, client, db):
        """Exactly 3 valid sources → exactly 3 citations."""
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        cits = _get_citations(client, bid, sales_headers())
        assert len(cits) == 3


# ═══════════════════════════════════════════════════════════════════════════════
# AC5 — Empty list schema when no eligible sources
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC5EmptyListSchema:
    """AC5: Account không có nguồn phù hợp trả danh sách Citation rỗng đúng schema."""

    def test_no_sources_returns_empty_citations(self, client, db):
        bid = generate_briefing(client, ACCOUNT_EMPTY_ID, None, admin_headers())
        resp = client.get(f"/api/v1/briefings/{bid}/citations", headers=admin_headers())
        assert resp.status_code == 200
        body = resp.json()
        assert body["citations"] == []
        assert set(body.keys()) == {"briefing_id", "citations"}

    def test_empty_response_briefing_id_correct(self, client, db):
        bid = generate_briefing(client, ACCOUNT_EMPTY_ID, None, admin_headers())
        resp = client.get(f"/api/v1/briefings/{bid}/citations", headers=admin_headers())
        assert resp.json()["briefing_id"] == bid


# ═══════════════════════════════════════════════════════════════════════════════
# AC6 — Multi-scenario: one PDF many pages, two PDFs same account, no PDF
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC6MultiScenario:
    """
    AC6: Kiểm thử với:
      - Một PDF nhiều trang (pages 2 & 3 of ABC_overview.pdf)
      - Hai PDF cùng Account (same file, different pages)
      - Trường hợp không có PDF (ACCOUNT_EMPTY_ID)
    """

    def test_one_pdf_multiple_pages_produces_citation_per_page(self, client, db):
        """Single file 'ABC_overview.pdf' has 2 valid pages → 2 PDF citations."""
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        pdf_cits = [c for c in _get_citations(client, bid, sales_headers()) if c["source_type"] == "PDF"]
        assert len(pdf_cits) == 2
        pages = {c["page_number"] for c in pdf_cits}
        assert pages == {2, 3}

    def test_two_pdf_pages_same_account_both_appear(self, client, db):
        """Both pages belong to the same account — both must be cited."""
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        cited_ids = {c["source_id"] for c in _get_citations(client, bid, sales_headers())}
        assert str(PDF_VALID_P2_ID) in cited_ids
        assert str(PDF_VALID_P3_ID) in cited_ids

    def test_account_with_no_pdf_returns_empty_pdf_citations(self, client, db):
        """ACCOUNT_EMPTY_ID has no PdfText records → no PDF citations."""
        bid = generate_briefing(client, ACCOUNT_EMPTY_ID, None, admin_headers())
        pdf_cits = [c for c in _get_citations(client, bid, admin_headers()) if c["source_type"] == "PDF"]
        assert pdf_cits == []

    def test_citation_numbers_sequential_across_pdf_and_commercial(self, client, db):
        """COMMERCIAL comes first (by date desc), then PDF — numbers must be 1,2,3."""
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        nums = sorted(c["citation_number"] for c in _get_citations(client, bid, sales_headers()))
        assert nums == list(range(1, len(nums) + 1))

    def test_pdf_pages_have_distinct_source_ids(self, client, db):
        """Different pages → different pdf_text rows → different source_id."""
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        pdf_source_ids = [c["source_id"] for c in _get_citations(client, bid, sales_headers()) if c["source_type"] == "PDF"]
        assert len(pdf_source_ids) == len(set(pdf_source_ids)), "Each PDF page must have a unique source_id"


# ═══════════════════════════════════════════════════════════════════════════════
# AC7 — file_hash and crosswalk_id in schema and response
# ═══════════════════════════════════════════════════════════════════════════════

class TestAC7TraceabilityFields:
    """
    AC7: Nếu cần truy vết bằng file_hash hoặc crosswalk_id,
         bổ sung các trường đó vào contract và response.
    """

    def test_citation_item_schema_has_file_hash_field(self):
        """CitationItem Pydantic schema must declare file_hash as optional."""
        fields = CitationItem.model_fields
        assert "file_hash" in fields, "CitationItem must have file_hash field"
        assert not fields["file_hash"].is_required(), "file_hash should be optional (nullable)"

    def test_citation_item_schema_has_crosswalk_id_field(self):
        """CitationItem Pydantic schema must declare crosswalk_id as optional."""
        fields = CitationItem.model_fields
        assert "crosswalk_id" in fields, "CitationItem must have crosswalk_id field"
        assert not fields["crosswalk_id"].is_required(), "crosswalk_id should be optional (nullable)"

    def test_pdf_citation_response_includes_file_hash(self, client, db):
        """API response for PDF citations must include file_hash key (may be null or string)."""
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        for c in _get_citations(client, bid, sales_headers()):
            if c["source_type"] == "PDF":
                assert "file_hash" in c, "file_hash must be present in PDF citation response"

    def test_pdf_citation_file_hash_matches_pdf_text_record(self, client, db):
        """file_hash in response must match the file_hash stored in PdfText."""
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        pdf_cits = [c for c in _get_citations(client, bid, sales_headers()) if c["source_type"] == "PDF"]
        assert pdf_cits, "Need at least one PDF citation"
        # Both pages of ABC_overview.pdf have file_hash="hash001"
        for c in pdf_cits:
            assert c["file_hash"] == "hash001", (
                f"Expected file_hash='hash001', got '{c['file_hash']}'"
            )

    def test_unlinked_pdf_does_not_create_citation(self, client, db):
        """
        PDF citations require an approved mapping through the upload ID.
        """
        unlinked_id = UUID("80000000-0000-4000-8000-000000000001")
        db.add(
            PdfText(
                id=unlinked_id,
                account_id=ACCOUNT_ABC_ID,
                file_name="unlinked.pdf",
                file_hash="unlinked-hash",
                page_number=1,
                extracted_text="Unlinked text must not be cited.",
                injection_flag=False,
                is_usable=True,
            )
        )
        db.flush()
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        cited_ids = {
            c["source_id"]
            for c in _get_citations(client, bid, sales_headers())
            if c["source_type"] == "PDF"
        }
        assert str(unlinked_id) not in cited_ids

    def test_pdf_citation_crosswalk_id_populated_when_approved_crosswalk_exists(self, client, db):
        """
        When an APPROVED Crosswalk links the upload ID,
        crosswalk_id must be populated in the citation response.
        """
        from uuid import uuid4
        upload_id = uuid4()
        crosswalk_id = uuid4()
        file_name = "approved-traceability.pdf"
        db.add(
            CrosswalkSourcePdf(
                id=upload_id,
                uploaded_by=ADMIN_USER_ID,
                file_name=file_name,
                storage_path=f"crosswalk/test/{upload_id}.pdf",
            )
        )
        db.add(Crosswalk(
            id=crosswalk_id,
            source_system="ERP",
            source_account_id="ERP-ABC-001",
            source_account_name="ABC Vietnam Ltd",
            account_id=ACCOUNT_ABC_ID,
            source_pdf_upload_id=upload_id,
            source_pdf_name=file_name,
            review_status="APPROVED",
        ))
        db.add(
            PdfText(
                id=uuid4(),
                account_id=ACCOUNT_ABC_ID,
                crosswalk_source_pdf_id=upload_id,
                file_name=file_name,
                file_hash="approved-traceability-hash",
                page_number=1,
                extracted_text="Approved traceability test text.",
                injection_flag=False,
                is_usable=True,
            )
        )
        db.flush()

        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        pdf_cits = [c for c in _get_citations(client, bid, sales_headers()) if c["source_type"] == "PDF"]
        assert pdf_cits
        # At least one PDF citation should have the crosswalk_id
        crosswalk_ids = {c["crosswalk_id"] for c in pdf_cits}
        assert str(crosswalk_id) in crosswalk_ids, (
            f"Expected crosswalk_id={crosswalk_id} in citations, got: {crosswalk_ids}"
        )

    def test_commercial_citation_has_null_file_hash_and_crosswalk_id(self, client, db):
        """COMMERCIAL citations don't have file_hash or crosswalk_id."""
        bid = generate_briefing(client, ACCOUNT_ABC_ID, SITE_ID, sales_headers())
        for c in _get_citations(client, bid, sales_headers()):
            if c["source_type"] == "COMMERCIAL":
                assert c.get("file_hash") is None
                assert c.get("crosswalk_id") is None
