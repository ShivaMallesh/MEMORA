import ssl
from typing import Any, Dict, Generator
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

settings = get_settings()


def _prepare_engine_args(raw_url: str) -> tuple[str, Dict[str, Any]]:
    connect_args: Dict[str, Any] = {}
    if "+pg8000" not in raw_url:
        if "+psycopg" in raw_url:
            connect_args["connect_timeout"] = 8
        return raw_url, connect_args

    parsed = urlparse(raw_url)
    query = parse_qs(parsed.query)
    sslmode = (query.pop("sslmode", [None])[0] or "").lower()
    # pg8000 does not accept libpq parameters like sslmode or channel_binding in URL query
    query.pop("channel_binding", None)
    if sslmode in {"require", "verify-ca", "verify-full"}:
        connect_args["ssl_context"] = ssl.create_default_context()
    connect_args["timeout"] = 8

    cleaned_query = urlencode(query, doseq=True)
    cleaned_url = urlunparse(parsed._replace(query=cleaned_query))
    return cleaned_url, connect_args


_engine_url, _connect_args = _prepare_engine_args(settings.DATABASE_URL)

engine = create_engine(
    _engine_url,
    connect_args=_connect_args,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
    future=True,
)


def get_sqlalchemy_url() -> str:
    return _engine_url


def get_sqlalchemy_connect_args() -> Dict[str, Any]:
    return _connect_args


SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    class_=Session,
)


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy ORM models."""


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a transactional database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_health() -> dict:
    """Verify PostgreSQL connectivity and pgvector extension presence."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            vector_row = conn.execute(
                text("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')")
            ).scalar()
            return {
                "connected": True,
                "pgvector_enabled": bool(vector_row),
                "error": None,
            }
    except Exception as exc:
        return {
            "connected": False,
            "pgvector_enabled": False,
            "error": str(exc),
        }
