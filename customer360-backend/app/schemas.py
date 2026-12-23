"""Public request and response models used by the Customer 360 API."""

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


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
    REVIEWER = "REVIEWER"


class CrosswalkReviewStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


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


class RegisterRequest(APIModel):
    email: EmailStr = Field(examples=["new.user@songnhat.com.vn"])
    password: str = Field(
        min_length=8,
        max_length=128,
        description="At least 8 characters, containing both letters and digits.",
        examples=["SecurePass123!"],
    )
    full_name: str = Field(min_length=1, max_length=255, examples=["Nguyen Van B"])

    @field_validator("full_name")
    @classmethod
    def _clean_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("full_name must not be blank")
        return cleaned

    @field_validator("password")
    @classmethod
    def _check_password_strength(cls, value: str) -> str:
        if not any(char.isalpha() for char in value) or not any(char.isdigit() for char in value):
            raise ValueError("password must contain at least one letter and one digit")
        return value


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
    source_name: str = Field(
        description="File name for PDF sources, source system name for commercial records."
    )
    page_number: int | None = None
    source_excerpt: str | None = None
    validation_status: Literal["PENDING", "VALID", "INVALID", "REJECTED"]


class BriefingCitationsResponse(APIModel):
    briefing_id: UUID
    citations: list[CitationItem]


class EvidenceSourceType(str, Enum):
    PDF = "PDF"
    COMMERCIAL = "COMMERCIAL"


class EvidenceItem(APIModel):
    id: UUID = Field(description="Identifier of the underlying source record.")
    source_type: Literal["PDF", "COMMERCIAL"]
    source_name: str = Field(
        description="File name for PDF evidence, source system name for commercial records."
    )
    source_id: str = Field(
        description="Stable source identifier (file hash for PDF, source record ID for commercial)."
    )
    page_number: int | None = Field(default=None, description="PDF page number; null for commercial rows.")
    source_date: date | None = Field(default=None, description="Commercial record date; null for PDF rows.")
    excerpt: str | None = Field(default=None, description="PDF text or a commercial record summary.")
    record_type: str | None = None
    status: str | None = None
    currency: str | None = None
    total_amount: Decimal | None = None
    crosswalk_status: CrosswalkReviewStatus | None = Field(
        default=None,
        description="Approved Crosswalk review status backing PDF evidence.",
    )


class EvidenceListResponse(APIModel):
    account_id: UUID
    items: list[EvidenceItem]
    total: int = Field(ge=0, description="Total eligible evidence rows before pagination.")
    page: int = Field(ge=1)
    page_size: int = Field(ge=1)
    has_more: bool = Field(description="True when more evidence rows exist after this page.")


class ImportFileKind(str, Enum):
    CSV = "CSV"
    PDF = "PDF"


class ImportJobStatus(str, Enum):
    PENDING = "PENDING"
    PROCESSING = "PROCESSING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class ImportedFileMetadata(APIModel):
    file_name: str = Field(description="Original file name supplied by the client.")
    kind: ImportFileKind
    content_type: str
    size_bytes: int = Field(ge=0, description="Stored file size in bytes.")
    checksum_sha256: str = Field(description="SHA-256 of the stored file content.")
    storage_path: str = Field(
        description="Path relative to the configured upload directory."
    )


class ImportJobResponse(APIModel):
    job_id: UUID
    status: Literal["PROCESSING", "FAILED"]
    decision: Literal["ACCEPT", "REJECT"]
    import_status: str
    records_received: int = Field(ge=0)
    security_results: dict[str, dict[str, Any]]
    rejection_reason: str | None = None
    message: str


class CrosswalkPdfPreviewResponse(APIModel):
    file_name: str
    status: Literal[
        "READY_FOR_REVIEW",
        "REJECTED",
        "NEEDS_OCR",
        "EXTRACTION_FAILED",
    ]
    security_results: dict[str, dict[str, Any]]
    suggested_source_account_id: str | None = None
    suggested_source_account_name: str | None = None
    preview_text: str | None = None
    rejection_reason: str | None = None


class CrosswalkCreateRequest(APIModel):
    source_system: str = Field(min_length=1, max_length=100)
    source_account_id: str = Field(min_length=1, max_length=255)
    source_account_name: str | None = Field(default=None, max_length=500)
    account_id: UUID
    source_pdf_name: str | None = Field(default=None, max_length=500)
    source_pdf_path: str | None = Field(default=None, max_length=1000)


class CrosswalkReviewRequest(APIModel):
    review_status: Literal["APPROVED", "REJECTED"]


class CrosswalkResponse(APIModel):
    id: UUID
    source_system: str
    source_account_id: str
    source_account_name: str | None = None
    account_id: UUID
    mapped_by: UUID | None = None
    source_pdf_name: str | None = None
    source_pdf_path: str | None = None
    review_status: CrosswalkReviewStatus
    reviewed_by: UUID | None = None
    created_at: datetime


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
