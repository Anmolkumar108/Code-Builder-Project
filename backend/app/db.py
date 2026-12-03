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
    is_pg = engine.dialect.name == "postgresql"
    dt_type = "TIMESTAMP WITH TIME ZONE" if is_pg else "DATETIME"
    bool_true = "TRUE" if is_pg else "1"
    bool_false = "FALSE" if is_pg else "0"

    def _add_cols(table_name: str, col_defs: list[tuple[str, str]]) -> list[str]:
        if table_name not in tables:
            return []
        existing = {col["name"] for col in inspector.get_columns(table_name)}
        return [
            f"ALTER TABLE {table_name} ADD COLUMN {col_name} {ddl}"
            for col_name, ddl in col_defs
            if col_name not in existing
        ]

    statements: list[str] = []
    statements.extend(
        _add_cols(
            "users",
            [
                ("is_active", f"BOOLEAN NOT NULL DEFAULT {bool_true}"),
                ("registration_ip", "VARCHAR(64)"),
                ("last_login_ip", "VARCHAR(64)"),
                ("device_type", "VARCHAR(32)"),
                ("device_model", "VARCHAR(120)"),
                ("device_os", "VARCHAR(64)"),
                ("device_browser", "VARCHAR(64)"),
                ("user_agent_raw", "VARCHAR(400)"),
                ("last_login_at", dt_type),
                ("village", "VARCHAR(120)"),
                ("verification_tier", "VARCHAR(24) NOT NULL DEFAULT 'phone'"),
                ("business_proof_doc", "VARCHAR(500)"),
                ("dpdp_consent_at", dt_type),
                ("buyer_trust_score", "INTEGER NOT NULL DEFAULT 50"),
                ("seller_trust_score", "INTEGER NOT NULL DEFAULT 50"),
                ("on_time_count", "INTEGER NOT NULL DEFAULT 0"),
                ("late_count", "INTEGER NOT NULL DEFAULT 0"),
                ("complaint_count", "INTEGER NOT NULL DEFAULT 0"),
                ("cancellation_count", "INTEGER NOT NULL DEFAULT 0"),
                ("dispute_lost_count", "INTEGER NOT NULL DEFAULT 0"),
            ],
        )
    )
    statements.extend(
        _add_cols(
            "user_kyc_private",
            [
                ("kyc_status", "VARCHAR(20) NOT NULL DEFAULT 'not_submitted'"),
                ("kyc_notes", "VARCHAR(300)"),
            ],
        )
    )
    statements.extend(
        _add_cols(
            "listings",
            [
                ("reserved_qty_kg", "FLOAT NOT NULL DEFAULT 0.0"),
                ("committed_qty_kg", "FLOAT NOT NULL DEFAULT 0.0"),
                ("min_price_per_kg", "FLOAT"),
                ("available_from", "VARCHAR(20)"),
                ("district", "VARCHAR(100)"),
                ("state", "VARCHAR(100)"),
                ("primary_photo_hash", "VARCHAR(64)"),
                ("photo_geo_lat", "FLOAT"),
                ("photo_geo_lng", "FLOAT"),
                ("report_count", "INTEGER NOT NULL DEFAULT 0"),
            ],
        )
    )
    statements.extend(
        _add_cols(
            "messages",
            [
                ("media_url", "VARCHAR(500)"),
                ("media_type", "VARCHAR(20)"),
            ],
        )
    )
    statements.extend(
        _add_cols(
            "deals",
            [
                ("payment_protection_status", "VARCHAR(32) NOT NULL DEFAULT 'protected_sandbox_held'"),
                ("workflow_state", "VARCHAR(24) NOT NULL DEFAULT 'ACCEPTED'"),
                ("current_version_no", "INTEGER NOT NULL DEFAULT 1"),
                ("buyer_confirmed", f"BOOLEAN NOT NULL DEFAULT {bool_true}"),
                ("seller_confirmed", f"BOOLEAN NOT NULL DEFAULT {bool_true}"),
                ("share_phone_after_accept", f"BOOLEAN NOT NULL DEFAULT {bool_false}"),
            ],
        )
    )
    statements.extend(
        _add_cols(
            "logistics",
            [
                ("vehicle_id", "VARCHAR(36)"),
                ("load_mode", "VARCHAR(20) NOT NULL DEFAULT 'full'"),
                ("fare_share_ratio", "FLOAT NOT NULL DEFAULT 1.0"),
                ("buyer_loading_quality_ok", "BOOLEAN"),
                ("loading_measured_kg", "FLOAT"),
                ("loading_checked_at", dt_type),
                ("wait_minutes_limit", "INTEGER NOT NULL DEFAULT 90"),
                ("reschedule_reason", "VARCHAR(300)"),
            ],
        )
    )
    statements.extend(
        _add_cols(
            "pool_orders",
            [
                ("lead_aggregator_id", "VARCHAR(36)"),
                ("estimated_spoilage_loss", "FLOAT NOT NULL DEFAULT 0.0"),
                ("split_penalty_amount", "FLOAT NOT NULL DEFAULT 0.0"),
            ],
        )
    )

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
