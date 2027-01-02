"""ORM entities for the authentication and account-scope tables in Alembic."""

import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    CHAR,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    Numeric,
    String,
    Text,
    Index,
    UniqueConstraint,
    Uuid,
    text as sql_text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    """A system user with a stored password hash and role."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(30), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    failed_login_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, onupdate=_now, nullable=False
    )

    account_accesses: Mapped[list["UserAccountAccess"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    mapped_crosswalks: Mapped[list["Crosswalk"]] = relationship(
        back_populates="mapped_by_user",
        foreign_keys="Crosswalk.mapped_by",
    )
    reviewed_crosswalks: Mapped[list["Crosswalk"]] = relationship(
        back_populates="reviewed_by_user",
        foreign_keys="Crosswalk.reviewed_by",
    )


class Account(Base):
    """A customer account to which a user may be granted access."""

    __tablename__ = "accounts"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    legal_name: Mapped[str] = mapped_column(String(500), nullable=False)
    tax_code: Mapped[str | None] = mapped_column(String(100), unique=True)
    industry: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, onupdate=_now, nullable=False
    )

    sites: Mapped[list["Site"]] = relationship(back_populates="account")
    user_accesses: Mapped[list["UserAccountAccess"]] = relationship(back_populates="account")
    crosswalk_mappings: Mapped[list["Crosswalk"]] = relationship(back_populates="account")


class Site(Base):
    """A site belonging to a customer account."""

    __tablename__ = "sites"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False
    )
    site_name: Mapped[str] = mapped_column(String(255), nullable=False)
    address: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)

    account: Mapped[Account] = relationship(back_populates="sites")


class UserAccountAccess(Base):
    """Database mapping that grants one user access to one account."""

    __tablename__ = "user_account_access"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True
    )
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)

    user: Mapped[User] = relationship(back_populates="account_accesses")
    account: Mapped[Account] = relationship(back_populates="user_accesses")


class Crosswalk(Base):
    """Source identity mapping with provenance and review metadata."""

    __tablename__ = "crosswalk"
    __table_args__ = (
        UniqueConstraint("source_system", "source_account_id", name="uq_crosswalk_source"),
        UniqueConstraint("source_pdf_upload_id", name="uq_crosswalk_pdf_upload"),
        CheckConstraint(
            "review_status IN ('PENDING', 'APPROVED', 'REJECTED')",
            name="ck_crosswalk_review_status",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_system: Mapped[str] = mapped_column(String(100), nullable=False)
    source_account_id: Mapped[str] = mapped_column(String(255), nullable=False)
    source_account_name: Mapped[str | None] = mapped_column(String(500))
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False
    )
    mapped_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT")
    )
    source_pdf_upload_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("crosswalk_source_pdfs.id", ondelete="RESTRICT")
    )
    source_pdf_name: Mapped[str | None] = mapped_column(String(500))
    source_pdf_path: Mapped[str | None] = mapped_column(String(1000))
    review_status: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False)
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)

    account: Mapped["Account"] = relationship(back_populates="crosswalk_mappings")
    mapped_by_user: Mapped["User | None"] = relationship(
        back_populates="mapped_crosswalks",
        foreign_keys=[mapped_by],
    )
    reviewed_by_user: Mapped["User | None"] = relationship(
        back_populates="reviewed_crosswalks",
        foreign_keys=[reviewed_by],
    )
    source_pdf: Mapped["CrosswalkSourcePdf | None"] = relationship(
        foreign_keys=[source_pdf_upload_id],
    )


class CrosswalkSourcePdf(Base):
    """Validated source PDF uploaded for a Crosswalk mapping."""

    __tablename__ = "crosswalk_source_pdfs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    uploaded_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    file_name: Mapped[str] = mapped_column(String(500), nullable=False)
    storage_path: Mapped[str] = mapped_column(String(1000), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)


class ImportJob(Base):
    """Persisted upload metadata and security-validation outcome."""

    __tablename__ = "import_jobs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    uploaded_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    file_kind: Mapped[str] = mapped_column(String(10), nullable=False)
    file_name: Mapped[str] = mapped_column(String(500), nullable=False)
    content_type: Mapped[str] = mapped_column(String(150), nullable=False)
    storage_path: Mapped[str] = mapped_column(String(1000), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    checksum_sha256: Mapped[str] = mapped_column(CHAR(64), nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False)
    records_received: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    warnings: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, onupdate=_now, nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class FactExtractionRun(Base):
    """One provider run over eligible pages of an approved Crosswalk PDF."""

    __tablename__ = "fact_extraction_runs"
    __table_args__ = (
        UniqueConstraint("id", "account_id", name="uq_fact_extraction_run_id_account"),
        CheckConstraint(
            "status IN ('QUEUED', 'RUNNING', 'COMPLETED', 'PARTIAL_FAILED', 'FAILED')",
            name="ck_fact_extraction_run_status",
        ),
        CheckConstraint(
            "pages_total >= 0 AND pages_processed >= 0 AND facts_created >= 0",
            name="ck_fact_extraction_run_counts_nonnegative",
        ),
        Index(
            "uq_fact_extraction_run_idempotency",
            "idempotency_key",
            unique=True,
            postgresql_where=sql_text("idempotency_key IS NOT NULL"),
        ),
        Index(
            "idx_fact_extraction_runs_account_status_created",
            "account_id",
            "status",
            "created_at",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False
    )
    crosswalk_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("crosswalk.id", ondelete="RESTRICT"), nullable=False
    )
    source_pdf_upload_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("crosswalk_source_pdfs.id", ondelete="RESTRICT"), nullable=False
    )
    file_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    contract_version: Mapped[str] = mapped_column(String(20), default="1.0", nullable=False)
    provider: Mapped[str] = mapped_column(String(50), nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    prompt_version: Mapped[str] = mapped_column(String(50), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="QUEUED", nullable=False)
    pages_total: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    pages_processed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    facts_created: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    idempotency_key: Mapped[str | None] = mapped_column(String(128))
    error_code: Mapped[str | None] = mapped_column(String(100))
    error_message: Mapped[str | None] = mapped_column(Text)
    requested_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    facts: Mapped[list["ExtractedFact"]] = relationship(
        back_populates="run",
        foreign_keys="[ExtractedFact.run_id, ExtractedFact.account_id]",
        passive_deletes="all",
    )


class ExtractedFact(Base):
    """A proposed structured fact with immutable source lineage and review state."""

    __tablename__ = "extracted_facts"
    __table_args__ = (
        UniqueConstraint("run_id", "pdf_text_id", "fact_index", name="uq_extracted_fact_run_page_index"),
        ForeignKeyConstraint(
            ["run_id", "account_id"],
            ["fact_extraction_runs.id", "fact_extraction_runs.account_id"],
            name="fk_extracted_fact_run_account",
            ondelete="CASCADE",
        ),
        CheckConstraint(
            "section_key IN ('account_and_site', 'contacts_and_roles', 'recent_interactions', 'commercial_facts', 'service_issues')",
            name="ck_extracted_fact_section_key",
        ),
        CheckConstraint(
            "(section_key = 'account_and_site' AND fact_type IN ('account_profile', 'site')) OR "
            "(section_key = 'contacts_and_roles' AND fact_type = 'contact') OR "
            "(section_key = 'recent_interactions' AND fact_type = 'interaction') OR "
            "(section_key = 'commercial_facts' AND fact_type = 'commercial_document') OR "
            "(section_key = 'service_issues' AND fact_type = 'service_issue')",
            name="ck_extracted_fact_section_type_pair",
        ),
        CheckConstraint(
            "review_status IN ('PENDING', 'APPROVED', 'REJECTED')",
            name="ck_extracted_fact_review_status",
        ),
        CheckConstraint("page_number > 0 AND fact_index >= 0", name="ck_extracted_fact_page_index"),
        CheckConstraint("confidence >= 0 AND confidence <= 1", name="ck_extracted_fact_confidence"),
        CheckConstraint("length(trim(evidence_quote)) > 0", name="ck_extracted_fact_quote_nonempty"),
        Index("idx_extracted_facts_review_queue", "review_status", "account_id", "created_at"),
        Index("idx_extracted_facts_run", "run_id"),
        Index("idx_extracted_facts_pdf_page", "pdf_text_id", "page_number"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False
    )
    crosswalk_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("crosswalk.id", ondelete="RESTRICT"), nullable=False
    )
    source_pdf_upload_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("crosswalk_source_pdfs.id", ondelete="RESTRICT"), nullable=False
    )
    pdf_text_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("pdf_text.id", ondelete="RESTRICT"), nullable=False
    )
    page_number: Mapped[int] = mapped_column(Integer, nullable=False)
    fact_index: Mapped[int] = mapped_column(Integer, nullable=False)
    section_key: Mapped[str] = mapped_column(String(50), nullable=False)
    fact_type: Mapped[str] = mapped_column(String(50), nullable=False)
    value: Mapped[dict] = mapped_column(JSONB, nullable=False)
    normalized_value: Mapped[dict | None] = mapped_column(JSONB)
    reviewed_value: Mapped[dict | None] = mapped_column(JSONB)
    evidence_quote: Mapped[str] = mapped_column(Text, nullable=False)
    confidence: Mapped[Decimal] = mapped_column(Numeric(4, 3), nullable=False)
    review_status: Mapped[str] = mapped_column(String(20), default="PENDING", nullable=False)
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, onupdate=_now, nullable=False
    )

    run: Mapped["FactExtractionRun"] = relationship(
        back_populates="facts",
        foreign_keys=[run_id, account_id],
    )
    review_events: Mapped[list["FactReviewEvent"]] = relationship(
        back_populates="fact",
        foreign_keys="FactReviewEvent.fact_id",
        passive_deletes="all",
    )


class FactReviewEvent(Base):
    """Append-only audit event for a reviewer decision or correction."""

    __tablename__ = "fact_review_events"
    __table_args__ = (
        CheckConstraint(
            "action IN ('APPROVE', 'REJECT', 'EDIT_AND_APPROVE')",
            name="ck_fact_review_event_action",
        ),
        CheckConstraint(
            "action = 'APPROVE' OR length(trim(coalesce(reason, ''))) > 0",
            name="ck_fact_review_event_reason_required",
        ),
        Index("idx_fact_review_events_fact_created", "fact_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    fact_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("extracted_facts.id", ondelete="RESTRICT"), nullable=False
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    action: Mapped[str] = mapped_column(String(30), nullable=False)
    previous_value: Mapped[dict | None] = mapped_column(JSONB)
    new_value: Mapped[dict | None] = mapped_column(JSONB)
    reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)

    fact: Mapped["ExtractedFact"] = relationship(
        back_populates="review_events",
        foreign_keys=[fact_id],
    )


class CommercialRecord(Base):
    """Commercial fact imported from a reviewed source system."""

    __tablename__ = "commercial_records"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("accounts.id"), nullable=False)
    source_system: Mapped[str] = mapped_column(String(100), nullable=False)
    source_record_id: Mapped[str] = mapped_column(String(255), nullable=False)
    record_type: Mapped[str] = mapped_column(String(30), nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    currency: Mapped[str] = mapped_column(CHAR(3), nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(20, 2), nullable=False)
    record_date: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)


class PdfText(Base):
    """Extracted, security-screened PDF page text linked to an account and upload."""

    __tablename__ = "pdf_text"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("accounts.id"), nullable=False)
    crosswalk_source_pdf_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("crosswalk_source_pdfs.id", ondelete="RESTRICT"),
    )
    file_name: Mapped[str] = mapped_column(String(500), nullable=False)
    file_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    page_number: Mapped[int | None] = mapped_column(Integer)
    extracted_text: Mapped[str | None] = mapped_column(Text)
    injection_flag: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_usable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    extracted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)


class Briefing(Base):
    """Persisted generated account briefing."""

    __tablename__ = "briefings"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("accounts.id"), nullable=False)
    site_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("sites.id"))
    generated_by: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False)
    briefing_status: Mapped[str] = mapped_column(String(30), default="GENERATING", nullable=False)
    sections: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    is_stale: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    validation_status: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Citation(Base):
    """Source citation attached to a persisted briefing."""

    __tablename__ = "citations"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    briefing_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("briefings.id", ondelete="CASCADE"), nullable=False)
    citation_number: Mapped[int] = mapped_column(Integer, nullable=False)
    claim_text: Mapped[str] = mapped_column(Text, nullable=False)
    source_type: Mapped[str] = mapped_column(String(20), nullable=False)
    pdf_text_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("pdf_text.id"))
    commercial_record_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("commercial_records.id"))
    source_excerpt: Mapped[str | None] = mapped_column(Text)
    validation_status: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)
