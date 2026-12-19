from __future__ import annotations

import asyncio
import hashlib
import logging
import re
import threading
import time
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, TypeVar
from uuid import UUID

import aiohttp
from hindsight_client import Hindsight
from hindsight_client_api.exceptions import ApiException

from app.core.config import get_settings

logger = logging.getLogger(__name__)

T = TypeVar("T")

_ENSURED_BANKS: set[str] = set()
_ENSURED_LOCK = threading.Lock()

# Tracks recently retained message fingerprints per (bank_id, session_scope) to avoid duplicate writes.
_RECENT_RETAINS: dict[str, deque[str]] = defaultdict(lambda: deque(maxlen=50))
_RETAIN_DEDUP_LOCK = threading.Lock()

# Ring buffer of recent MEMORA-initiated Hindsight lifecycle operations per bank for observability.
_RECENT_OPERATIONS: dict[str, deque[dict[str, Any]]] = defaultdict(lambda: deque(maxlen=40))
_OPS_LOCK = threading.Lock()

_TRIVIAL_GREETINGS = {
    "hi",
    "hii",
    "hiii",
    "hello",
    "hey",
    "hlo",
    "yo",
    "sup",
    "ok",
    "okay",
    "k",
    "thanks",
    "thank you",
    "thx",
    "ty",
    "bye",
    "goodbye",
    "good morning",
    "good afternoon",
    "good evening",
    "good night",
    "ping",
    "test",
    "testing",
    "yes",
    "no",
    "yep",
    "nope",
    "cool",
    "nice",
    "great",
    "sounds good",
}

_SENSITIVE_PATTERNS = [
    re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b"),
    re.compile(r"\bgsk_[A-Za-z0-9_-]{16,}\b"),
    re.compile(r"\bAIza[A-Za-z0-9_-]{20,}\b"),
    re.compile(r"\bghp_[A-Za-z0-9]{20,}\b"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"),
    re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----"),
    re.compile(r"\bpostgres(?:ql)?://[^:\s]+:[^@\s]+@", re.IGNORECASE),
    re.compile(
        r"\b(?:password|passphrase|api[_-]?key|secret[_-]?key|access[_-]?token|bearer[_-]?token)\b\s*(?:is|=|:)\s*['\"]?[A-Za-z0-9._\-+/=]{6,}",
        re.IGNORECASE,
    ),
]

_RETAIN_MISSION = (
    "Extract and preserve durable, user-specific content strategy knowledge: "
    "brand identity, brand voice and tone, target audience, preferred content formats and platforms, "
    "topics of interest, topics or claims to avoid, business goals, user feedback and corrections, "
    "strategy decisions, and content performance outcomes. Ignore trivial greetings and never extract "
    "credentials, passwords, tokens, or API keys."
)

_REFLECT_MISSION = (
    "Synthesize what the user prefers, their brand identity and audience, content formats and tone, "
    "topics to avoid, evolving requirements, feedback, and what strategies succeeded or failed so "
    "MEMORA produces deeply personalized, consistent content strategy recommendations."
)

_BRAND_PREFERENCES_QUERY = (
    "brand identity target audience brand voice tone preferred content formats platforms "
    "topics of interest topics to avoid business goals user feedback corrections strategy decisions"
)


def get_user_bank_id(user_id: UUID | str) -> str:
    """Return the deterministic, user-isolated Hindsight bank ID: memora_<uuid_without_hyphens>."""
    return f"memora_{UUID(str(user_id)).hex}"


def _sanitize_error(exc: Exception) -> str:
    """Produce a concise error description without exposing credentials or headers."""
    settings = get_settings()
    raw = str(exc).strip() or type(exc).__name__
    key = (settings.HINDSIGHT_API_KEY or "").strip()
    if key:
        raw = raw.replace(key, "[REDACTED]")
    raw = re.sub(r"Bearer\s+[A-Za-z0-9._\-+/=]+", "Bearer [REDACTED]", raw, flags=re.IGNORECASE)
    if len(raw) > 260:
        raw = raw[:257] + "..."
    if isinstance(exc, (asyncio.TimeoutError, TimeoutError)):
        return "Hindsight request timed out."
    status = getattr(exc, "status", None)
    if status == 401:
        return "Hindsight authentication failed (HTTP 401)."
    if status == 403:
        return "Hindsight access denied (HTTP 403)."
    if status == 404:
        return "Hindsight bank or resource not found (HTTP 404)."
    if status in (429, 503):
        return f"Hindsight service temporarily busy (HTTP {status})."
    return f"{type(exc).__name__}: {raw}"


def _record_operation(
    bank_id: str,
    operation_type: str,
    status: str,
    summary: str,
    items_count: int = 0,
    error: str | None = None,
) -> None:
    entry = {
        "id": f"memora-op-{int(time.time() * 1000)}-{operation_type}",
        "source": "memora",
        "operation_type": operation_type,
        "status": status,
        "items_count": items_count,
        "summary": summary[:180],
        "error": error,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    with _OPS_LOCK:
        _RECENT_OPERATIONS[bank_id].appendleft(entry)


def get_recent_local_operations(bank_id: str, limit: int = 15) -> list[dict[str, Any]]:
    with _OPS_LOCK:
        return list(_RECENT_OPERATIONS.get(bank_id, []))[:limit]


def _run_async_coro(coro_factory: Callable[[], Awaitable[T]]) -> T:
    """Execute an async coroutine cleanly whether or not an event loop is active."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro_factory())

    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(lambda: asyncio.run(coro_factory())).result()


async def _with_client(
    fn: Callable[[Hindsight], Awaitable[T]],
    timeout: float | None = None,
    max_attempts: int = 2,
) -> T:
    settings = get_settings()
    if not settings.is_hindsight_configured:
        raise RuntimeError("Hindsight API credentials are not configured.")

    effective_timeout = timeout or settings.HINDSIGHT_TIMEOUT_SECONDS
    client = Hindsight(
        base_url=settings.HINDSIGHT_API_URL.strip(),
        api_key=settings.HINDSIGHT_API_KEY.strip(),
        timeout=effective_timeout,
        user_agent="memora-strategy-agent/1.0",
        max_attempts=max_attempts,
    )
    try:
        return await fn(client)
    finally:
        try:
            await client.aclose()
        except Exception:
            pass
        await asyncio.sleep(0)


async def _ensure_user_bank_async(client: Hindsight, bank_id: str) -> bool:
    """Ensure the user's private Hindsight bank exists. Returns True if newly created."""
    with _ENSURED_LOCK:
        if bank_id in _ENSURED_BANKS:
            return False

    try:
        await client.aget_bank_config(bank_id)
        with _ENSURED_LOCK:
            _ENSURED_BANKS.add(bank_id)
        return False
    except Exception as exc:
        status = getattr(exc, "status", None)
        if status != 404:
            raise

    await client.acreate_bank(
        bank_id=bank_id,
        retain_mission=_RETAIN_MISSION,
        reflect_mission=_REFLECT_MISSION,
        enable_observations=True,
        enable_text_search=True,
        enable_temporal_retrieval=True,
        enable_graph_retrieval=True,
        enable_reranking=True,
    )
    with _ENSURED_LOCK:
        _ENSURED_BANKS.add(bank_id)
    _record_operation(
        bank_id=bank_id,
        operation_type="ensure_bank",
        status="completed",
        summary=f"Created isolated Hindsight bank {bank_id}",
    )
    return True


def ensure_user_bank(user_id: UUID | str) -> dict[str, Any]:
    """Ensure the authenticated user's isolated Hindsight bank exists."""
    bank_id = get_user_bank_id(user_id)
    settings = get_settings()
    if not settings.is_hindsight_configured:
        return {
            "ok": False,
            "configured": False,
            "bank_id": bank_id,
            "created": False,
            "error": "Hindsight API key is not configured.",
        }

    async def _run() -> bool:
        return await _with_client(lambda c: _ensure_user_bank_async(c, bank_id))

    try:
        created = _run_async_coro(_run)
        return {
            "ok": True,
            "configured": True,
            "bank_id": bank_id,
            "created": created,
            "error": None,
        }
    except Exception as exc:
        err = _sanitize_error(exc)
        logger.warning("Hindsight ensure_user_bank failed for %s: %s", bank_id, err)
        return {
            "ok": False,
            "configured": True,
            "bank_id": bank_id,
            "created": False,
            "error": err,
        }


def contains_sensitive_data(text: str) -> bool:
    if not text:
        return False
    return any(pattern.search(text) for pattern in _SENSITIVE_PATTERNS)


def is_meaningless_greeting(text: str) -> bool:
    cleaned = re.sub(r"[^\w\s]", "", (text or "").strip().lower())
    cleaned = re.sub(r"\s+", " ", cleaned)
    if not cleaned:
        return True
    if cleaned in _TRIVIAL_GREETINGS:
        return True
    return len(cleaned) <= 4 and cleaned.isalpha()


def _fingerprint(text: str) -> str:
    normalized = re.sub(r"\s+", " ", (text or "").strip().lower())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:24]


def _serialize_recall_item(item: Any) -> dict[str, Any]:
    scores_obj = getattr(item, "scores", None)
    scores_dict: dict[str, float | None] | None = None
    if scores_obj is not None:
        scores_dict = {
            "final": round(float(scores_obj.final), 4) if scores_obj.final is not None else None,
            "semantic": round(float(scores_obj.semantic), 4) if scores_obj.semantic is not None else None,
            "keyword": round(float(scores_obj.keyword), 4) if scores_obj.keyword is not None else None,
            "reranker": round(float(scores_obj.reranker), 4) if scores_obj.reranker is not None else None,
        }

    return {
        "id": item.id,
        "text": item.text,
        "type": item.type or "world",
        "context": item.context,
        "entities": list(item.entities or []),
        "tags": list(item.tags or []),
        "mentioned_at": item.mentioned_at,
        "occurred_start": item.occurred_start,
        "occurred_end": item.occurred_end,
        "document_id": item.document_id,
        "scores": scores_dict,
        "source": "hindsight",
    }


def _is_relevant_recall_item(item_dict: dict[str, Any]) -> bool:
    """Filter out weak noise matches while keeping strong semantic, keyword, or observation hits."""
    scores = item_dict.get("scores")
    if not scores:
        return True
    sem = scores.get("semantic")
    kw = scores.get("keyword")
    rerank = scores.get("reranker")
    if rerank is not None and rerank < 0.15:
        return False
    if sem is not None and sem < 0.18 and (kw is None or kw < 0.18):
        return False
    return True


def retain_user_memory(
    user_id: UUID | str,
    content: str,
    context: str = "MEMORA assistant conversation",
    tags: list[str] | None = None,
    document_id: str | None = None,
    metadata: dict[str, str] | None = None,
    update_mode: str | None = None,
    dedup_scope: str | None = None,
) -> dict[str, Any]:
    """Store substantive memory in the authenticated user's isolated Hindsight bank."""
    bank_id = get_user_bank_id(user_id)
    settings = get_settings()

    if not content or not content.strip():
        return {
            "retained": False,
            "status": "skipped_empty",
            "bank_id": bank_id,
            "items_count": 0,
            "operation_id": None,
            "error": None,
            "reason": "Empty content skipped.",
        }

    if contains_sensitive_data(content):
        _record_operation(
            bank_id=bank_id,
            operation_type="retain",
            status="skipped_sensitive",
            summary="Blocked retention of sensitive credential-like content",
        )
        return {
            "retained": False,
            "status": "skipped_sensitive",
            "bank_id": bank_id,
            "items_count": 0,
            "operation_id": None,
            "error": None,
            "reason": "Skipped retaining content containing API keys, passwords, or tokens.",
        }

    if not settings.is_hindsight_configured:
        return {
            "retained": False,
            "status": "unconfigured",
            "bank_id": bank_id,
            "items_count": 0,
            "operation_id": None,
            "error": "Hindsight API key is not configured.",
            "reason": None,
        }

    if dedup_scope:
        fp = _fingerprint(content)
        scope_key = f"{bank_id}:{dedup_scope}"
        with _RETAIN_DEDUP_LOCK:
            if fp in _RECENT_RETAINS[scope_key]:
                _record_operation(
                    bank_id=bank_id,
                    operation_type="retain",
                    status="skipped_duplicate",
                    summary="Skipped duplicate memory retention in current session",
                )
                return {
                    "retained": False,
                    "status": "skipped_duplicate",
                    "bank_id": bank_id,
                    "items_count": 0,
                    "operation_id": None,
                    "error": None,
                    "reason": "Duplicate interaction skipped.",
                }

    async def _run():
        async def _op(client: Hindsight):
            await _ensure_user_bank_async(client, bank_id)
            return await client.aretain(
                bank_id=bank_id,
                content=content.strip(),
                context=context,
                document_id=document_id,
                metadata=metadata,
                tags=tags or ["memora", "conversation"],
                update_mode=update_mode,
                retain_async=False,
            )

        return await _with_client(
            _op,
            timeout=settings.HINDSIGHT_RETAIN_TIMEOUT_SECONDS,
            max_attempts=1,
        )

    try:
        res = _run_async_coro(_run)
        success = bool(getattr(res, "success", False))
        items_count = int(getattr(res, "items_count", 0) or 0)
        operation_id = getattr(res, "operation_id", None)
        if success and dedup_scope:
            fp = _fingerprint(content)
            scope_key = f"{bank_id}:{dedup_scope}"
            with _RETAIN_DEDUP_LOCK:
                _RECENT_RETAINS[scope_key].append(fp)

        status_label = "retained" if success else "failed"
        _record_operation(
            bank_id=bank_id,
            operation_type="retain",
            status=status_label,
            items_count=items_count,
            summary=f"Retained {context}",
            error=None if success else "Hindsight returned success=False",
        )
        return {
            "retained": success,
            "status": status_label,
            "bank_id": bank_id,
            "items_count": items_count,
            "operation_id": operation_id,
            "error": None if success else "Hindsight retain returned success=False.",
            "reason": None,
        }
    except Exception as exc:
        err = _sanitize_error(exc)
        logger.warning("Hindsight retain failed for %s: %s", bank_id, err)
        _record_operation(
            bank_id=bank_id,
            operation_type="retain",
            status="failed",
            summary=f"Retain failed ({context})",
            error=err,
        )
        return {
            "retained": False,
            "status": "failed",
            "bank_id": bank_id,
            "items_count": 0,
            "operation_id": None,
            "error": err,
            "reason": None,
        }


def retain_conversation_turn(
    user_id: UUID | str,
    user_message: str,
    assistant_response: str,
    mode: str = "strategy",
    intent: str | None = None,
    ideas: list[dict[str, Any]] | None = None,
    session_id: str | None = None,
) -> dict[str, Any]:
    """Retain a substantive MEMORA strategy conversation turn with guardrails."""
    bank_id = get_user_bank_id(user_id)
    cleaned_user = (user_message or "").strip()

    if is_meaningless_greeting(cleaned_user):
        _record_operation(
            bank_id=bank_id,
            operation_type="retain",
            status="skipped_greeting",
            summary="Skipped retaining trivial greeting",
        )
        return {
            "retained": False,
            "status": "skipped_greeting",
            "bank_id": bank_id,
            "items_count": 0,
            "operation_id": None,
            "error": None,
            "reason": "Skipped meaningless greeting.",
        }

    if contains_sensitive_data(cleaned_user):
        _record_operation(
            bank_id=bank_id,
            operation_type="retain",
            status="skipped_sensitive",
            summary="Blocked retention of sensitive user input",
        )
        return {
            "retained": False,
            "status": "skipped_sensitive",
            "bank_id": bank_id,
            "items_count": 0,
            "operation_id": None,
            "error": None,
            "reason": "Skipped retaining input containing sensitive credentials.",
        }

    msg_fp = _fingerprint(cleaned_user)
    dedup_scope = f"session:{session_id or 'default'}"
    with _RETAIN_DEDUP_LOCK:
        if msg_fp in _RECENT_RETAINS[f"{bank_id}:{dedup_scope}"]:
            _record_operation(
                bank_id=bank_id,
                operation_type="retain",
                status="skipped_duplicate",
                summary="Skipped duplicate prompt in same session",
            )
            return {
                "retained": False,
                "status": "skipped_duplicate",
                "bank_id": bank_id,
                "items_count": 0,
                "operation_id": None,
                "error": None,
                "reason": "Duplicate message already retained in this session.",
            }

    trimmed_assistant = (assistant_response or "").strip()
    if contains_sensitive_data(trimmed_assistant):
        trimmed_assistant = "[Assistant response omitted from memory due to sensitive token pattern]"

    idea_titles = [
        f"- {item.get('title')} ({item.get('platform', 'General')} / {item.get('topic', 'Strategy')})"
        for item in (ideas or [])[:4]
        if isinstance(item, dict) and item.get("title")
    ]
    ideas_block = ("\nRecommended ideas:\n" + "\n".join(idea_titles)) if idea_titles else ""

    payload = (
        f"MEMORA User Input (mode={mode}, intent={intent or mode}):\n"
        f"{cleaned_user[:2500]}\n\n"
        f"MEMORA Strategy Response Summary:\n"
        f"{trimmed_assistant[:1400]}"
        f"{ideas_block}"
    )

    doc_id = f"memora_chat_{session_id}_{msg_fp[:10]}" if session_id else f"memora_chat_{msg_fp[:14]}"
    tags = ["memora", "conversation", mode]
    if intent and intent not in tags:
        tags.append(intent)

    result = retain_user_memory(
        user_id=user_id,
        content=payload,
        context=f"MEMORA {mode} conversation",
        tags=tags,
        document_id=doc_id,
        metadata={
            "source": "memora",
            "mode": mode,
            "intent": intent or mode,
        },
        update_mode="replace",
        dedup_scope=None,
    )
    if result.get("retained"):
        with _RETAIN_DEDUP_LOCK:
            _RECENT_RETAINS[f"{bank_id}:{dedup_scope}"].append(msg_fp)
    return result


def retain_brand_profile_memory(user_id: UUID | str, brand: Any) -> dict[str, Any]:
    """Sync saved Brand Voice profile into the user's private Hindsight bank."""
    pillars = ", ".join(brand.content_pillars or []) or "None specified"
    avoid = ", ".join(brand.avoid_topics or []) or "None specified"
    content = (
        f"User Brand Identity & Voice Profile:\n"
        f"- Brand Name: {brand.brand_name}\n"
        f"- Industry: {brand.industry}\n"
        f"- Target Audience: {brand.target_audience}\n"
        f"- Brand Voice & Tone: {brand.tone_of_voice}\n"
        f"- Writing Guidelines: {brand.writing_guidelines or 'None'}\n"
        f"- Core Content Pillars: {pillars}\n"
        f"- Topics & Styles to Avoid: {avoid}\n"
        f"- Reference Sample Copy: {(brand.sample_copy or '')[:600]}"
    )
    return retain_user_memory(
        user_id=user_id,
        content=content,
        context="MEMORA brand voice profile",
        tags=["memora", "brand_profile", "preferences"],
        document_id="memora_brand_profile",
        metadata={"source": "memora", "entity_type": "brand_profile"},
        update_mode="replace",
    )


def retain_content_outcome_memory(user_id: UUID | str, item: Any) -> dict[str, Any]:
    """Retain content record and performance metrics in the user's private Hindsight bank."""
    topics = ", ".join(t.name for t in (item.topics or [])) or "General"
    metrics = getattr(item, "metrics", None)
    perf = ""
    if metrics:
        perf = (
            f"Performance metrics: views={metrics.views}, likes={metrics.likes}, "
            f"comments={metrics.comments}, shares={metrics.shares}, "
            f"engagement_rate={round(float(metrics.engagement_rate), 2)}%."
        )
    content = (
        f"User Content Record ({item.status}):\n"
        f"Title: {item.title}\n"
        f"Platform: {item.platform} | Format: {item.content_type}\n"
        f"Topics: {topics}\n"
        f"Summary: {item.summary or ''}\n"
        f"{perf}"
    )
    return retain_user_memory(
        user_id=user_id,
        content=content,
        context=f"MEMORA content item ({item.platform}, {item.status})",
        tags=["memora", "content", item.platform.lower(), item.status],
        document_id=f"memora_content_{item.id}",
        metadata={
            "source": "memora",
            "entity_type": "content",
            "platform": item.platform,
            "status": item.status,
        },
        update_mode="replace",
    )


def recall_user_memories_detailed(
    user_id: UUID | str,
    query: str,
    max_tokens: int = 1400,
    include_brand_preferences: bool = True,
    limit: int = 12,
) -> dict[str, Any]:
    """
    Recall relevant memories from the user's isolated Hindsight bank.
    Combines query-contextual recall with brand/preference recall and filters noise.
    """
    bank_id = get_user_bank_id(user_id)
    settings = get_settings()

    if not settings.is_hindsight_configured:
        return {
            "ok": False,
            "status": "unconfigured",
            "bank_id": bank_id,
            "memories": [],
            "error": "Hindsight API key is not configured.",
        }

    cleaned_query = (query or "").strip()
    if not cleaned_query:
        return {
            "ok": True,
            "status": "connected",
            "bank_id": bank_id,
            "memories": [],
            "error": None,
        }

    async def _run():
        async def _op(client: Hindsight):
            await _ensure_user_bank_async(client, bank_id)
            tasks = [
                client.arecall(
                    bank_id=bank_id,
                    query=cleaned_query,
                    budget="mid",
                    max_tokens=max_tokens,
                    include_entities=True,
                )
            ]
            if include_brand_preferences and cleaned_query.lower() != _BRAND_PREFERENCES_QUERY.lower():
                tasks.append(
                    client.arecall(
                        bank_id=bank_id,
                        query=_BRAND_PREFERENCES_QUERY,
                        budget="low",
                        max_tokens=900,
                        include_entities=False,
                    )
                )
            return await asyncio.gather(*tasks, return_exceptions=True)

        return await _with_client(_op, timeout=settings.HINDSIGHT_TIMEOUT_SECONDS, max_attempts=2)

    try:
        responses = _run_async_coro(_run)
        seen_ids: set[str] = set()
        seen_texts: set[str] = set()
        merged: list[dict[str, Any]] = []
        partial_errors: list[str] = []

        for idx, resp in enumerate(responses):
            if isinstance(resp, Exception):
                partial_errors.append(_sanitize_error(resp))
                continue
            origin = "query_recall" if idx == 0 else "preference_recall"
            for item in getattr(resp, "results", []) or []:
                item_dict = _serialize_recall_item(item)
                if not _is_relevant_recall_item(item_dict):
                    continue
                norm_text = re.sub(r"\s+", " ", item_dict["text"].strip().lower())
                if item_dict["id"] in seen_ids or norm_text in seen_texts:
                    continue
                seen_ids.add(item_dict["id"])
                seen_texts.add(norm_text)
                item_dict["recall_origin"] = origin
                merged.append(item_dict)

        if len(merged) == 0 and len(partial_errors) == len(responses):
            err = partial_errors[0]
            _record_operation(
                bank_id=bank_id,
                operation_type="recall",
                status="failed",
                summary=f"Recall failed for query '{cleaned_query[:60]}'",
                error=err,
            )
            return {
                "ok": False,
                "status": "error",
                "bank_id": bank_id,
                "memories": [],
                "error": err,
            }

        merged.sort(
            key=lambda m: (
                1 if m.get("type") == "observation" else 0,
                (m.get("scores") or {}).get("final") or 0.0,
            ),
            reverse=True,
        )
        capped = merged[:limit]
        _record_operation(
            bank_id=bank_id,
            operation_type="recall",
            status="completed",
            items_count=len(capped),
            summary=f"Recalled {len(capped)} memories for '{cleaned_query[:70]}'",
        )
        return {
            "ok": True,
            "status": "connected",
            "bank_id": bank_id,
            "memories": capped,
            "error": None,
        }
    except Exception as exc:
        err = _sanitize_error(exc)
        logger.warning("Hindsight recall failed for %s: %s", bank_id, err)
        _record_operation(
            bank_id=bank_id,
            operation_type="recall",
            status="failed",
            summary=f"Recall failed for '{cleaned_query[:70]}'",
            error=err,
        )
        return {
            "ok": False,
            "status": "error",
            "bank_id": bank_id,
            "memories": [],
            "error": err,
        }


def recall_user_memories(
    user_id: UUID | str,
    query: str,
    max_tokens: int = 1500,
) -> list[dict[str, Any]]:
    """Retrieve relevant memories from the user's private bank."""
    return recall_user_memories_detailed(
        user_id=user_id,
        query=query,
        max_tokens=max_tokens,
    )["memories"]


def reflect_user_memory_detailed(
    user_id: UUID | str,
    query: str,
    context: str | None = None,
    max_tokens: int = 900,
) -> dict[str, Any]:
    """Run Hindsight reflect on the user's isolated bank with abstain and evidence tracking."""
    bank_id = get_user_bank_id(user_id)
    settings = get_settings()

    if not settings.is_hindsight_configured:
        return {
            "ok": False,
            "abstained": True,
            "text": None,
            "based_on": [],
            "bank_id": bank_id,
            "error": "Hindsight API key is not configured.",
        }

    if not query or not query.strip():
        return {
            "ok": True,
            "abstained": True,
            "text": None,
            "based_on": [],
            "bank_id": bank_id,
            "error": None,
        }

    async def _run():
        async def _op(client: Hindsight):
            await _ensure_user_bank_async(client, bank_id)
            return await client.areflect(
                bank_id=bank_id,
                query=query.strip(),
                context=context,
                budget="low",
                max_tokens=max_tokens,
                include_facts=True,
                abstain=True,
            )

        return await _with_client(_op, timeout=settings.HINDSIGHT_TIMEOUT_SECONDS, max_attempts=2)

    try:
        res = _run_async_coro(_run)
        abstained = bool(getattr(res, "abstained", False))
        text = (getattr(res, "text", None) or "").strip() or None
        based_on_items: list[dict[str, Any]] = []
        based_on = getattr(res, "based_on", None)
        if based_on and getattr(based_on, "memories", None):
            for fact in based_on.memories[:10]:
                based_on_items.append(
                    {
                        "id": fact.id,
                        "text": fact.text,
                        "type": fact.type or "world",
                        "context": fact.context,
                        "tags": list(fact.tags or []),
                    }
                )

        if abstained or not text:
            _record_operation(
                bank_id=bank_id,
                operation_type="reflect",
                status="abstained",
                summary="Reflection abstained (no relevant long-term memory yet)",
            )
            return {
                "ok": True,
                "abstained": True,
                "text": None,
                "based_on": [],
                "bank_id": bank_id,
                "error": None,
            }

        _record_operation(
            bank_id=bank_id,
            operation_type="reflect",
            status="completed",
            items_count=len(based_on_items),
            summary=f"Reflected using {len(based_on_items)} Hindsight facts",
        )
        return {
            "ok": True,
            "abstained": False,
            "text": text,
            "based_on": based_on_items,
            "bank_id": bank_id,
            "error": None,
        }
    except Exception as exc:
        err = _sanitize_error(exc)
        logger.warning("Hindsight reflect failed for %s: %s", bank_id, err)
        _record_operation(
            bank_id=bank_id,
            operation_type="reflect",
            status="failed",
            summary="Reflection failed",
            error=err,
        )
        return {
            "ok": False,
            "abstained": True,
            "text": None,
            "based_on": [],
            "bank_id": bank_id,
            "error": err,
        }


def reflect_user_memory(
    user_id: UUID | str,
    query: str,
    context: str | None = None,
    max_tokens: int = 1000,
) -> str | None:
    """Generate deeper insights using the user's stored memories."""
    return reflect_user_memory_detailed(
        user_id=user_id,
        query=query,
        context=context,
        max_tokens=max_tokens,
    )["text"]


def get_user_hindsight_overview(
    user_id: UUID | str,
    memory_limit: int = 50,
    ensure_bank: bool = True,
) -> dict[str, Any]:
    """Return connection status, bank ID, memory counts, stored units, and recent operations."""
    bank_id = get_user_bank_id(user_id)
    settings = get_settings()

    if not settings.is_hindsight_configured:
        return {
            "configured": False,
            "connected": False,
            "api_url": settings.HINDSIGHT_API_URL,
            "api_version": None,
            "bank_id": bank_id,
            "bank_exists": False,
            "total_memories": 0,
            "total_documents": 0,
            "total_observations": 0,
            "nodes_by_fact_type": {},
            "pending_operations": 0,
            "failed_operations": 0,
            "last_memory_write_at": None,
            "last_consolidated_at": None,
            "memories": [],
            "recent_operations": get_recent_local_operations(bank_id),
            "error": "Hindsight API key is not configured in backend/.env.",
        }

    async def _run():
        async def _op(client: Hindsight):
            if ensure_bank:
                await _ensure_user_bank_async(client, bank_id)

            version_task = client.aget_version()
            stats_task = client.banks.get_agent_stats(bank_id)
            memories_task = client.alist_memories(bank_id=bank_id, limit=memory_limit, offset=0)
            ops_task = client.operations.list_operations(bank_id=bank_id, limit=15)
            return await asyncio.gather(
                version_task, stats_task, memories_task, ops_task, return_exceptions=True
            )

        return await _with_client(_op, timeout=settings.HINDSIGHT_TIMEOUT_SECONDS, max_attempts=2)

    try:
        version_res, stats_res, memories_res, ops_res = _run_async_coro(_run)

        if isinstance(stats_res, Exception) and getattr(stats_res, "status", None) == 404 and not ensure_bank:
            api_ver = getattr(version_res, "api_version", None) if not isinstance(version_res, Exception) else None
            return {
                "configured": True,
                "connected": not isinstance(version_res, Exception),
                "api_url": settings.HINDSIGHT_API_URL,
                "api_version": api_ver,
                "bank_id": bank_id,
                "bank_exists": False,
                "total_memories": 0,
                "total_documents": 0,
                "total_observations": 0,
                "nodes_by_fact_type": {},
                "pending_operations": 0,
                "failed_operations": 0,
                "last_memory_write_at": None,
                "last_consolidated_at": None,
                "memories": [],
                "recent_operations": get_recent_local_operations(bank_id),
                "error": None,
            }

        if isinstance(stats_res, Exception) and isinstance(memories_res, Exception):
            raise stats_res

        api_ver = getattr(version_res, "api_version", None) if not isinstance(version_res, Exception) else None

        total_nodes = 0
        total_docs = 0
        total_obs = 0
        nodes_by_type: dict[str, int] = {}
        pending_ops = 0
        failed_ops = 0
        last_write = None
        last_consolidated = None
        if not isinstance(stats_res, Exception):
            total_nodes = int(getattr(stats_res, "total_nodes", 0) or 0)
            total_docs = int(getattr(stats_res, "total_documents", 0) or 0)
            total_obs = int(getattr(stats_res, "total_observations", 0) or 0)
            nodes_by_type = dict(getattr(stats_res, "nodes_by_fact_type", {}) or {})
            pending_ops = int(getattr(stats_res, "pending_operations", 0) or 0)
            failed_ops = int(getattr(stats_res, "failed_operations", 0) or 0)
            last_write = getattr(stats_res, "last_memory_write_at", None)
            last_consolidated = getattr(stats_res, "last_consolidated_at", None)

        memories_list: list[dict[str, Any]] = []
        if not isinstance(memories_res, Exception):
            for item in getattr(memories_res, "items", []) or []:
                memories_list.append(
                    {
                        "id": item.id,
                        "text": item.text or "",
                        "type": item.fact_type or "world",
                        "context": item.context or "",
                        "entities": [e.strip() for e in (item.entities or "").split(",") if e.strip()]
                        if isinstance(item.entities, str)
                        else list(item.entities or []),
                        "tags": list(item.tags or []),
                        "mentioned_at": item.mentioned_at or item.var_date or None,
                        "document_id": item.document_id,
                        "source": "hindsight",
                    }
                )
            if total_nodes == 0:
                total_nodes = int(getattr(memories_res, "total", len(memories_list)) or 0)

        server_ops: list[dict[str, Any]] = []
        if not isinstance(ops_res, Exception):
            for op in getattr(ops_res, "operations", []) or []:
                op_type = op.operation_type or op.task_type
                server_ops.append(
                    {
                        "id": op.id,
                        "source": "hindsight_server",
                        "operation_type": op_type,
                        "status": op.status,
                        "items_count": int(op.items_count or 0),
                        "summary": f"Hindsight {op_type}" + (f" ({op.document_id})" if op.document_id else ""),
                        "error": op.error_message,
                        "timestamp": op.completed_at or op.updated_at or op.created_at,
                    }
                )

        combined_ops = get_recent_local_operations(bank_id, limit=15) + server_ops
        combined_ops.sort(key=lambda o: o.get("timestamp") or "", reverse=True)

        return {
            "configured": True,
            "connected": True,
            "api_url": settings.HINDSIGHT_API_URL,
            "api_version": api_ver,
            "bank_id": bank_id,
            "bank_exists": True,
            "total_memories": total_nodes,
            "total_documents": total_docs,
            "total_observations": total_obs,
            "nodes_by_fact_type": nodes_by_type,
            "pending_operations": pending_ops,
            "failed_operations": failed_ops,
            "last_memory_write_at": last_write,
            "last_consolidated_at": last_consolidated,
            "memories": memories_list,
            "recent_operations": combined_ops[:20],
            "error": None,
        }
    except Exception as exc:
        err = _sanitize_error(exc)
        logger.warning("Hindsight overview failed for %s: %s", bank_id, err)
        return {
            "configured": True,
            "connected": False,
            "api_url": settings.HINDSIGHT_API_URL,
            "api_version": None,
            "bank_id": bank_id,
            "bank_exists": False,
            "total_memories": 0,
            "total_documents": 0,
            "total_observations": 0,
            "nodes_by_fact_type": {},
            "pending_operations": 0,
            "failed_operations": 0,
            "last_memory_write_at": None,
            "last_consolidated_at": None,
            "memories": [],
            "recent_operations": get_recent_local_operations(bank_id),
            "error": err,
        }


def get_user_hindsight_summary(user_id: UUID | str, timeout: float = 5.0) -> dict[str, Any]:
    """Fast status and memory count summary for dashboard and health cards."""
    bank_id = get_user_bank_id(user_id)
    settings = get_settings()
    if not settings.is_hindsight_configured:
        return {
            "configured": False,
            "connected": False,
            "bank_id": bank_id,
            "total_memories": 0,
            "error": "Hindsight API key is not configured.",
        }

    async def _run():
        async def _op(client: Hindsight):
            await _ensure_user_bank_async(client, bank_id)
            return await client.banks.get_agent_stats(bank_id)

        return await _with_client(_op, timeout=timeout, max_attempts=1)

    try:
        stats = _run_async_coro(_run)
        return {
            "configured": True,
            "connected": True,
            "bank_id": bank_id,
            "total_memories": int(getattr(stats, "total_nodes", 0) or 0),
            "error": None,
        }
    except Exception as exc:
        err = _sanitize_error(exc)
        logger.warning("Hindsight summary failed for %s: %s", bank_id, err)
        return {
            "configured": True,
            "connected": False,
            "bank_id": bank_id,
            "total_memories": 0,
            "error": err,
        }


def test_hindsight_connection(user_id: UUID | str) -> dict[str, Any]:
    """Verify Hindsight API connectivity and the current user's isolated bank."""
    overview = get_user_hindsight_overview(user_id=user_id, memory_limit=5, ensure_bank=True)
    ok = bool(overview.get("configured") and overview.get("connected"))
    if ok:
        msg = (
            f"Connected to Hindsight v{overview.get('api_version') or 'unknown'}. "
            f"User bank {overview['bank_id']} ready ({overview['total_memories']} stored memories)."
        )
    else:
        msg = overview.get("error") or "Hindsight is not configured."
    return {
        "ok": ok,
        "message": msg,
        "bank_id": overview["bank_id"],
        "api_version": overview.get("api_version"),
        "total_memories": overview.get("total_memories", 0),
    }
