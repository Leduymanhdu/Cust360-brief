"""Add Crosswalk provenance and reviewer role support.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-11

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _ensure_import_jobs() -> None:
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table("import_jobs"):
        op.create_table(
            "import_jobs",
            sa.Column(
                "id",
                postgresql.UUID(as_uuid=True),
                server_default=sa.text("gen_random_uuid()"),
                nullable=False,
            ),
            sa.Column("uploaded_by", postgresql.UUID(as_uuid=True), nullable=False),
            sa.Column("file_kind", sa.String(10), nullable=False),
            sa.Column("file_name", sa.String(500), nullable=False),
            sa.Column("content_type", sa.String(150), nullable=False),
            sa.Column("storage_path", sa.String(1000), nullable=False),
            sa.Column("size_bytes", sa.BigInteger(), nullable=False),
            sa.Column("checksum_sha256", sa.CHAR(64), nullable=False),
            sa.Column("status", sa.String(30), server_default=sa.text("'PENDING'"), nullable=False),
            sa.Column("records_received", sa.Integer(), server_default=sa.text("0"), nullable=False),
            sa.Column("warnings", postgresql.JSONB(), server_default=sa.text("'[]'::jsonb"), nullable=False),
            sa.Column("error_message", sa.Text()),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()")),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()")),
            sa.Column("completed_at", sa.DateTime(timezone=True)),
            sa.PrimaryKeyConstraint("id", name="pk_import_jobs"),
            sa.ForeignKeyConstraint(
                ["uploaded_by"],
                ["users.id"],
                name="fk_import_user",
                ondelete="RESTRICT",
            ),
            sa.CheckConstraint(
                "file_kind IN ('CSV', 'PDF')",
                name="ck_import_jobs_file_kind",
            ),
            sa.CheckConstraint(
                "status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')",
                name="ck_import_jobs_status",
            ),
            sa.CheckConstraint("size_bytes >= 0", name="ck_import_jobs_size_bytes"),
            sa.CheckConstraint("records_received >= 0", name="ck_import_jobs_records_received"),
        )
        op.create_index(
            "idx_import_jobs_status",
            "import_jobs",
            ["status", sa.text("created_at DESC")],
        )
        op.create_index(
            "idx_import_jobs_user",
            "import_jobs",
            ["uploaded_by", sa.text("created_at DESC")],
        )
        op.create_index("idx_import_jobs_checksum", "import_jobs", ["checksum_sha256"])


def _replace_user_role_constraint(allowed_roles: str) -> None:
    inspector = sa.inspect(op.get_bind())
    for constraint in inspector.get_check_constraints("users"):
        sqltext = (constraint.get("sqltext") or "").lower()
        name = constraint.get("name")
        if name and "role" in sqltext:
            op.drop_constraint(name, "users", type_="check")
    op.create_check_constraint(
        "ck_users_role",
        "users",
        f"role IN ({allowed_roles})",
    )


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table("crosswalk"):
        raise RuntimeError("The baseline schema is missing the crosswalk table.")

    _ensure_import_jobs()

    existing_columns = {
        column["name"] for column in sa.inspect(op.get_bind()).get_columns("crosswalk")
    }
    if "mapped_by" not in existing_columns:
        op.add_column(
            "crosswalk",
            sa.Column("mapped_by", postgresql.UUID(as_uuid=True), nullable=True),
        )
    if "source_pdf_name" not in existing_columns:
        op.add_column("crosswalk", sa.Column("source_pdf_name", sa.String(500), nullable=True))
    if "source_pdf_path" not in existing_columns:
        op.add_column("crosswalk", sa.Column("source_pdf_path", sa.String(1000), nullable=True))

    inspector = sa.inspect(op.get_bind())
    mapped_by_foreign_key_exists = any(
        "mapped_by" in foreign_key.get("constrained_columns", [])
        for foreign_key in inspector.get_foreign_keys("crosswalk")
    )
    if not mapped_by_foreign_key_exists:
        op.create_foreign_key(
            "fk_crosswalk_mapper",
            "crosswalk",
            "users",
            ["mapped_by"],
            ["id"],
            ondelete="RESTRICT",
        )

    _replace_user_role_constraint("'ADMIN', 'SALES', 'SERVICE', 'REVIEWER'")


def downgrade() -> None:
    bind = op.get_bind()
    reviewer_count = bind.execute(
        sa.text("SELECT COUNT(*) FROM users WHERE role = 'REVIEWER'")
    ).scalar_one()
    if reviewer_count:
        raise RuntimeError("Cannot downgrade while REVIEWER users exist.")

    _replace_user_role_constraint("'ADMIN', 'SALES', 'SERVICE'")

    inspector = sa.inspect(bind)
    mapper_foreign_key = next(
        (
            foreign_key["name"]
            for foreign_key in inspector.get_foreign_keys("crosswalk")
            if "mapped_by" in foreign_key.get("constrained_columns", [])
        ),
        None,
    )
    if mapper_foreign_key:
        op.drop_constraint(mapper_foreign_key, "crosswalk", type_="foreignkey")

    existing_columns = {column["name"] for column in sa.inspect(bind).get_columns("crosswalk")}
    for column_name in ("source_pdf_path", "source_pdf_name", "mapped_by"):
        if column_name in existing_columns:
            op.drop_column("crosswalk", column_name)
