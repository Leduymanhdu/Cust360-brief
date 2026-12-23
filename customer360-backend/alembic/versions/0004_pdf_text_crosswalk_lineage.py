"""Link extracted PDF pages to their Crosswalk source upload.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-23

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "pdf_text",
        sa.Column("crosswalk_source_pdf_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_pdf_text_crosswalk_source_pdf",
        "pdf_text",
        "crosswalk_source_pdfs",
        ["crosswalk_source_pdf_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index(
        "idx_pdf_text_crosswalk_source_pdf",
        "pdf_text",
        ["crosswalk_source_pdf_id"],
    )


def downgrade() -> None:
    op.drop_index("idx_pdf_text_crosswalk_source_pdf", table_name="pdf_text")
    op.drop_constraint(
        "fk_pdf_text_crosswalk_source_pdf",
        "pdf_text",
        type_="foreignkey",
    )
    op.drop_column("pdf_text", "crosswalk_source_pdf_id")
