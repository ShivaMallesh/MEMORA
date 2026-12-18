from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field

PlatformType = Literal[
    "LinkedIn",
    "X",
    "Blog",
    "YouTube",
    "Newsletter",
    "Instagram",
    "TikTok",
]
ContentStatusType = Literal["draft", "scheduled", "published", "archived"]


class ContentMetricsInput(BaseModel):
    views: int = Field(default=0, ge=0)
    likes: int = Field(default=0, ge=0)
    comments: int = Field(default=0, ge=0)
    shares: int = Field(default=0, ge=0)
    clicks: int = Field(default=0, ge=0)
    impressions: int = Field(default=0, ge=0)
    engagement_rate: Optional[float] = Field(default=None, ge=0.0, le=100.0)


class ContentMetricsOut(BaseModel):
    id: UUID
    views: int
    likes: int
    comments: int
    shares: int
    clicks: int
    impressions: int
    engagement_rate: float
    recorded_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class TopicOut(BaseModel):
    id: UUID
    name: str
    slug: str
    category: str

    model_config = {"from_attributes": True}


class ContentCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    body: str = Field(min_length=5, max_length=50000)
    summary: str = Field(default="", max_length=1000)
    platform: PlatformType
    status: ContentStatusType = "draft"
    content_type: str = Field(default="post", max_length=64)
    external_url: Optional[str] = Field(default=None, max_length=500)
    published_at: Optional[datetime] = None
    topics: List[str] = Field(default_factory=list)
    metrics: Optional[ContentMetricsInput] = None


class ContentUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    body: Optional[str] = Field(default=None, min_length=5, max_length=50000)
    summary: Optional[str] = Field(default=None, max_length=1000)
    platform: Optional[PlatformType] = None
    status: Optional[ContentStatusType] = None
    content_type: Optional[str] = Field(default=None, max_length=64)
    external_url: Optional[str] = Field(default=None, max_length=500)
    published_at: Optional[datetime] = None
    topics: Optional[List[str]] = None
    metrics: Optional[ContentMetricsInput] = None


class ContentOut(BaseModel):
    id: UUID
    user_id: UUID
    title: str
    body: str
    summary: str
    platform: str
    status: str
    content_type: str
    external_url: Optional[str]
    published_at: Optional[datetime]
    created_at: datetime
    updated_at: datetime
    topics: List[TopicOut]
    metrics: Optional[ContentMetricsOut]
    is_embedded: bool = False

    model_config = {"from_attributes": True}


class ContentListResponse(BaseModel):
    items: List[ContentOut]
    total: int
