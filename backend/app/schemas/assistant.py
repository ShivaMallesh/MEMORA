from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field

AssistantMode = Literal["strategy", "ideas", "audit", "repurpose"]


class RetrievedMemoryItem(BaseModel):
    content_id: UUID
    title: str
    platform: str
    engagement_rate: float
    views: int
    similarity: float
    topics: List[str]
    published_at: Optional[str] = None


class ContentIdeaOut(BaseModel):
    title: str
    platform: str
    topic: str
    hook: str
    outline: str
    rationale: str


class ReasoningTrace(BaseModel):
    intent: str
    search_query: str
    retrieved_memories: List[RetrievedMemoryItem] = Field(default_factory=list)
    performance_signals: Dict[str, Any] = Field(default_factory=dict)
    topic_gaps: Dict[str, Any] = Field(default_factory=dict)
    brand_voice_applied: Dict[str, Any] = Field(default_factory=dict)
    explanation_steps: List[str] = Field(default_factory=list)
    ideas: List[ContentIdeaOut] = Field(default_factory=list)
    model: Optional[str] = None


class ChatSessionCreate(BaseModel):
    title: str = Field(default="New Strategy Session", min_length=1, max_length=255)
    mode: AssistantMode = "strategy"


class ChatMessageOut(BaseModel):
    id: UUID
    session_id: UUID
    role: str
    content: str
    reasoning_trace: Optional[Dict[str, Any]] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ChatSessionOut(BaseModel):
    id: UUID
    user_id: UUID
    title: str
    mode: str
    created_at: datetime
    updated_at: datetime
    message_count: int = 0

    model_config = {"from_attributes": True}


class ChatSessionDetailOut(ChatSessionOut):
    messages: List[ChatMessageOut] = Field(default_factory=list)


class ChatRequest(BaseModel):
    session_id: Optional[UUID] = None
    message: str = Field(min_length=1, max_length=4000)
    mode: AssistantMode = "strategy"


class ChatResponse(BaseModel):
    session: ChatSessionOut
    user_message: ChatMessageOut
    assistant_message: ChatMessageOut


class IdeaGenerateRequest(BaseModel):
    focus_topic: Optional[str] = Field(default=None, max_length=150)
    platform: Optional[str] = Field(default=None, max_length=64)
    count: int = Field(default=4, ge=1, le=10)


class IdeaGenerateResponse(BaseModel):
    ideas: List[ContentIdeaOut]
    reasoning_trace: ReasoningTrace


class MemorySearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=1000)
    limit: int = Field(default=5, ge=1, le=20)


class MemorySearchResponse(BaseModel):
    query: str
    mode: str  # semantic_pgvector | structured_fallback
    results: List[RetrievedMemoryItem]
    note: Optional[str] = None
