from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.agents.strategy_graph import run_idea_generator, run_strategy_agent
from app.api.deps import get_current_user
from app.models.entities import ChatMessage, ChatSession, User
from app.core.database import get_db
from app.schemas.assistant import (
    ChatMessageOut,
    ChatRequest,
    ChatResponse,
    ChatSessionCreate,
    ChatSessionDetailOut,
    ChatSessionOut,
    ContentIdeaOut,
    IdeaGenerateRequest,
    IdeaGenerateResponse,
    MemorySearchRequest,
    MemorySearchResponse,
    ReasoningTrace,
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

    return ChatResponse(
        session=session_out,
        user_message=ChatMessageOut.model_validate(user_msg),
        assistant_message=ChatMessageOut.model_validate(assistant_msg),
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
        mode=mode_used,
        results=results,
        note=note,
    )
