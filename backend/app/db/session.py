"""
Database Engine and Session Management (SQLAlchemy 2.x)
"""
import logging
import os
from typing import Generator
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker, Session

from backend.app.core.config import settings

logger = logging.getLogger(__name__)

# Normalize database URL (Render provides postgres:// which SQLAlchemy 2.0 requires as postgresql://)
database_url = settings.DATABASE_URL
if database_url.startswith("postgres://"):
    database_url = database_url.replace("postgres://", "postgresql://", 1)

# Guard against unreachable localhost Postgres on Cloud deployments (e.g. Render)
if os.environ.get("RENDER") and ("localhost" in database_url or "127.0.0.1" in database_url):
    logger.warning(
        "[Render Deployment] DATABASE_URL is set to '%s', which points to localhost. "
        "Render instances do not host a local PostgreSQL server. "
        "Falling back to SQLite ('sqlite:///./smartscale.db') so the application can start. "
        "To use PostgreSQL on Render, create a Render Postgres service and set DATABASE_URL to its Internal Database URL.",
        database_url,
    )
    database_url = "sqlite:///./smartscale.db"

# Engine configuration
connect_args = {}
if database_url.startswith("sqlite"):
    connect_args["check_same_thread"] = False

engine = create_engine(
    database_url,
    connect_args=connect_args,
    pool_pre_ping=True,
    echo=False,
)

# Enable foreign key constraints in SQLite
if database_url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, expire_on_commit=False)

Base = declarative_base()


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that provides an isolated database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
