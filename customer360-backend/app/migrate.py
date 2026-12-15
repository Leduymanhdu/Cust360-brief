"""Apply Alembic migrations, including a safe baseline for the legacy schema."""

import logging
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

from app.config import DATABASE_URL

logger = logging.getLogger(__name__)

LEGACY_REQUIRED_COLUMNS = {
    "users": {"id", "email", "password_hash", "full_name", "role", "is_active"},
    "accounts": {"id", "legal_name", "tax_code", "status"},
    "sites": {"id", "account_id", "site_name"},
    "user_account_access": {"user_id", "account_id"},
    "crosswalk": {
        "id",
        "source_system",
        "source_account_id",
        "source_account_name",
        "account_id",
        "review_status",
        "reviewed_by",
        "created_at",
    },
    "commercial_records": {"id", "account_id", "source_system", "source_record_id"},
    "pdf_text": {"id", "account_id", "file_name", "file_hash"},
    "briefings": {"id", "account_id", "generated_by", "briefing_status"},
    "citations": {"id", "briefing_id", "citation_number", "claim_text"},
    "audit_logs": {"id", "user_id", "action", "created_at"},
}


def _is_unversioned_legacy_schema(connection) -> bool:
    inspector = inspect(connection)
    tables = set(inspector.get_table_names())
    if "alembic_version" in tables:
        versions = connection.execute(text("SELECT version_num FROM alembic_version")).all()
        if versions:
            return False

    for table_name, required_columns in LEGACY_REQUIRED_COLUMNS.items():
        if table_name not in tables:
            return False
        columns = {column["name"] for column in inspector.get_columns(table_name)}
        if not required_columns.issubset(columns):
            return False
    return True


def upgrade_database() -> None:
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_config = Config(str(backend_dir / "alembic.ini"))
    engine = create_engine(DATABASE_URL)
    try:
        with engine.connect() as connection:
            legacy_schema = _is_unversioned_legacy_schema(connection)
        if legacy_schema:
            logger.warning(
                "Detected the unversioned legacy Customer360 schema; stamping baseline 0001 "
                "before applying additive migrations."
            )
            command.stamp(alembic_config, "0001")
        command.upgrade(alembic_config, "head")
    finally:
        engine.dispose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    upgrade_database()
