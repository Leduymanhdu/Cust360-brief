"""Persist validated Crosswalk PDF uploads and link them to mappings.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-15

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "crosswalk_source_pdfs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("uploaded_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("file_name", sa.String(500), nullable=False),
        sa.Column("storage_path", sa.String(1000), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_crosswalk_source_pdfs"),
        sa.ForeignKeyConstraint(
            ["uploaded_by"],
            ["users.id"],
            name="fk_crosswalk_source_pdfs_uploader",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("storage_path", name="uq_crosswalk_source_pdfs_storage_path"),
    )
    op.add_column(
        "crosswalk",
        sa.Column("source_pdf_upload_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_crosswalk_source_pdf_upload",
        "crosswalk",
        "crosswalk_source_pdfs",
        ["source_pdf_upload_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_unique_constraint(
        "uq_crosswalk_pdf_upload",
        "crosswalk",
        ["source_pdf_upload_id"],
    )


def downgrade() -> None:
    op.drop_constraint("uq_crosswalk_pdf_upload", "crosswalk", type_="unique")
    op.drop_constraint("fk_crosswalk_source_pdf_upload", "crosswalk", type_="foreignkey")
    op.drop_column("crosswalk", "source_pdf_upload_id")
    op.drop_table("crosswalk_source_pdfs")
