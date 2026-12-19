
from functools import lru_cache
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _psycopg_available() -> bool:
    try:
        import psycopg  # noqa: F401
        return True
    except Exception:
        return False


class Settings(BaseSettings):
    """Application settings loaded from backend/.env and environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "MEMORA"
    APP_ENV: str = "development"
    DEBUG: bool = True

    DATABASE_URL: str = "postgresql+pg8000://postgres:postgres@localhost:5432/memora"

    JWT_SECRET_KEY: str = "dev-insecure-change-me-in-production-memora-secret-key"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7

    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Groq AI
    GROQ_API_KEY: str = ""
    GROQ_CHAT_MODEL: str = "openai/gpt-oss-120b"

    # Hindsight Long-Term Memory
    HINDSIGHT_API_URL: str = "https://api.hindsight.ai"
    HINDSIGHT_API_KEY: str = ""
    HINDSIGHT_BANK_ID: str = "memora"
    HINDSIGHT_TIMEOUT_SECONDS: float = 15.0
    HINDSIGHT_RETAIN_TIMEOUT_SECONDS: float = 25.0

    # Optional OpenAI settings
    OPENAI_API_KEY: str = ""
    OPENAI_CHAT_MODEL: str = "gpt-4o-mini"
    OPENAI_EMBEDDING_MODEL: str = "text-embedding-3-small"
    OPENAI_EMBEDDING_DIMENSIONS: int = 1536

    @field_validator("DATABASE_URL")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        """Normalize PostgreSQL URLs and fall back to pg8000 if needed."""
        url = value.strip()

        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql://", 1)

        if url.startswith("postgresql+psycopg://") and not _psycopg_available():
            url = url.replace(
                "postgresql+psycopg://",
                "postgresql+pg8000://",
                1,
            )
        elif url.startswith("postgresql://"):
            driver = "psycopg" if _psycopg_available() else "pg8000"
            url = url.replace(
                "postgresql://",
                f"postgresql+{driver}://",
                1,
            )

        return url

    @property
    def cors_origins_list(self) -> List[str]:
        return [
            origin.strip()
            for origin in self.CORS_ORIGINS.split(",")
            if origin.strip()
        ]

    @property
    def is_groq_configured(self) -> bool:
        key = (self.GROQ_API_KEY or "").strip()
        if not key:
            return False

        placeholders = {"your-groq-api-key", "gsk_...", "changeme"}
        return key.lower() not in placeholders and len(key) > 12

    @property
    def masked_groq_key(self) -> str | None:
        if not self.is_groq_configured:
            return None

        key = self.GROQ_API_KEY.strip()
        return f"{key[:5]}...{key[-4:]}"

    @property
    def is_hindsight_configured(self) -> bool:
        key = (self.HINDSIGHT_API_KEY or "").strip()
        url = (self.HINDSIGHT_API_URL or "").strip()
        if not key or not url.startswith(("http://", "https://")):
            return False

        placeholders = {
            "your-hindsight-api-key",
            "your_hindsight_api_key_here",
            "changeme",
            "hsk_...",
        }
        return key.lower() not in placeholders and len(key) > 8

    @property
    def is_openai_configured(self) -> bool:
        key = (self.OPENAI_API_KEY or "").strip()
        if not key:
            return False

        placeholders = {"your-openai-api-key", "sk-...", "changeme"}
        return key.lower() not in placeholders and len(key) > 12

    @property
    def masked_openai_key(self) -> str | None:
        if not self.is_openai_configured:
            return None

        key = self.OPENAI_API_KEY.strip()
        if len(key) <= 10:
            return "****"

        return f"{key[:5]}...{key[-4:]}"


@lru_cache
def get_settings() -> Settings:
    return Settings()
