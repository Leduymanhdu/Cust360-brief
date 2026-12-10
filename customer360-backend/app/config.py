"""Runtime configuration for PostgreSQL access, uploads, and the API."""

import os
from collections.abc import Mapping
from pathlib import Path
from urllib.parse import parse_qsl, quote_plus, urlencode, urlsplit, urlunsplit

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DEV_DATABASE_URL = (
    "postgresql+psycopg://customer360:local-dev-only@localhost:5432/customer360"
)
DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024
DEFAULT_UPLOAD_CHUNK_SIZE = 1024 * 1024


def _positive_int(raw: str | None, default: int) -> int:
    if not raw or not raw.strip():
        return default
    try:
        value = int(raw)
    except ValueError:
        return default
    return value if value > 0 else default


def _boolean(raw: str | None, default: bool = False) -> bool:
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs for SQLAlchemy and Supabase TLS requirements."""
    parts = urlsplit(database_url)
    scheme = parts.scheme.lower()
    if scheme in {"postgresql", "postgres"}:
        scheme = "postgresql+psycopg"

    query = parse_qsl(parts.query, keep_blank_values=True)
    hostname = (parts.hostname or "").lower()
    is_supabase = hostname.endswith((".supabase.co", ".supabase.com"))
    has_sslmode = any(key.lower() == "sslmode" for key, _ in query)
    if is_supabase and not has_sslmode:
        query.append(("sslmode", "require"))

    return urlunsplit(
        (scheme, parts.netloc, parts.path, urlencode(query), parts.fragment)
    )


def app_environment(env: Mapping[str, str] | None = None) -> str:
    """Return the lower-cased deployment environment name."""
    source = os.environ if env is None else env
    return (source.get("APP_ENV") or "development").strip().lower()


def build_database_url(env: Mapping[str, str] | None = None) -> str:
    """Resolve the SQLAlchemy database URL from the environment.

    ``DATABASE_URL`` takes precedence; otherwise the URL is assembled from the
    ``POSTGRES_*`` parts. Outside production a local development default is
    used so the API can start against ``docker compose up postgres``. In
    production a missing configuration is a startup error rather than a silent
    fallback to development credentials.
    """
    source = os.environ if env is None else env
    explicit = (source.get("DATABASE_URL") or "").strip()
    if explicit:
        return _normalize_database_url(explicit)

    host = (source.get("POSTGRES_HOST") or "").strip()
    if host:
        user = quote_plus(source.get("POSTGRES_USER", "customer360"))
        password = quote_plus(source.get("POSTGRES_PASSWORD", ""))
        port = _positive_int(source.get("POSTGRES_PORT"), 5432)
        name = quote_plus(source.get("POSTGRES_DB", "customer360"))
        database_url = f"postgresql+psycopg://{user}:{password}@{host}:{port}/{name}"
        return _normalize_database_url(database_url)

    if app_environment(source) == "production":
        raise RuntimeError(
            "DATABASE_URL or POSTGRES_HOST must be configured when APP_ENV=production."
        )
    return DEV_DATABASE_URL


APP_ENV = app_environment()
IS_PRODUCTION = APP_ENV == "production"
DATABASE_URL = build_database_url()
SQL_ECHO = _boolean(os.getenv("SQL_ECHO"), default=False)
DB_CONNECT_TIMEOUT = _positive_int(os.getenv("DB_CONNECT_TIMEOUT"), 5)

MAX_UPLOAD_BYTES = _positive_int(
    os.getenv("MAX_UPLOAD_BYTES"),
    DEFAULT_MAX_UPLOAD_BYTES,
)
UPLOAD_CHUNK_SIZE = _positive_int(
    os.getenv("UPLOAD_CHUNK_SIZE"),
    DEFAULT_UPLOAD_CHUNK_SIZE,
)
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR") or BASE_DIR / "var" / "uploads").resolve()
