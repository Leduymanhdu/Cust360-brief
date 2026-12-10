"""Public request and response models used by the Customer 360 API."""

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class APIModel(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"examples": []},
    )


class ErrorResponse(APIModel):
    detail: str = Field(description="Human-readable error message.")
    code: str | None = Field(default=None, description="Stable application error code.")


class UserRole(str, Enum):
    ADMIN = "ADMIN"
    SALES = "SALES"
    SERVICE = "SERVICE"


class UserSummary(APIModel):
    id: UUID
    email: EmailStr
    role: UserRole
    full_name: str


class LoginRequest(APIModel):
    email: EmailStr = Field(examples=["sales@songnhat.com.vn"])
    password: str = Field(min_length=1, examples=["SecurePass123!"])


class LoginResponse(APIModel):
    access_token: str = Field(description="Signed JWT bearer access token.")
    token_type: Literal["Bearer"] = "Bearer"
    expires_in: int = Field(default=900, description="Access-token lifetime in seconds.")
    user: UserSummary


class AccountSummary(APIModel):
    id: UUID
    legal_name: str
    tax_code: str | None = None
    industry: str | None = None
    status: Literal["ACTIVE", "INACTIVE"] = "ACTIVE"
    match_status: Literal["EXACT", "AMBIGUOUS", "SINGLE"] = "SINGLE"


class AccountSearchResponse(APIModel):
    results: list[AccountSummary]
    requires_manual_selection: bool = Field(
        description="True when the user must choose among multiple matches."
    )


class BriefingGenerationRequest(APIModel):
    account_id: UUID
    site_id: UUID | None = Field(
        default=None,
        description="Optional site. Omit or send null to create a company-level briefing.",
    )


class BriefingAcceptedResponse(APIModel):
    briefing_id: UUID
    status: Literal["GENERATING", "COMPLETED"] = "COMPLETED"
    message: str = "Briefing generation started"


class BriefingStatus(str, Enum):
    GENERATING = "GENERATING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    BLOCKED = "BLOCKED"


class BriefingSection(APIModel):
    content: str
    citations: list[int] = Field(default_factory=list)


class BriefingSections(APIModel):
    account_and_site: BriefingSection
    contacts_and_roles: BriefingSection
    recent_interactions: BriefingSection
    commercial_facts: BriefingSection
    service_issues: BriefingSection
    suggested_questions_and_gaps: BriefingSection


class BriefingResponse(APIModel):
    briefing_id: UUID
    account_id: UUID
    site_id: UUID | None = None
    status: BriefingStatus
    is_stale: bool = False
    sections: BriefingSections
    validation_status: Literal["PENDING", "PASSED", "FAILED", "BLOCKED"]
    created_at: datetime
    completed_at: datetime | None = None


class CitationItem(APIModel):
    citation_number: int = Field(ge=1)
    claim_text: str
    source_type: Literal["PDF", "COMMERCIAL"]
    source_id: UUID
    page_number: int | None = None
    source_excerpt: str | None = None
    validation_status: Literal["PENDING", "VALID", "INVALID", "REJECTED"]


class BriefingCitationsResponse(APIModel):
    briefing_id: UUID
    citations: list[CitationItem]


class ImportJobResponse(APIModel):
    job_id: UUID
    status: Literal["PROCESSING", "FAILED"]
    decision: Literal["ACCEPT", "REJECT"]
    import_status: str
    records_received: int = Field(ge=0)
    security_results: dict[str, dict[str, Any]]
    rejection_reason: str | None = None
    message: str


class RevokeAccessRequest(APIModel):
    account_id: UUID
    reason: str = Field(min_length=1, max_length=500)


class RevokeAccessResponse(APIModel):
    user_id: UUID
    account_id: UUID
    revoked: bool
    cache_cleared: bool
    message: str


class CommercialFacts(APIModel):
    account_id: UUID
    currency: Literal["VND", "USD"]
    quotation_total: Decimal
    order_total: Decimal
    record_count: int = Field(ge=0)
    as_of: date


class EvidenceLineage(APIModel):
    evidence_id: UUID = Field(description="Identifier of the stored evidence row.")
    source_system: str | None = Field(
        default=None,
        description="Originating commercial system; null for PDF evidence.",
    )
    source_record_id: str | None = Field(
        default=None,
        description="Identifier of the record in its originating system.",
    )
    file_name: str | None = Field(default=None, description="Original PDF filename.")
    file_hash: str | None = Field(
        default=None,
        description="Persisted hash identifying the source PDF.",
    )
    page_number: int | None = Field(
        default=None,
        description="1-based PDF page number; null if page attribution is unavailable.",
    )


class CommercialEvidence(APIModel):
    evidence_id: UUID = Field(description="Identifier of this stored evidence row.")
    evidence_type: Literal["COMMERCIAL"] = "COMMERCIAL"
    account_id: UUID
    source_id: str = Field(
        description="Source-system record identifier; same value as source_record_id.",
    )
    source_system: str = Field(description="System that originated the commercial record.")
    source_record_id: str = Field(description="Record identifier in source_system.")
    record_type: Literal["QUOTATION", "ORDER"]
    status: str
    currency: Literal["VND", "USD"]
    amount: Decimal = Field(description="Total record amount, serialized as a decimal string.")
    record_date: date
    refresh_at: datetime = Field(
        description="Timestamp when this evidence row was stored, in ISO 8601 format.",
    )
    lineage: EvidenceLineage


class PdfEvidence(APIModel):
    evidence_id: UUID = Field(description="Identifier of this stored evidence row.")
    evidence_type: Literal["PDF"] = "PDF"
    account_id: UUID
    file_name: str
    file_hash: str = Field(
        description="Persisted hash of the source PDF; also returned as source_id.",
    )
    source_id: str = Field(description="Persisted hash identifying the source PDF.")
    page_number: int | None = None
    extracted_text: str | None = None
    source_date: date | None = Field(
        description="Source document date; null in v1 because it is not stored.",
    )
    refresh_at: datetime = Field(
        description="Timestamp when PDF text was extracted, in ISO 8601 format.",
    )
    is_usable: Literal[True] = True
    lineage: EvidenceLineage


class EvidencePagination(APIModel):
    limit: int = Field(ge=1, le=100, description="Page size requested; defaults to 50.")
    offset: int = Field(ge=0, description="Zero-based number of matching items to skip.")
    total: int = Field(ge=0, description="Total matching items before pagination.")
    has_more: bool = Field(description="Whether another page is available.")


class EvidenceListResponse(APIModel):
    account_id: UUID
    items: list[CommercialEvidence | PdfEvidence] = Field(
        description="Matching evidence records. Empty when this account has no evidence.",
    )
    pagination: EvidencePagination
