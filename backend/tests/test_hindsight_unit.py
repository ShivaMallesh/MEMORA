import uuid
from types import SimpleNamespace

import pytest

from app.services import hindsight_service


def test_bank_id_deterministic_and_isolated():
    u1 = uuid.UUID("7827c906-0236-465b-9fc3-6e3c22574057")
    u2 = uuid.UUID("4315c044-a6b5-4ead-9df9-dc64817574d2")
    assert hindsight_service.get_user_bank_id(u1) == "memora_7827c9060236465b9fc36e3c22574057"
    assert hindsight_service.get_user_bank_id(str(u1)) == "memora_7827c9060236465b9fc36e3c22574057"
    assert hindsight_service.get_user_bank_id(u1) != hindsight_service.get_user_bank_id(u2)
    assert "-" not in hindsight_service.get_user_bank_id(u1)


def test_greeting_and_sensitive_filters():
    assert hindsight_service.is_meaningless_greeting("hi") is True
    assert hindsight_service.is_meaningless_greeting("Hello!!") is True
    assert hindsight_service.is_meaningless_greeting("Thanks") is True
    assert (
        hindsight_service.is_meaningless_greeting(
            "We prefer educational Instagram carousels for startup founders."
        )
        is False
    )

    assert hindsight_service.contains_sensitive_data("my key is sk-abcdefghijklmnopqrstuv") is True
    assert hindsight_service.contains_sensitive_data("gsk_1234567890abcdef1234567890") is True
    assert hindsight_service.contains_sensitive_data("password = supersecret123") is True
    assert (
        hindsight_service.contains_sensitive_data(
            "postgresql://user:pass123@db.example.com:5432/memora"
        )
        is True
    )
    assert (
        hindsight_service.contains_sensitive_data(
            "Prioritize actionable technology and startup advice in Instagram carousels."
        )
        is False
    )


def test_relevance_filtering():
    high_sem = {"scores": {"final": 0.9, "semantic": 0.65, "keyword": 0.4, "reranker": None}}
    low_noise = {"scores": {"final": 0.1, "semantic": 0.12, "keyword": 0.05, "reranker": None}}
    kw_match = {"scores": {"final": 0.5, "semantic": 0.15, "keyword": 0.55, "reranker": None}}
    assert hindsight_service._is_relevant_recall_item(high_sem) is True
    assert hindsight_service._is_relevant_recall_item(low_noise) is False
    assert hindsight_service._is_relevant_recall_item(kw_match) is True


def test_retain_guardrails_skip_greetings_sensitive_and_duplicates(monkeypatch):
    uid = uuid.uuid4()

    greeting_res = hindsight_service.retain_conversation_turn(
        user_id=uid,
        user_message="hi",
        assistant_response="Hello! How can I help?",
        session_id="s1",
    )
    assert greeting_res["retained"] is False
    assert greeting_res["status"] == "skipped_greeting"

    sensitive_res = hindsight_service.retain_conversation_turn(
        user_id=uid,
        user_message="Here is my API key sk-1234567890abcdefghijklmnop",
        assistant_response="Do not share keys.",
        session_id="s1",
    )
    assert sensitive_res["retained"] is False
    assert sensitive_res["status"] == "skipped_sensitive"

    called = {"count": 0}

    def fake_retain(**kwargs):
        called["count"] += 1
        return {
            "retained": True,
            "status": "retained",
            "bank_id": hindsight_service.get_user_bank_id(uid),
            "items_count": 1,
            "operation_id": None,
            "error": None,
            "reason": None,
        }

    monkeypatch.setattr(hindsight_service, "retain_user_memory", fake_retain)

    first = hindsight_service.retain_conversation_turn(
        user_id=uid,
        user_message="We prefer educational Instagram carousels for startup founders.",
        assistant_response="Great, focusing on Instagram carousels.",
        session_id="s-dup",
    )
    second = hindsight_service.retain_conversation_turn(
        user_id=uid,
        user_message="We prefer educational Instagram carousels for startup founders.",
        assistant_response="Great, focusing on Instagram carousels.",
        session_id="s-dup",
    )
    assert first["retained"] is True
    assert second["retained"] is False
    assert second["status"] == "skipped_duplicate"
    assert called["count"] == 1


def test_graceful_failure_when_hindsight_errors(monkeypatch):
    uid = uuid.uuid4()

    def boom(*args, **kwargs):
        raise TimeoutError("simulated timeout")

    monkeypatch.setattr(hindsight_service, "_run_async_coro", boom)
    fake_settings = SimpleNamespace(
        is_hindsight_configured=True,
        HINDSIGHT_API_URL="https://api.hindsight.ai",
        HINDSIGHT_API_KEY="hs_fake_secret_token_value",
        HINDSIGHT_TIMEOUT_SECONDS=5.0,
        HINDSIGHT_RETAIN_TIMEOUT_SECONDS=5.0,
    )
    monkeypatch.setattr(hindsight_service, "get_settings", lambda: fake_settings)

    recall_out = hindsight_service.recall_user_memories_detailed(uid, "carousel ideas")
    assert recall_out["ok"] is False
    assert recall_out["memories"] == []
    assert "hs_fake_secret_token_value" not in (recall_out["error"] or "")

    reflect_out = hindsight_service.reflect_user_memory_detailed(uid, "what does user prefer?")
    assert reflect_out["ok"] is False
    assert reflect_out["text"] is None

    retain_out = hindsight_service.retain_user_memory(uid, "Prefer practical tone.")
    assert retain_out["retained"] is False
    assert retain_out["status"] == "failed"

    overview = hindsight_service.get_user_hindsight_overview(uid)
    assert overview["connected"] is False
    assert overview["bank_id"] == hindsight_service.get_user_bank_id(uid)
