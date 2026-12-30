"""Add persisted PDF fact extraction and review history.

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-30

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID_PK = sa.text("gen_random_uuid()")
NOW = sa.text("NOW()")


def upgrade() -> None:
    op.create_table(
        "fact_extraction_runs",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=UUID_PK, nullable=False),
        sa.Column("account_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("crosswalk_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_pdf_upload_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("file_hash", sa.String(128), nullable=False),
        sa.Column("contract_version", sa.String(20), server_default=sa.text("'1.0'"), nullable=False),
        sa.Column("provider", sa.String(50), nullable=False),
        sa.Column("model", sa.String(100), nullable=False),
        sa.Column("prompt_version", sa.String(50), nullable=False),
        sa.Column("status", sa.String(20), server_default=sa.text("'QUEUED'"), nullable=False),
        sa.Column("pages_total", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("pages_processed", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("facts_created", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("idempotency_key", sa.String(128)),
        sa.Column("error_code", sa.String(100)),
        sa.Column("error_message", sa.Text()),
        sa.Column("requested_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.PrimaryKeyConstraint("id", name="pk_fact_extraction_runs"),
        sa.ForeignKeyConstraint(
            ["account_id"], ["accounts.id"], name="fk_extraction_run_account", ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["crosswalk_id"], ["crosswalk.id"], name="fk_extraction_run_crosswalk", ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["source_pdf_upload_id"],
            ["crosswalk_source_pdfs.id"],
            name="fk_extraction_run_source_pdf",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["requested_by"], ["users.id"], name="fk_extraction_run_requester", ondelete="RESTRICT"
        ),
        sa.CheckConstraint(
            "status IN ('QUEUED', 'RUNNING', 'COMPLETED', 'PARTIAL_FAILED', 'FAILED')",
            name="ck_fact_extraction_run_status",
        ),
        sa.CheckConstraint(
            "pages_total >= 0 AND pages_processed >= 0 AND facts_created >= 0",
            name="ck_fact_extraction_run_counts_nonnegative",
        ),
    )
    op.create_index(
        "uq_fact_extraction_run_idempotency",
        "fact_extraction_runs",
        ["idempotency_key"],
        unique=True,
        postgresql_where=sa.text("idempotency_key IS NOT NULL"),
    )
    op.create_index(
        "idx_fact_extraction_runs_account_status_created",
        "fact_extraction_runs",
        ["account_id", "status", "created_at"],
    )

    op.create_table(
        "extracted_facts",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=UUID_PK, nullable=False),
        sa.Column("run_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("account_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("crosswalk_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_pdf_upload_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("pdf_text_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("page_number", sa.Integer(), nullable=False),
        sa.Column("fact_index", sa.Integer(), nullable=False),
        sa.Column("section_key", sa.String(50), nullable=False),
        sa.Column("fact_type", sa.String(50), nullable=False),
        sa.Column("value", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("reviewed_value", postgresql.JSONB(astext_type=sa.Text())),
        sa.Column("evidence_quote", sa.Text(), nullable=False),
        sa.Column("confidence", sa.Numeric(4, 3), nullable=False),
        sa.Column("review_status", sa.String(20), server_default=sa.text("'PENDING'"), nullable=False),
        sa.Column("reviewed_by", postgresql.UUID(as_uuid=True)),
        sa.Column("reviewed_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_extracted_facts"),
        sa.UniqueConstraint("run_id", "pdf_text_id", "fact_index", name="uq_extracted_fact_run_page_index"),
        sa.ForeignKeyConstraint(["run_id"], ["fact_extraction_runs.id"], name="fk_extracted_fact_run", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], name="fk_extracted_fact_account", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["crosswalk_id"], ["crosswalk.id"], name="fk_extracted_fact_crosswalk", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["source_pdf_upload_id"], ["crosswalk_source_pdfs.id"],
            name="fk_extracted_fact_source_pdf", ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(["pdf_text_id"], ["pdf_text.id"], name="fk_extracted_fact_pdf_text", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["reviewed_by"], ["users.id"], name="fk_extracted_fact_reviewer", ondelete="SET NULL"),
        sa.CheckConstraint(
            "section_key IN ('account_and_site', 'contacts_and_roles', 'recent_interactions', 'commercial_facts', 'service_issues')",
            name="ck_extracted_fact_section_key",
        ),
        sa.CheckConstraint(
            "(section_key = 'account_and_site' AND fact_type IN ('account_profile', 'site')) OR "
            "(section_key = 'contacts_and_roles' AND fact_type = 'contact') OR "
            "(section_key = 'recent_interactions' AND fact_type = 'interaction') OR "
            "(section_key = 'commercial_facts' AND fact_type = 'commercial_document') OR "
            "(section_key = 'service_issues' AND fact_type = 'service_issue')",
            name="ck_extracted_fact_section_type_pair",
        ),
        sa.CheckConstraint(
            "review_status IN ('PENDING', 'APPROVED', 'REJECTED')",
            name="ck_extracted_fact_review_status",
        ),
        sa.CheckConstraint("page_number > 0 AND fact_index >= 0", name="ck_extracted_fact_page_index"),
        sa.CheckConstraint("confidence >= 0 AND confidence <= 1", name="ck_extracted_fact_confidence"),
        sa.CheckConstraint("length(trim(evidence_quote)) > 0", name="ck_extracted_fact_quote_nonempty"),
    )
    op.create_index(
        "idx_extracted_facts_review_queue",
        "extracted_facts",
        ["review_status", "account_id", "created_at"],
    )
    op.create_index("idx_extracted_facts_run", "extracted_facts", ["run_id"])
    op.create_index("idx_extracted_facts_pdf_page", "extracted_facts", ["pdf_text_id", "page_number"])

    op.create_table(
        "fact_review_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=UUID_PK, nullable=False),
        sa.Column("fact_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True)),
        sa.Column("action", sa.String(30), nullable=False),
        sa.Column("previous_value", postgresql.JSONB(astext_type=sa.Text())),
        sa.Column("new_value", postgresql.JSONB(astext_type=sa.Text())),
        sa.Column("reason", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_fact_review_events"),
        sa.ForeignKeyConstraint(
            ["fact_id"], ["extracted_facts.id"], name="fk_fact_review_event_fact", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"], ["users.id"], name="fk_fact_review_event_actor", ondelete="SET NULL"
        ),
        sa.CheckConstraint(
            "action IN ('APPROVE', 'REJECT', 'EDIT_AND_APPROVE')",
            name="ck_fact_review_event_action",
        ),
        sa.CheckConstraint(
            "action = 'APPROVE' OR length(trim(coalesce(reason, ''))) > 0",
            name="ck_fact_review_event_reason_required",
        ),
    )
    op.create_index(
        "idx_fact_review_events_fact_created",
        "fact_review_events",
        ["fact_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("idx_fact_review_events_fact_created", table_name="fact_review_events")
    op.drop_table("fact_review_events")

    op.drop_index("idx_extracted_facts_pdf_page", table_name="extracted_facts")
    op.drop_index("idx_extracted_facts_run", table_name="extracted_facts")
    op.drop_index("idx_extracted_facts_review_queue", table_name="extracted_facts")
    op.drop_table("extracted_facts")

    op.drop_index("idx_fact_extraction_runs_account_status_created", table_name="fact_extraction_runs")
    op.drop_index("uq_fact_extraction_run_idempotency", table_name="fact_extraction_runs")
    op.drop_table("fact_extraction_runs")
