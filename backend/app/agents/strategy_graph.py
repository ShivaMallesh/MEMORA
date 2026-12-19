from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, TypedDict
from uuid import UUID

from langgraph.graph import END, START, StateGraph
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.entities import BrandProfile
from app.services.analytics_service import get_performance_analytics
from app.services.gap_service import compute_topic_coverage
from app.services.hindsight_service import (
    get_user_bank_id,
    recall_user_memories_detailed,
    reflect_user_memory_detailed,
    retain_conversation_turn,
)
from app.services.memory_service import (
    build_structured_memory_snapshot,
    search_semantic_memory,
)
from app.services.openai_client import chat_completion_json, get_groq_client

logger = logging.getLogger(__name__)


class StrategyAgentState(TypedDict, total=False):
    # Inputs
    user_id: str
    session_id: Optional[str]
    user_message: str
    mode: str
    chat_history: List[Dict[str, str]]
    extra_params: Dict[str, Any]

    # Node 1: Request understanding
    intent: str
    search_query: str
    target_platform: Optional[str]
    target_topic: Optional[str]

    # Node 2: Memory retrieval (Hindsight primary long-term + PostgreSQL/pgvector content memory)
    retrieved_memories: List[Dict[str, Any]]
    memory_retrieval_mode: str
    hindsight_bank_id: str
    hindsight_status: str
    hindsight_error: Optional[str]
    hindsight_memories: List[Dict[str, Any]]
    hindsight_reflection: Optional[str]
    hindsight_reflection_based_on: List[Dict[str, Any]]
    structured_history: List[Dict[str, Any]]
    total_contents: int

    # Node 3: Performance analysis
    performance_signals: Dict[str, Any]

    # Node 4: Topic gap detection
    topic_gaps: Dict[str, Any]

    # Node 5: Brand voice retrieval
    brand_voice: Dict[str, Any]

    # Node 6: Recommendation generation
    response_text: str
    ideas: List[Dict[str, Any]]
    planned_slots: List[Dict[str, Any]]
    reasoning_trace: Dict[str, Any]


def _make_workflow(db: Session) -> Any:
    """Compile the 6-node LangGraph workflow bound to the request DB session."""

    def understand_request(state: StrategyAgentState) -> StrategyAgentState:
        mode = state.get("mode", "strategy")
        user_msg = state["user_message"]
        extra = state.get("extra_params") or {}

        system_prompt = (
            "You are the Request Understanding module of MEMORA, an AI content strategy agent. "
            "Given the user prompt and requested mode, return JSON with keys: "
            "intent (one of: strategy_qa, idea_generation, performance_audit, repurpose, gap_analysis, weekly_plan), "
            "search_query (concise semantic search query to retrieve relevant memories, preferences, and past posts), "
            "target_platform (platform name or null), "
            "target_topic (specific topic string or null)."
        )

        parsed = chat_completion_json(
            system_prompt=system_prompt,
            user_prompt=(
                f"Mode: {mode}\n"
                f"Extra params: {json.dumps(extra)}\n"
                f"User request: {user_msg}"
            ),
            temperature=0.1,
            max_tokens=300,
        )

        return {
            "intent": str(parsed.get("intent") or mode),
            "search_query": str(parsed.get("search_query") or user_msg)[:400],
            "target_platform": parsed.get("target_platform") or extra.get("platform"),
            "target_topic": parsed.get("target_topic") or extra.get("focus_topic"),
        }

    def retrieve_memory(state: StrategyAgentState) -> StrategyAgentState:
        uid = UUID(state["user_id"])
        query = state.get("search_query") or state["user_message"]

        # 1. Hindsight long-term memory recall from this authenticated user's isolated bank.
        #    We query using both the user's current request/intent and durable brand/preference cues.
        combined_query = (
            f"{state['user_message']}\nFocus: {query}"
            if query.strip().lower() != state["user_message"].strip().lower()
            else state["user_message"]
        )
        hs_res = recall_user_memories_detailed(
            user_id=uid,
            query=combined_query[:600],
            max_tokens=1500,
            include_brand_preferences=True,
            limit=12,
        )

        # 2. Existing PostgreSQL / pgvector content retrieval (kept cleanly separate from Hindsight).
        memories, mode_used, _ = search_semantic_memory(
            db,
            uid,
            query=query,
            limit=6,
        )
        snapshot = build_structured_memory_snapshot(db, uid)

        return {
            "retrieved_memories": [m.model_dump(mode="json") for m in memories],
            "memory_retrieval_mode": mode_used,
            "hindsight_bank_id": hs_res["bank_id"],
            "hindsight_status": hs_res["status"],
            "hindsight_error": hs_res.get("error"),
            "hindsight_memories": hs_res["memories"],
            "structured_history": snapshot["recent_history"][:12],
            "total_contents": snapshot["total_contents"],
        }

    def analyze_performance(state: StrategyAgentState) -> StrategyAgentState:
        uid = UUID(state["user_id"])
        analytics = get_performance_analytics(db, uid, date_range="all")

        signals = {
            "total_records": analytics.total_records,
            "avg_engagement": analytics.avg_engagement,
            "total_views": analytics.total_views,
            "platform_comparison": [p.model_dump(mode="json") for p in analytics.platform_comparison],
            "top_topics": [t.model_dump(mode="json") for t in analytics.top_topics[:5]],
            "top_performing": [c.model_dump(mode="json") for c in analytics.top_performing[:3]],
            "underperforming": [c.model_dump(mode="json") for c in analytics.underperforming[:3]],
        }

        return {"performance_signals": signals}

    def detect_topic_gaps(state: StrategyAgentState) -> StrategyAgentState:
        uid = UUID(state["user_id"])
        gaps = compute_topic_coverage(db, uid)

        return {
            "topic_gaps": {
                "covered": [g.topic for g in gaps.covered_topics],
                "repeated": [
                    {"topic": g.topic, "count": g.post_count, "reason": g.reason}
                    for g in gaps.repeated_topics
                ],
                "low_coverage": [
                    {"topic": g.topic, "count": g.post_count, "reason": g.reason}
                    for g in gaps.low_coverage_topics
                ],
                "missing_pillars": [
                    {"topic": g.topic, "reason": g.reason}
                    for g in gaps.missing_topics
                ],
            }
        }

    def retrieve_brand_voice(state: StrategyAgentState) -> StrategyAgentState:
        uid = UUID(state["user_id"])
        brand = db.execute(select(BrandProfile).where(BrandProfile.user_id == uid)).scalar_one_or_none()

        if not brand:
            return {
                "brand_voice": {
                    "configured": False,
                    "note": (
                        "No structured Brand Voice profile saved in PostgreSQL yet. "
                        "Rely on Hindsight long-term memories for user brand/audience/format preferences when available."
                    ),
                }
            }

        return {
            "brand_voice": {
                "configured": True,
                "brand_name": brand.brand_name,
                "industry": brand.industry,
                "target_audience": brand.target_audience,
                "tone_of_voice": brand.tone_of_voice,
                "writing_guidelines": brand.writing_guidelines,
                "content_pillars": brand.content_pillars,
                "avoid_topics": brand.avoid_topics,
                "sample_copy": (brand.sample_copy or "")[:600],
            }
        }

    def generate_recommendations(state: StrategyAgentState) -> StrategyAgentState:
        settings = get_settings()
        uid = UUID(state["user_id"])
        mode = state.get("mode", "strategy")
        extra = state.get("extra_params") or {}
        history_msgs = state.get("chat_history") or []

        hindsight_memories = state.get("hindsight_memories", [])
        hindsight_reflection: Optional[str] = None
        reflection_based_on: List[Dict[str, Any]] = []
        hindsight_error = state.get("hindsight_error")

        # Reflect on the user's private Hindsight bank when relevant memories were recalled.
        if hindsight_memories and state.get("hindsight_status") == "connected":
            reflect_res = reflect_user_memory_detailed(
                user_id=uid,
                query=(
                    "Based on this user's stored memories, synthesize: "
                    "1) target audience, brand voice/tone, preferred content formats and platforms; "
                    "2) topics/claims to avoid and explicit user preferences or corrections; "
                    "3) what strategies or recommendations worked or failed and how requirements evolved; "
                    f"4) key guidance for this request: {state['user_message']}"
                ),
                context=f"MEMORA mode={mode}. Request: {state['user_message'][:400]}",
                max_tokens=900,
            )
            if not reflect_res.get("abstained") and reflect_res.get("text"):
                hindsight_reflection = reflect_res["text"]
                reflection_based_on = reflect_res.get("based_on", [])
            elif reflect_res.get("error") and not hindsight_error:
                hindsight_error = reflect_res["error"]

        compact_hindsight = [
            {
                "text": m.get("text"),
                "type": m.get("type"),
                "context": m.get("context"),
                "tags": m.get("tags", []),
                "mentioned_at": m.get("mentioned_at"),
                "scores": m.get("scores"),
            }
            for m in hindsight_memories
        ]

        context_bundle = {
            "intent": state.get("intent"),
            "target_platform": state.get("target_platform"),
            "target_topic": state.get("target_topic"),
            "hindsight_long_term_memories": compact_hindsight,
            "hindsight_reflection": hindsight_reflection,
            "hindsight_reflection_evidence": reflection_based_on[:6],
            "pgvector_retrieval_mode": state.get("memory_retrieval_mode"),
            "pgvector_content_memories": state.get("retrieved_memories", []),
            "recent_content_history": state.get("structured_history", []),
            "performance_signals": state.get("performance_signals", {}),
            "topic_gaps": state.get("topic_gaps", {}),
            "brand_voice": state.get("brand_voice", {}),
        }

        updated_state = dict(state)
        updated_state["hindsight_reflection"] = hindsight_reflection
        updated_state["hindsight_reflection_based_on"] = reflection_based_on
        if hindsight_error:
            updated_state["hindsight_error"] = hindsight_error

        if mode == "weekly_plan":
            posts_per_week = int(extra.get("posts_per_week", 5))
            week_start = str(extra.get("week_start", datetime.now(timezone.utc).isoformat()))
            focus_platforms = extra.get("focus_platforms") or []
            goal = extra.get("goal") or "Maximize engagement and close topic gaps"

            system_prompt = (
                "You are MEMORA, an elite AI Content Strategy Agent. "
                "Create a concrete weekly content schedule grounded ONLY in the user's "
                "Hindsight long-term memories & reflection, retrieved brand voice, performance metrics, "
                "and topic gap data. "
                "Strictly honor user-preferred formats, platforms, audience, tone, and avoid-topics from Hindsight memories "
                "even when not repeated in the current prompt. "
                "Return JSON with keys:\n"
                "- reasoning_summary: string explaining how Hindsight memories, reflection, historical metrics, gaps, "
                "and brand voice shaped this schedule.\n"
                "- explanation_steps: list of 3-5 concise strings describing the reasoning chain.\n"
                f"- slots: list of {posts_per_week} objects, each with: "
                "title, description, platform, topic_name, day_offset (integer 0-6), rationale."
            )

            user_prompt = (
                f"Week Start (ISO): {week_start}\n"
                f"Preferred Platforms: {focus_platforms}\n"
                f"Weekly Goal: {goal}\n"
                f"Retrieved Strategy Context:\n"
                f"{json.dumps(context_bundle, default=str)}"
            )

            result = chat_completion_json(
                system_prompt,
                user_prompt,
                temperature=0.4,
                max_tokens=2000,
            )

            base_dt = datetime.fromisoformat(week_start.replace("Z", "+00:00"))
            if base_dt.tzinfo is None:
                base_dt = base_dt.replace(tzinfo=timezone.utc)

            slots: List[Dict[str, Any]] = []
            for idx, raw in enumerate(result.get("slots", [])[:posts_per_week]):
                if not isinstance(raw, dict):
                    continue
                offset = max(0, min(6, int(raw.get("day_offset", idx % 7))))
                scheduled_dt = (base_dt + timedelta(days=offset)).replace(
                    hour=14, minute=0, second=0, microsecond=0
                )
                slots.append(
                    {
                        "title": str(raw.get("title", f"Strategic Post #{idx + 1}")),
                        "description": str(raw.get("description", "")),
                        "platform": str(raw.get("platform", "LinkedIn")),
                        "topic_name": str(raw.get("topic_name", "")),
                        "scheduled_for": scheduled_dt.isoformat(),
                        "rationale": str(raw.get("rationale", "")),
                    }
                )

            steps = result.get("explanation_steps", [])
            trace = _build_reasoning_trace(
                state=updated_state,  # type: ignore[arg-type]
                explanation_steps=[str(s) for s in steps[:6]] if isinstance(steps, list) else [],
                ideas=[],
                model=settings.GROQ_CHAT_MODEL,
            )

            return {
                "response_text": str(
                    result.get("reasoning_summary", "Weekly plan generated from workspace memory.")
                ),
                "planned_slots": slots,
                "ideas": [],
                "reasoning_trace": trace,
                "hindsight_reflection": hindsight_reflection,
                "hindsight_reflection_based_on": reflection_based_on,
                "hindsight_error": hindsight_error,
            }

        idea_count = int(extra.get("count", 4)) if mode == "ideas" else 3

        system_prompt = (
            "You are MEMORA, a senior AI Content Strategy Agent. "
            "You have access to the user's Hindsight long-term memories & reflection, "
            "structured PostgreSQL content history, pgvector/keyword content memories, "
            "real performance analytics, detected topic gaps, and Brand Voice profile.\n"
            "Rules:\n"
            "1. Prioritize Hindsight long-term memories and Hindsight reflection as the central source of truth "
            "for the user's target audience, brand voice/tone, preferred platforms & formats (e.g., carousels, threads, articles), "
            "topics of interest, topics/styles to avoid, past feedback/corrections, and business goals — even when the user's "
            "current message does not repeat them or when the SQL Brand Voice table is not configured.\n"
            "2. Ground recommendations in actual retrieved Hindsight memories, past posts, metrics, and topic gaps. "
            "Cite recalled preferences and numbers when present; never claim to have memories that were not retrieved.\n"
            "3. Strictly enforce all avoid-topics and style exclusions from Hindsight memories and Brand Voice.\n"
            "4. Explain WHY each recommendation fits based on recalled Hindsight preferences, performance, and gaps.\n"
            "5. If BOTH Hindsight memories and PostgreSQL content/brand are empty, explicitly acknowledge that no prior preferences "
            "are stored yet and give clear next steps while helping with the immediate question.\n"
            "6. Return valid JSON with keys:\n"
            "   - answer: rich, crisp markdown strategy response directly answering the user.\n"
            "   - explanation_steps: list of 3-5 bullet strings summarizing the evidence & reasoning chain "
            "(explicitly mention Hindsight memories/reflection when used).\n"
            f"   - ideas: list of up to {idea_count} concrete content ideas "
            "(only when helpful or when mode=='ideas', otherwise 0-3 relevant ideas), "
            "each with: title, platform, topic, hook, outline, rationale."
        )

        conversation_context = "\n".join(
            f"{m['role'].upper()}: {m['content']}" for m in history_msgs[-6:]
        )

        user_prompt = (
            f"Mode: {mode}\n"
            f"Recent Conversation:\n{conversation_context or 'None'}\n\n"
            f"Current User Question:\n{state['user_message']}\n\n"
            f"Retrieved Context Bundle:\n{json.dumps(context_bundle, default=str)}"
        )

        result = chat_completion_json(
            system_prompt,
            user_prompt,
            temperature=0.4,
            max_tokens=2200,
        )

        answer = str(result.get("answer") or "").strip()
        if not answer:
            answer = (
                "I analyzed your workspace context, though the model returned "
                "an empty summary. Please rephrase your request."
            )

        raw_ideas = result.get("ideas", [])
        clean_ideas: List[Dict[str, Any]] = []
        if isinstance(raw_ideas, list):
            for item in raw_ideas[:6]:
                if not isinstance(item, dict) or not item.get("title"):
                    continue
                clean_ideas.append(
                    {
                        "title": str(item.get("title", "")),
                        "platform": str(item.get("platform", "LinkedIn")),
                        "topic": str(item.get("topic", "Strategy")),
                        "hook": str(item.get("hook", "")),
                        "outline": str(item.get("outline", "")),
                        "rationale": str(item.get("rationale", "")),
                    }
                )

        steps = result.get("explanation_steps", [])
        if not isinstance(steps, list):
            steps = []

        trace = _build_reasoning_trace(
            state=updated_state,  # type: ignore[arg-type]
            explanation_steps=[str(s) for s in steps[:6]],
            ideas=clean_ideas,
            model=settings.GROQ_CHAT_MODEL,
        )

        return {
            "response_text": answer,
            "ideas": clean_ideas,
            "planned_slots": [],
            "reasoning_trace": trace,
            "hindsight_reflection": hindsight_reflection,
            "hindsight_reflection_based_on": reflection_based_on,
            "hindsight_error": hindsight_error,
        }

    graph = StateGraph(StrategyAgentState)

    graph.add_node("understand_request", understand_request)
    graph.add_node("retrieve_memory", retrieve_memory)
    graph.add_node("analyze_performance", analyze_performance)
    graph.add_node("detect_topic_gaps", detect_topic_gaps)
    graph.add_node("retrieve_brand_voice", retrieve_brand_voice)
    graph.add_node("generate_recommendations", generate_recommendations)

    graph.add_edge(START, "understand_request")
    graph.add_edge("understand_request", "retrieve_memory")
    graph.add_edge("retrieve_memory", "analyze_performance")
    graph.add_edge("analyze_performance", "detect_topic_gaps")
    graph.add_edge("detect_topic_gaps", "retrieve_brand_voice")
    graph.add_edge("retrieve_brand_voice", "generate_recommendations")
    graph.add_edge("generate_recommendations", END)

    return graph.compile()


def _build_reasoning_trace(
    state: StrategyAgentState,
    explanation_steps: List[str],
    ideas: List[Dict[str, Any]],
    model: str,
) -> Dict[str, Any]:
    perf = state.get("performance_signals", {})
    brand = state.get("brand_voice", {})
    hs_memories = state.get("hindsight_memories", [])
    hs_reflection = state.get("hindsight_reflection")
    hs_bank_id = state.get("hindsight_bank_id") or get_user_bank_id(state["user_id"])

    return {
        "intent": state.get("intent", "strategy"),
        "search_query": state.get("search_query", state.get("user_message", "")),
        "retrieved_memories": state.get("retrieved_memories", []),
        "memory_retrieval_mode": state.get("memory_retrieval_mode", "structured_fallback"),
        "hindsight_bank_id": hs_bank_id,
        "hindsight_status": state.get("hindsight_status", "unconfigured"),
        "hindsight_error": state.get("hindsight_error"),
        "hindsight_memories": hs_memories,
        "hindsight_memory_count": len(hs_memories),
        "hindsight_reflection": hs_reflection,
        "hindsight_reflection_used": bool(hs_reflection),
        "hindsight_reflection_based_on": state.get("hindsight_reflection_based_on", []),
        "hindsight_retention": state.get("hindsight_retention"),
        "performance_signals": {
            "total_records": perf.get("total_records", 0),
            "avg_engagement": perf.get("avg_engagement", 0.0),
            "total_views": perf.get("total_views", 0),
            "top_platforms": [p.get("platform") for p in perf.get("platform_comparison", [])[:3]],
        },
        "topic_gaps": state.get("topic_gaps", {}),
        "brand_voice_applied": {
            "configured": brand.get("configured", False),
            "brand_name": brand.get("brand_name"),
            "tone_of_voice": brand.get("tone_of_voice"),
            "pillars_count": len(brand.get("content_pillars", []) or []),
        },
        "explanation_steps": explanation_steps,
        "ideas": ideas,
        "model": model,
    }


def _ensure_openai_ready() -> None:
    """Validate Groq configuration before running workflow nodes."""
    get_groq_client()


def run_strategy_agent(
    db: Session,
    user_id: UUID,
    message: str,
    mode: str = "strategy",
    chat_history: Optional[List[Dict[str, str]]] = None,
    session_id: Optional[str] = None,
) -> tuple[str, Dict[str, Any]]:
    _ensure_openai_ready()

    workflow = _make_workflow(db)

    final_state: StrategyAgentState = workflow.invoke(
        {
            "user_id": str(user_id),
            "session_id": session_id,
            "user_message": message,
            "mode": mode,
            "chat_history": chat_history or [],
            "extra_params": {},
        }
    )

    response_text = final_state.get("response_text", "")
    reasoning_trace = dict(final_state.get("reasoning_trace", {}))

    if response_text:
        retention = retain_conversation_turn(
            user_id=user_id,
            user_message=message,
            assistant_response=response_text,
            mode=mode,
            intent=reasoning_trace.get("intent"),
            ideas=reasoning_trace.get("ideas"),
            session_id=session_id,
        )
    else:
        retention = {
            "retained": False,
            "status": "not_applicable",
            "bank_id": get_user_bank_id(user_id),
            "items_count": 0,
            "operation_id": None,
            "error": None,
            "reason": "Empty assistant response.",
        }

    reasoning_trace["hindsight_retention"] = retention
    return response_text, reasoning_trace


def run_idea_generator(
    db: Session,
    user_id: UUID,
    focus_topic: Optional[str],
    platform: Optional[str],
    count: int = 4,
) -> tuple[List[Dict[str, Any]], Dict[str, Any]]:
    _ensure_openai_ready()

    prompt_parts = [f"Generate {count} high-impact content ideas"]
    if focus_topic:
        prompt_parts.append(f"focused on topic '{focus_topic}'")
    if platform:
        prompt_parts.append(f"optimized for {platform}")
    prompt_parts.append(
        "grounded in our recalled Hindsight preferences, best-performing history, topic gaps, and brand voice."
    )

    workflow = _make_workflow(db)

    final_state: StrategyAgentState = workflow.invoke(
        {
            "user_id": str(user_id),
            "user_message": " ".join(prompt_parts),
            "mode": "ideas",
            "chat_history": [],
            "extra_params": {
                "focus_topic": focus_topic,
                "platform": platform,
                "count": count,
            },
        }
    )

    trace = dict(final_state.get("reasoning_trace", {}))
    trace["hindsight_retention"] = {
        "retained": False,
        "status": "not_applicable",
        "bank_id": get_user_bank_id(user_id),
        "items_count": 0,
        "operation_id": None,
        "error": None,
        "reason": "Idea generation reads Hindsight memory without writing synthetic prompt boilerplate.",
    }
    return final_state.get("ideas", []), trace


def run_weekly_calendar_planner(
    db: Session,
    user_id: UUID,
    week_start: datetime,
    posts_per_week: int = 5,
    focus_platforms: Optional[List[str]] = None,
    goal: Optional[str] = None,
) -> tuple[List[Dict[str, Any]], str]:
    _ensure_openai_ready()

    workflow = _make_workflow(db)

    final_state: StrategyAgentState = workflow.invoke(
        {
            "user_id": str(user_id),
            "user_message": (
                f"Generate a {posts_per_week}-post weekly editorial calendar "
                f"plan starting {week_start.date().isoformat()}"
            ),
            "mode": "weekly_plan",
            "chat_history": [],
            "extra_params": {
                "week_start": week_start.isoformat(),
                "posts_per_week": posts_per_week,
                "focus_platforms": focus_platforms or [],
                "goal": goal or "",
            },
        }
    )

    return final_state.get("planned_slots", []), final_state.get("response_text", "")
