"""Protect extracted fact provenance and append-only review history.

Revision ID: 0007
Revises: 0006
Create Date: 2027-01-02

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "extracted_facts",
        sa.Column("normalized_value", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.create_unique_constraint(
        "uq_fact_extraction_run_id_account",
        "fact_extraction_runs",
        ["id", "account_id"],
    )
    op.drop_constraint("fk_extracted_fact_run", "extracted_facts", type_="foreignkey")
    op.create_foreign_key(
        "fk_extracted_fact_run_account",
        "extracted_facts",
        "fact_extraction_runs",
        ["run_id", "account_id"],
        ["id", "account_id"],
        ondelete="CASCADE",
    )
    op.drop_constraint("fk_fact_review_event_fact", "fact_review_events", type_="foreignkey")
    op.create_foreign_key(
        "fk_fact_review_event_fact",
        "fact_review_events",
        "extracted_facts",
        ["fact_id"],
        ["id"],
        ondelete="RESTRICT",
    )

    op.execute(
        """
        CREATE FUNCTION reject_extracted_fact_source_update()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            IF NEW.value IS DISTINCT FROM OLD.value
                OR NEW.evidence_quote IS DISTINCT FROM OLD.evidence_quote THEN
                RAISE EXCEPTION 'extracted fact source value and evidence are immutable'
                    USING ERRCODE = '55000';
            END IF;
            RETURN NEW;
        END;
        $$;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_extracted_fact_source_immutable
        BEFORE UPDATE OF value, evidence_quote ON extracted_facts
        FOR EACH ROW
        EXECUTE FUNCTION reject_extracted_fact_source_update();
        """
    )
    op.execute(
        """
        CREATE FUNCTION reject_fact_review_event_mutation()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            IF TG_OP = 'DELETE' THEN
                RAISE EXCEPTION 'fact review events are append-only'
                    USING ERRCODE = '55000';
            END IF;

            IF pg_trigger_depth() > 1
                AND OLD.actor_user_id IS NOT NULL
                AND NEW.actor_user_id IS NULL
                AND (to_jsonb(NEW) - 'actor_user_id')
                    = (to_jsonb(OLD) - 'actor_user_id') THEN
                RETURN NEW;
            END IF;

            RAISE EXCEPTION 'fact review events are append-only'
                USING ERRCODE = '55000';
        END;
        $$;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_fact_review_event_append_only
        BEFORE UPDATE OR DELETE ON fact_review_events
        FOR EACH ROW
        EXECUTE FUNCTION reject_fact_review_event_mutation();
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER trg_fact_review_event_append_only ON fact_review_events")
    op.execute("DROP FUNCTION reject_fact_review_event_mutation()")
    op.execute("DROP TRIGGER trg_extracted_fact_source_immutable ON extracted_facts")
    op.execute("DROP FUNCTION reject_extracted_fact_source_update()")

    op.drop_constraint("fk_fact_review_event_fact", "fact_review_events", type_="foreignkey")
    op.create_foreign_key(
        "fk_fact_review_event_fact",
        "fact_review_events",
        "extracted_facts",
        ["fact_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.drop_constraint("fk_extracted_fact_run_account", "extracted_facts", type_="foreignkey")
    op.create_foreign_key(
        "fk_extracted_fact_run",
        "extracted_facts",
        "fact_extraction_runs",
        ["run_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.drop_constraint("uq_fact_extraction_run_id_account", "fact_extraction_runs", type_="unique")
    op.drop_column("extracted_facts", "normalized_value")
