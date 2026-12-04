"""SQLAlchemy engine, ORM base, request sessions, and connectivity check.

Database schema changes are owned by Alembic migrations; this module never
creates or alters tables at application startup.
"""

from collections.abc import Iterator

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app import config

engine: Engine = create_engine(
    config.DATABASE_URL,
    echo=config.SQL_ECHO,
    pool_pre_ping=True,
    connect_args={"connect_timeout": config.DB_CONNECT_TIMEOUT},
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    """Base class for SQLAlchemy models."""


def get_db() -> Iterator[Session]:
    """Yield a database session per request and close it afterwards."""
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def ping_database() -> None:
    """Run a trivial query so callers can detect an unreachable database."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))


def init_db() -> None:
    """Seed demo rows only when explicitly enabled in development.

    Schema creation is intentionally delegated to Alembic.
    """
    if not config.SEED_DEMO_DATA:
        return
    if config.IS_PRODUCTION:
        raise RuntimeError("Demo data seeding is disabled in production.")
    from app.services.db_seeder import seed_initial_data

    with SessionLocal() as session:
        seed_initial_data(session)
