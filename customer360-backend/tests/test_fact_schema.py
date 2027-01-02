"""PostgreSQL integration tests for the fact extraction schema."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.models import FactExtractionRun

BACKEND_DIR = Path(__file__).resolve().parents[1]
TEST_DATABASE_NAME = "customer360_fact_test"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def _test_database_url() -> str:
    url = os.environ.get("FACT_SCHEMA_TEST_DATABASE_URL", "")
    if not url:
        pytest.skip(
            "Set FACT_SCHEMA_TEST_DATABASE_URL to a dedicated local PostgreSQL "
            f"database named {TEST_DATABASE_NAME!r}."
        )

    parsed = urlsplit(url)
    database_name = unquote(parsed.path.lstrip("/"))
    if (
        parsed.scheme not in {"postgresql", "postgresql+psycopg"}
        or (parsed.hostname or "").lower() not in LOCAL_HOSTS
        or database_name != TEST_DATABASE_NAME
    ):
        pytest.fail(
            "Refusing to run fact schema tests unless the URL uses a local "
            f"PostgreSQL server and the dedicated {TEST_DATABASE_NAME!r} database."
        )
    if os.environ.get("FACT_SCHEMA_TEST_ALLOW_RESET") != "YES":
        pytest.fail(
            "These integration tests reset their dedicated database. Set "
            "FACT_SCHEMA_TEST_ALLOW_RESET=YES only for the local test database."
        )
    return url


def _alembic(url: str, *arguments: str) -> str:
    environment = os.environ.copy()
    environment["DATABASE_URL"] = url
    result = subprocess.run(
        [sys.executable, "-m", "alembic", *arguments],
        cwd=BACKEND_DIR,
        env=environment,
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout + result.stderr


def _reset_test_schema(engine) -> None:
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))


def _assert_statement_fails(engine, statement: str, parameters: dict) -> None:
    with pytest.raises(DBAPIError):
        with engine.begin() as connection:
            connection.execute(text(statement), parameters)


def test_fact_schema_constraints_and_migration_round_trip() -> None:
    url = _test_database_url()
    engine = create_engine(url)
    try:
        with engine.connect() as connection:
            assert connection.dialect.name == "postgresql"
            assert connection.scalar(text("SELECT current_database()")) == TEST_DATABASE_NAME

        _reset_test_schema(engine)
        _alembic(url, "upgrade", "head")

        account_id = uuid4()
        other_account_id = uuid4()
        user_id = uuid4()
        reviewer_id = uuid4()
        crosswalk_id = uuid4()
        pdf_upload_id = uuid4()
        pdf_text_id = uuid4()
        run_id = uuid4()
        fact_ids = [uuid4(), uuid4()]
        event_id = uuid4()

        with engine.begin() as connection:
            connection.execute(
                text(
                    """
                    INSERT INTO users (id, email, password_hash, full_name, role)
                    VALUES
                        (:user_id, 'requester@test.invalid', 'hash', 'Requester', 'ADMIN'),
                        (:reviewer_id, 'reviewer@test.invalid', 'hash', 'Reviewer', 'ADMIN')
                    """
                ),
                {"user_id": user_id, "reviewer_id": reviewer_id},
            )
            connection.execute(
                text(
                    """
                    INSERT INTO accounts (id, legal_name)
                    VALUES (:account_id, 'Test Account'), (:other_account_id, 'Other Account')
                    """
                ),
                {"account_id": account_id, "other_account_id": other_account_id},
            )
            connection.execute(
                text(
                    """
                    INSERT INTO crosswalk_source_pdfs (id, uploaded_by, file_name, storage_path)
                    VALUES (:pdf_upload_id, :user_id, 'source.pdf', 'fact-test/source.pdf')
                    """
                ),
                {"pdf_upload_id": pdf_upload_id, "user_id": user_id},
            )
            connection.execute(
                text(
                    """
                    INSERT INTO crosswalk
                        (id, source_system, source_account_id, account_id, mapped_by,
                         source_pdf_upload_id, review_status)
                    VALUES (:crosswalk_id, 'TEST', 'account-1', :account_id, :user_id,
                            :pdf_upload_id, 'APPROVED')
                    """
                ),
                {
                    "crosswalk_id": crosswalk_id,
                    "account_id": account_id,
                    "user_id": user_id,
                    "pdf_upload_id": pdf_upload_id,
                },
            )
            connection.execute(
                text(
                    """
                    INSERT INTO pdf_text
                        (id, account_id, crosswalk_source_pdf_id, file_name, file_hash,
                         page_number, extracted_text, injection_flag, is_usable)
                    VALUES (:pdf_text_id, :account_id, :pdf_upload_id, 'source.pdf', 'hash',
                            1, 'Source evidence on page one.', FALSE, TRUE)
                    """
                ),
                {
                    "pdf_text_id": pdf_text_id,
                    "account_id": account_id,
                    "pdf_upload_id": pdf_upload_id,
                },
            )
            connection.execute(
                text(
                    """
                    INSERT INTO fact_extraction_runs
                        (id, account_id, crosswalk_id, source_pdf_upload_id, file_hash,
                         provider, model, prompt_version, requested_by)
                    VALUES (:run_id, :account_id, :crosswalk_id, :pdf_upload_id, 'hash',
                            'test-provider', 'test-model', 'prompt-v1', :user_id)
                    """
                ),
                {
                    "run_id": run_id,
                    "account_id": account_id,
                    "crosswalk_id": crosswalk_id,
                    "pdf_upload_id": pdf_upload_id,
                    "user_id": user_id,
                },
            )
            for fact_id, index in zip(fact_ids, range(2)):
                connection.execute(
                    text(
                        """
                        INSERT INTO extracted_facts
                            (id, run_id, account_id, crosswalk_id, source_pdf_upload_id,
                             pdf_text_id, page_number, fact_index, section_key, fact_type,
                             value, evidence_quote, confidence)
                        VALUES
                            (:fact_id, :run_id, :account_id, :crosswalk_id, :pdf_upload_id,
                             :pdf_text_id, 1, :fact_index, 'account_and_site',
                             'account_profile', CAST(:value AS jsonb),
                             'Source evidence on page one.', 0.950)
                        """
                    ),
                    {
                        "fact_id": fact_id,
                        "run_id": run_id,
                        "account_id": account_id,
                        "crosswalk_id": crosswalk_id,
                        "pdf_upload_id": pdf_upload_id,
                        "pdf_text_id": pdf_text_id,
                        "fact_index": index,
                        "value": '{"legal_name": "GPT name"}',
                    },
                )

            assert connection.scalar(
                text("SELECT count(*) FROM extracted_facts WHERE run_id = :run_id"),
                {"run_id": run_id},
            ) == 2

            connection.execute(
                text(
                    """
                    UPDATE extracted_facts
                    SET normalized_value = CAST(:normalized AS jsonb),
                        reviewed_value = CAST(:reviewed AS jsonb),
                        review_status = 'APPROVED',
                        reviewed_by = :reviewer_id,
                        reviewed_at = NOW()
                    WHERE id = :fact_id
                    """
                ),
                {
                    "normalized": '{"legal_name": "Normalized name"}',
                    "reviewed": '{"legal_name": "Reviewer name"}',
                    "reviewer_id": reviewer_id,
                    "fact_id": fact_ids[0],
                },
            )
            connection.execute(
                text(
                    """
                    INSERT INTO fact_review_events
                        (id, fact_id, actor_user_id, action, previous_value, new_value, reason)
                    VALUES (:event_id, :fact_id, :reviewer_id, 'EDIT_AND_APPROVE',
                            CAST(:previous AS jsonb), CAST(:new AS jsonb), 'Corrected company name')
                    """
                ),
                {
                    "event_id": event_id,
                    "fact_id": fact_ids[0],
                    "reviewer_id": reviewer_id,
                    "previous": '{"legal_name": "GPT name"}',
                    "new": '{"legal_name": "Reviewer name"}',
                },
            )
            assert connection.execute(
                text(
                    """
                    SELECT value, normalized_value, reviewed_value
                    FROM extracted_facts WHERE id = :fact_id
                    """
                ),
                {"fact_id": fact_ids[0]},
            ).one() == (
                {"legal_name": "GPT name"},
                {"legal_name": "Normalized name"},
                {"legal_name": "Reviewer name"},
            )
            assert connection.scalar(
                text("SELECT count(*) FROM fact_review_events WHERE id = :event_id"),
                {"event_id": event_id},
            ) == 1

        with Session(engine) as session:
            run = session.get(FactExtractionRun, run_id)
            assert run is not None
            facts_by_id = {fact.id: fact for fact in run.facts}
            assert len(facts_by_id) == 2
            assert facts_by_id[fact_ids[0]].value == {"legal_name": "GPT name"}
            assert facts_by_id[fact_ids[0]].normalized_value == {
                "legal_name": "Normalized name"
            }
            assert len(facts_by_id[fact_ids[0]].review_events) == 1

        _assert_statement_fails(
            engine,
            "UPDATE extracted_facts SET value = CAST(:value AS jsonb) WHERE id = :fact_id",
            {"value": '{"legal_name": "Changed"}', "fact_id": fact_ids[0]},
        )
        _assert_statement_fails(
            engine,
            "UPDATE extracted_facts SET evidence_quote = 'Changed evidence' WHERE id = :fact_id",
            {"fact_id": fact_ids[0]},
        )
        _assert_statement_fails(
            engine,
            "UPDATE fact_review_events SET reason = 'Tampered' WHERE id = :event_id",
            {"event_id": event_id},
        )
        _assert_statement_fails(
            engine,
            "DELETE FROM fact_review_events WHERE id = :event_id",
            {"event_id": event_id},
        )
        _assert_statement_fails(
            engine,
            "UPDATE fact_review_events SET actor_user_id = NULL WHERE id = :event_id",
            {"event_id": event_id},
        )
        _assert_statement_fails(
            engine,
            "DELETE FROM extracted_facts WHERE id = :fact_id",
            {"fact_id": fact_ids[0]},
        )
        _assert_statement_fails(
            engine,
            """
            INSERT INTO extracted_facts
                (id, run_id, account_id, crosswalk_id, source_pdf_upload_id, pdf_text_id,
                 page_number, fact_index, section_key, fact_type, value, evidence_quote, confidence)
            VALUES
                (:fact_id, :run_id, :account_id, :crosswalk_id, :pdf_upload_id, :pdf_text_id,
                 1, 2, 'account_and_site', 'account_profile', '{}'::jsonb, 'Evidence', 0.5)
            """,
            {
                "fact_id": uuid4(),
                "run_id": run_id,
                "account_id": other_account_id,
                "crosswalk_id": crosswalk_id,
                "pdf_upload_id": pdf_upload_id,
                "pdf_text_id": pdf_text_id,
            },
        )

        with engine.begin() as connection:
            connection.execute(text("DELETE FROM users WHERE id = :id"), {"id": reviewer_id})
            assert connection.scalar(
                text("SELECT actor_user_id FROM fact_review_events WHERE id = :event_id"),
                {"event_id": event_id},
            ) is None

        _alembic(url, "downgrade", "0006")
        with engine.connect() as connection:
            assert connection.scalar(
                text(
                    """
                    SELECT count(*) FROM information_schema.columns
                    WHERE table_name = 'extracted_facts' AND column_name = 'normalized_value'
                    """
                )
            ) == 0
        _alembic(url, "upgrade", "head")
        with engine.connect() as connection:
            assert connection.scalar(
                text(
                    """
                    SELECT count(*) FROM information_schema.columns
                    WHERE table_name = 'extracted_facts' AND column_name = 'normalized_value'
                    """
                )
            ) == 1
            assert connection.scalar(text("SELECT version_num FROM alembic_version")) == "0007"
    finally:
        engine.dispose()
