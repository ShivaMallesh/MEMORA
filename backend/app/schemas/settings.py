
from typing import Optional

from pydantic import BaseModel


class SystemStatusOut(BaseModel):
    app_name: str
    environment: str
    database_connected: bool
    pgvector_enabled: bool
    database_error: Optional[str] = None

    # Groq is used for AI chat and strategy generation.
    groq_configured: bool
    groq_chat_model: str
    masked_groq_key: Optional[str] = None

    # OpenAI is retained separately for embeddings.
    openai_embedding_configured: bool
    openai_embedding_model: str

    total_user_contents: int
    embedded_contents_count: int
    missing_embeddings_count: int
    setup_instructions: list[str]


class GroqTestOut(BaseModel):
    ok: bool
    message: str
    model: Optional[str] = None
    embedding_dimensions: Optional[int] = None


class BackfillEmbeddingsOut(BaseModel):
    processed: int
    embedded: int
    skipped: int
    message: str
