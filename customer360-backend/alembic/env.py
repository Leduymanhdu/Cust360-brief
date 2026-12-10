"""Môi trường Alembic, đọc cấu hình database từ ứng dụng."""

from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine, pool

from app import config as app_config

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# ORM hiện chỉ mô tả một phần bảng nghiệp vụ. Không dùng metadata tự động để
# tránh Alembic đề xuất xóa các bảng mà nó chưa nhận diện được. Mọi thay đổi
# schema phải được viết thành migration rõ ràng và review trước khi áp dụng.
target_metadata = None


def run_migrations_offline() -> None:
    """Xuất SQL migration ra stdout mà không kết nối database."""
    context.configure(
        url=app_config.DATABASE_URL,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Áp dụng migration vào database được cấu hình bởi DATABASE_URL."""
    connectable = create_engine(app_config.DATABASE_URL, poolclass=pool.NullPool)
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
