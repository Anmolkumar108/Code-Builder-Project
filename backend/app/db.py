from typing import Generator
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker, Session

from app.config import settings


def _build_engine():
    db_url = settings.DATABASE_URL or f"sqlite:///{(settings.private_kyc_path.parent.parent / 'kisansetu.db').as_posix()}"
    connect_args = {}
    if db_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    engine = create_engine(
        db_url,
        connect_args=connect_args,
        pool_pre_ping=True,
    )
    if db_url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return engine


engine = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ensure_schema_migrations() -> None:
    """Safely add newly introduced columns on existing SQLite/Postgres databases."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    statements = []
    if "users" in tables:
        user_cols = {col["name"] for col in inspector.get_columns("users")}
        if "is_active" not in user_cols:
            statements.append("ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1")
    if "user_kyc_private" in tables:
        kyc_cols = {col["name"] for col in inspector.get_columns("user_kyc_private")}
        if "kyc_status" not in kyc_cols:
            statements.append("ALTER TABLE user_kyc_private ADD COLUMN kyc_status VARCHAR(20) NOT NULL DEFAULT 'not_submitted'")
        if "kyc_notes" not in kyc_cols:
            statements.append("ALTER TABLE user_kyc_private ADD COLUMN kyc_notes VARCHAR(300)")
    if "listings" in tables:
        listing_cols = {col["name"] for col in inspector.get_columns("listings")}
        if "reserved_qty_kg" not in listing_cols:
            statements.append("ALTER TABLE listings ADD COLUMN reserved_qty_kg FLOAT NOT NULL DEFAULT 0.0")

    if statements:
        with engine.begin() as conn:
            for stmt in statements:
                conn.execute(text(stmt))


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request and ensure cleanup."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
