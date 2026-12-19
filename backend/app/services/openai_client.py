
import json
from typing import Any, Dict, List

from openai import (
    APIConnectionError,
    APIError,
    AuthenticationError,
    OpenAI,
    RateLimitError,
)

from app.core.config import get_settings


class OpenAINotConfiguredError(Exception):
    """Raised when AI provider credentials are missing or an API request fails."""

    def __init__(self, message: str, code: str = "AI_PROVIDER_ERROR"):
        super().__init__(message)
        self.message = message
        self.code = code


def get_groq_setup_instructions() -> List[str]:
    return [
        "1. Open backend/.env.",
        "2. Set GROQ_API_KEY to your Groq API key.",
        "3. Set GROQ_CHAT_MODEL=openai/gpt-oss-120b.",
        "4. Restart the FastAPI backend server.",
    ]


def get_openai_setup_instructions() -> List[str]:
    return get_groq_setup_instructions()


def get_groq_client() -> OpenAI:
    """Create an OpenAI-compatible client connected to Groq."""
    settings = get_settings()

    if not settings.is_groq_configured:
        raise OpenAINotConfiguredError(
            "Groq API key is not configured. Add GROQ_API_KEY to backend/.env.",
            code="GROQ_NOT_CONFIGURED",
        )

    return OpenAI(
        api_key=settings.GROQ_API_KEY.strip(),
        base_url="https://api.groq.com/openai/v1",
    )


def get_openai_client() -> OpenAI:
    """Compatibility wrapper for existing MEMORA services."""
    return get_groq_client()


def create_embedding(text: str) -> List[float]:
    """Generate embeddings using OpenAI when separately configured."""
    settings = get_settings()

    if not settings.is_openai_configured:
        raise OpenAINotConfiguredError(
            "OpenAI embeddings are not configured. MEMORA can still use keyword-based memory search.",
            code="OPENAI_EMBEDDINGS_NOT_CONFIGURED",
        )

    client = OpenAI(api_key=settings.OPENAI_API_KEY.strip())
    cleaned = (text or "").strip() or "empty content"

    try:
        response = client.embeddings.create(
            model=settings.OPENAI_EMBEDDING_MODEL,
            input=cleaned[:8000],
        )
        return list(response.data[0].embedding)

    except AuthenticationError as exc:
        raise OpenAINotConfiguredError(
            "OpenAI embedding authentication failed. Check OPENAI_API_KEY.",
            code="OPENAI_AUTH_ERROR",
        ) from exc

    except RateLimitError as exc:
        raise OpenAINotConfiguredError(
            f"OpenAI embedding quota or rate limit exceeded: {exc}",
            code="OPENAI_RATE_LIMIT",
        ) from exc

    except (APIConnectionError, APIError) as exc:
        raise OpenAINotConfiguredError(
            f"OpenAI embedding request failed: {exc}",
            code="OPENAI_API_ERROR",
        ) from exc


def chat_completion_text(
    messages: List[Dict[str, str]],
    temperature: float = 0.4,
    max_tokens: int = 1400,
) -> str:
    """Generate chat responses using Groq."""
    settings = get_settings()
    client = get_groq_client()

    try:
        response = client.chat.completions.create(
            model=settings.GROQ_CHAT_MODEL,
            messages=messages,  # type: ignore[arg-type]
            temperature=temperature,
            max_completion_tokens=max_tokens,
        )
        return (response.choices[0].message.content or "").strip()

    except AuthenticationError as exc:
        raise OpenAINotConfiguredError(
            "Groq authentication failed. Check GROQ_API_KEY in backend/.env.",
            code="GROQ_AUTH_ERROR",
        ) from exc

    except RateLimitError as exc:
        raise OpenAINotConfiguredError(
            f"Groq rate limit or quota exceeded: {exc}",
            code="GROQ_RATE_LIMIT",
        ) from exc

    except (APIConnectionError, APIError) as exc:
        raise OpenAINotConfiguredError(
            f"Groq API request failed: {exc}",
            code="GROQ_API_ERROR",
        ) from exc


def chat_completion_json(
    system_prompt: str,
    user_prompt: str,
    temperature: float = 0.2,
    max_tokens: int = 1600,
) -> Dict[str, Any]:
    """Generate structured JSON responses using Groq."""
    settings = get_settings()
    client = get_groq_client()

    try:
        response = client.chat.completions.create(
            model=settings.GROQ_CHAT_MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            response_format={"type": "json_object"},
            temperature=temperature,
            max_completion_tokens=max_tokens,
        )

        raw = (response.choices[0].message.content or "").strip()

        if not raw:
            return {}

        return json.loads(raw)

    except json.JSONDecodeError:
        return {}

    except AuthenticationError as exc:
        raise OpenAINotConfiguredError(
            "Groq authentication failed. Check GROQ_API_KEY in backend/.env.",
            code="GROQ_AUTH_ERROR",
        ) from exc

    except RateLimitError as exc:
        raise OpenAINotConfiguredError(
            f"Groq rate limit or quota exceeded: {exc}",
            code="GROQ_RATE_LIMIT",
        ) from exc

    except (APIConnectionError, APIError) as exc:
        raise OpenAINotConfiguredError(
            f"Groq API request failed: {exc}",
            code="GROQ_API_ERROR",
        ) from exc


def test_groq_connection() -> Dict[str, Any]:
    """Test the Groq chat connection and reject empty responses."""
    settings = get_settings()

    if not settings.is_groq_configured:
        return {
            "ok": False,
            "message": "GROQ_API_KEY is missing or invalid in backend/.env.",
            "model": settings.GROQ_CHAT_MODEL,
            "embedding_dimensions": None,
        }

    try:
        reply = chat_completion_text(
            messages=[
                {"role": "system", "content": "Reply with exactly: OK"},
                {"role": "user", "content": "Health check"},
            ],
            temperature=0.0,
            max_tokens=100,
        )

        return {
            "ok": bool(reply),
            "message": (
                f"Groq connected successfully (response: {reply})."
                if reply
                else "Groq responded with empty content."
            ),
            "model": settings.GROQ_CHAT_MODEL,
            "embedding_dimensions": None,
        }

    except OpenAINotConfiguredError as exc:
        return {
            "ok": False,
            "message": exc.message,
            "model": settings.GROQ_CHAT_MODEL,
            "embedding_dimensions": None,
        }


def test_openai_connection() -> Dict[str, Any]:
    return test_groq_connection()
