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


class HindsightMemoryItem(BaseModel):
    id: str
    text: str
    type: str = "world"
    context: Optional[str] = None
    entities: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    mentioned_at: Optional[str] = None
    document_id: Optional[str] = None
    scores: Optional[Dict[str, Optional[float]]] = None
    recall_origin: Optional[str] = None
    source: str = "hindsight"


class HindsightRetentionStatus(BaseModel):
    retained: bool
    status: str  # retained | skipped_greeting | skipped_duplicate | skipped_sensitive | unconfigured | failed | not_applicable
    bank_id: str
    items_count: int = 0
    operation_id: Optional[str] = None
    error: Optional[str] = None
    reason: Optional[str] = None


class HindsightOperationItem(BaseModel):
    id: str
    source: str
    operation_type: str
    status: str
    items_count: int = 0
    summary: str
    error: Optional[str] = None
    timestamp: Optional[str] = None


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
    memory_retrieval_mode: str = "structured_fallback"
    hindsight_bank_id: Optional[str] = None
    hindsight_status: str = "unconfigured"
    hindsight_error: Optional[str] = None
    hindsight_memories: List[HindsightMemoryItem] = Field(default_factory=list)
    hindsight_memory_count: int = 0
    hindsight_reflection: Optional[str] = None
    hindsight_reflection_used: bool = False
    hindsight_reflection_based_on: List[Dict[str, Any]] = Field(default_factory=list)
    hindsight_retention: Optional[HindsightRetentionStatus] = None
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
    hindsight_retention: Optional[HindsightRetentionStatus] = None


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
    source: str = "pgvector"
    mode: str  # semantic_pgvector | structured_fallback
    results: List[RetrievedMemoryItem]
    note: Optional[str] = None


class HindsightOverviewResponse(BaseModel):
    configured: bool
    connected: bool
    api_url: str
    api_version: Optional[str] = None
    bank_id: str
    bank_exists: bool
    total_memories: int = 0
    total_documents: int = 0
    total_observations: int = 0
    nodes_by_fact_type: Dict[str, int] = Field(default_factory=dict)
    pending_operations: int = 0
    failed_operations: int = 0
    last_memory_write_at: Optional[str] = None
    last_consolidated_at: Optional[str] = None
    memories: List[HindsightMemoryItem] = Field(default_factory=list)
    recent_operations: List[HindsightOperationItem] = Field(default_factory=list)
    error: Optional[str] = None


class HindsightSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=1000)
    limit: int = Field(default=8, ge=1, le=20)
    include_reflection: bool = False


class HindsightSearchResponse(BaseModel):
    source: str = "hindsight"
    bank_id: str
    query: str
    connected: bool
    results: List[HindsightMemoryItem] = Field(default_factory=list)
    reflection: Optional[str] = None
    reflection_abstained: Optional[bool] = None
    reflection_based_on: List[Dict[str, Any]] = Field(default_factory=list)
    error: Optional[str] = None
