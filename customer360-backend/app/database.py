"""Engine SQLAlchemy, ORM base, session theo request và kiểm tra kết nối.

Thay đổi cấu trúc database do Alembic quản lý; module này không tự tạo hoặc
sửa bảng khi ứng dụng khởi động.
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
    """Lớp cơ sở cho tất cả model SQLAlchemy."""


def get_db() -> Iterator[Session]:
    """Tạo session database cho một request, sau đó đóng session."""
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def ping_database() -> None:
    """Chạy truy vấn đơn giản để kiểm tra database có sẵn sàng không."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))


def init_db() -> None:
    """Tạo dữ liệu demo chỉ khi bật rõ trong môi trường development.

    Việc tạo cấu trúc bảng luôn được giao cho Alembic.
    """
    if not config.SEED_DEMO_DATA:
        return
    if config.IS_PRODUCTION:
        raise RuntimeError("Demo data seeding is disabled in production.")
    from app.services.db_seeder import seed_initial_data

    with SessionLocal() as session:
        seed_initial_data(session)
