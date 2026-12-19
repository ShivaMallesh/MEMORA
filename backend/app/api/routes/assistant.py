from typing import Any, Dict, List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.agents.strategy_graph import run_idea_generator, run_strategy_agent
from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import ChatMessage, ChatSession, User
from app.schemas.assistant import (
    ChatMessageOut,
    ChatRequest,
    ChatResponse,
    ChatSessionCreate,
    ChatSessionDetailOut,
    ChatSessionOut,
    ContentIdeaOut,
    HindsightOperationItem,
    HindsightOverviewResponse,
    HindsightRetentionStatus,
    HindsightSearchRequest,
    HindsightSearchResponse,
    IdeaGenerateRequest,
    IdeaGenerateResponse,
    MemorySearchRequest,
    MemorySearchResponse,
    ReasoningTrace,
)
from app.services.hindsight_service import (
    get_user_hindsight_overview,
    recall_user_memories_detailed,
    reflect_user_memory_detailed,
)
from app.services.memory_service import search_semantic_memory
from app.services.openai_client import OpenAINotConfiguredError, get_openai_setup_instructions

router = APIRouter(prefix="/assistant", tags=["AI Assistant & Memory"])


def _raise_openai_unavailable(exc: OpenAINotConfiguredError) -> None:
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={
            "code": exc.code,
            "message": exc.message,
            "instructions": get_openai_setup_instructions(),
        },
    )


def _extract_persisted_hindsight_ops(
    db: Session, user_id: UUID, limit: int = 12
) -> List[Dict[str, Any]]:
    """Build persistent MEMORA Hindsight operation entries from saved chat message traces."""
    rows = db.execute(
        select(ChatMessage)
        .join(ChatSession, ChatMessage.session_id == ChatSession.id)
        .where(
            ChatSession.user_id == user_id,
            ChatMessage.role == "assistant",
            ChatMessage.reasoning_trace.is_not(None),
        )
        .order_by(ChatMessage.created_at.desc())
        .limit(limit)
    ).scalars().all()

    ops: List[Dict[str, Any]] = []
    for msg in rows:
        trace = msg.reasoning_trace or {}
        if "hindsight_status" not in trace and "hindsight_retention" not in trace:
            continue
        ts = msg.created_at.isoformat()
        mem_cnt = int(trace.get("hindsight_memory_count") or 0)
        if trace.get("hindsight_status"):
            ops.append(
                {
                    "id": f"chat-recall-{msg.id}",
                    "source": "memora_chat",
                    "operation_type": "recall",
                    "status": "completed" if trace.get("hindsight_status") == "connected" else str(trace.get("hindsight_status")),
                    "items_count": mem_cnt,
                    "summary": f"Strategy recall returned {mem_cnt} Hindsight memories"
                    + (" + reflection" if trace.get("hindsight_reflection_used") else ""),
                    "error": trace.get("hindsight_error"),
                    "timestamp": ts,
                }
            )
        ret = trace.get("hindsight_retention")
        if isinstance(ret, dict):
            ops.append(
                {
                    "id": f"chat-retain-{msg.id}",
                    "source": "memora_chat",
                    "operation_type": "retain",
                    "status": str(ret.get("status", "unknown")),
                    "items_count": int(ret.get("items_count") or 0),
                    "summary": ret.get("reason")
                    or f"Conversation retention: {ret.get('status', 'unknown')}",
                    "error": ret.get("error"),
                    "timestamp": ts,
                }
            )
    return ops


@router.get("/sessions", response_model=List[ChatSessionOut])
def list_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(ChatSession, func.count(ChatMessage.id).label("msg_count"))
        .outerjoin(ChatMessage, ChatMessage.session_id == ChatSession.id)
        .where(ChatSession.user_id == current_user.id)
        .group_by(ChatSession.id)
        .order_by(ChatSession.updated_at.desc())
    ).all()

    result: List[ChatSessionOut] = []
    for session, count in rows:
        out = ChatSessionOut.model_validate(session)
        out.message_count = int(count or 0)
        result.append(out)
    return result


@router.post("/sessions", response_model=ChatSessionOut, status_code=status.HTTP_201_CREATED)
def create_session(
    payload: ChatSessionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = ChatSession(
        user_id=current_user.id,
        title=payload.title.strip(),
        mode=payload.mode,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    out = ChatSessionOut.model_validate(session)
    out.message_count = 0
    return out


@router.get("/sessions/{session_id}", response_model=ChatSessionDetailOut)
def get_session(
    session_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = db.execute(
        select(ChatSession)
        .where(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
        .options(selectinload(ChatSession.messages))
    ).scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found.")

    out = ChatSessionDetailOut.model_validate(session)
    out.message_count = len(session.messages)
    return out


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(
    session_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = db.execute(
        select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
    ).scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found.")
    db.delete(session)
    db.commit()


@router.post("/chat", response_model=ChatResponse)
def chat_with_strategist(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Ensure session exists or create one
    session: ChatSession | None = None
    if payload.session_id:
        session = db.execute(
            select(ChatSession)
            .where(ChatSession.id == payload.session_id, ChatSession.user_id == current_user.id)
            .options(selectinload(ChatSession.messages))
        ).scalar_one_or_none()
        if not session:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found.")
    else:
        auto_title = payload.message.strip()[:56] + ("..." if len(payload.message.strip()) > 56 else "")
        session = ChatSession(
            user_id=current_user.id,
            title=auto_title or "Strategy Session",
            mode=payload.mode,
        )
        db.add(session)
        db.commit()
        db.refresh(session)

    history = [
        {"role": m.role, "content": m.content}
        for m in (session.messages if payload.session_id else [])
    ]

    try:
        answer_text, trace = run_strategy_agent(
            db=db,
            user_id=current_user.id,
            message=payload.message.strip(),
            mode=payload.mode,
            chat_history=history,
            session_id=str(session.id),
        )
    except OpenAINotConfiguredError as exc:
        _raise_openai_unavailable(exc)

    user_msg = ChatMessage(
        session_id=session.id,
        role="user",
        content=payload.message.strip(),
        reasoning_trace=None,
    )
    assistant_msg = ChatMessage(
        session_id=session.id,
        role="assistant",
        content=answer_text,
        reasoning_trace=trace,
    )
    session.mode = payload.mode
    db.add(user_msg)
    db.add(assistant_msg)
    db.commit()
    db.refresh(user_msg)
    db.refresh(assistant_msg)
    db.refresh(session)

    msg_count = db.execute(
        select(func.count(ChatMessage.id)).where(ChatMessage.session_id == session.id)
    ).scalar_one()
    session_out = ChatSessionOut.model_validate(session)
    session_out.message_count = int(msg_count)

    retention_raw = trace.get("hindsight_retention") if isinstance(trace, dict) else None
    retention_out = HindsightRetentionStatus(**retention_raw) if isinstance(retention_raw, dict) else None

    return ChatResponse(
        session=session_out,
        user_message=ChatMessageOut.model_validate(user_msg),
        assistant_message=ChatMessageOut.model_validate(assistant_msg),
        hindsight_retention=retention_out,
    )


@router.post("/ideas", response_model=IdeaGenerateResponse)
def generate_ideas(
    payload: IdeaGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        raw_ideas, trace = run_idea_generator(
            db=db,
            user_id=current_user.id,
            focus_topic=payload.focus_topic,
            platform=payload.platform,
            count=payload.count,
        )
    except OpenAINotConfiguredError as exc:
        _raise_openai_unavailable(exc)

    return IdeaGenerateResponse(
        ideas=[ContentIdeaOut(**idea) for idea in raw_ideas],
        reasoning_trace=ReasoningTrace(**trace),
    )


@router.post("/memory/search", response_model=MemorySearchResponse)
def search_memory(
    payload: MemorySearchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    results, mode_used, note = search_semantic_memory(
        db=db,
        user_id=current_user.id,
        query=payload.query.strip(),
        limit=payload.limit,
    )
    return MemorySearchResponse(
        query=payload.query.strip(),
        source="pgvector",
        mode=mode_used,
        results=results,
        note=note,
    )


@router.get("/hindsight/overview", response_model=HindsightOverviewResponse)
def get_hindsight_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Inspect the authenticated user's isolated Hindsight bank, stored memories, and recent operations."""
    overview = get_user_hindsight_overview(
        user_id=current_user.id,
        memory_limit=50,
        ensure_bank=True,
    )
    persisted_ops = _extract_persisted_hindsight_ops(db, current_user.id, limit=10)

    seen_ids = {op["id"] for op in overview.get("recent_operations", [])}
    merged_ops = list(overview.get("recent_operations", []))
    for op in persisted_ops:
        if op["id"] not in seen_ids:
            merged_ops.append(op)
    merged_ops.sort(key=lambda o: o.get("timestamp") or "", reverse=True)
    overview["recent_operations"] = [
        HindsightOperationItem(**op) for op in merged_ops[:20]
    ]
    return HindsightOverviewResponse(**overview)


@router.post("/hindsight/search", response_model=HindsightSearchResponse)
def search_hindsight_memory(
    payload: HindsightSearchRequest,
    current_user: User = Depends(get_current_user),
):
    """Recall (and optionally reflect on) memories strictly from the authenticated user's Hindsight bank."""
    query = payload.query.strip()
    recall_res = recall_user_memories_detailed(
        user_id=current_user.id,
        query=query,
        max_tokens=1800,
        include_brand_preferences=False,
        limit=payload.limit,
    )

    reflection_text = None
    reflection_abstained = None
    reflection_based_on: List[Dict[str, Any]] = []
    err = recall_res.get("error")

    if payload.include_reflection and recall_res.get("ok"):
        ref_res = reflect_user_memory_detailed(
            user_id=current_user.id,
            query=query,
            max_tokens=900,
        )
        reflection_abstained = ref_res.get("abstained")
        reflection_text = ref_res.get("text")
        reflection_based_on = ref_res.get("based_on", [])
        if ref_res.get("error") and not err:
            err = ref_res["error"]

    return HindsightSearchResponse(
        source="hindsight",
        bank_id=recall_res["bank_id"],
        query=query,
        connected=bool(recall_res.get("ok")),
        results=recall_res.get("memories", []),
        reflection=reflection_text,
        reflection_abstained=reflection_abstained,
        reflection_based_on=reflection_based_on,
        error=err,
    )
