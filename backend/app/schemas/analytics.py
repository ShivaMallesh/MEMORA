from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel


class ContentSnippet(BaseModel):
    id: UUID
    title: str
    platform: str
    status: str
    views: int
    likes: int
    comments: int
    shares: int
    engagement_rate: float
    published_at: Optional[datetime]
    topics: List[str]


class EngagementTrendPoint(BaseModel):
    date: str
    label: str
    avg_engagement: float
    total_views: int
    posts_count: int


class PlatformStat(BaseModel):
    platform: str
    posts_count: int
    published_count: int
    avg_engagement: float
    total_views: int
    total_interactions: int


class TopicStat(BaseModel):
    topic: str
    posts_count: int
    avg_engagement: float
    total_views: int
    last_published_at: Optional[datetime]


class ActivityItem(BaseModel):
    id: str
    type: str  # content | calendar | chat | brand
    title: str
    subtitle: str
    timestamp: datetime
    status: Optional[str] = None


class DashboardSummary(BaseModel):
    total_content: int
    total_published: int
    total_drafts: int
    total_scheduled: int
    avg_engagement: float
    total_views: int
    total_interactions: int
    top_performing_content: Optional[ContentSnippet]
    engagement_trend: List[EngagementTrendPoint]
    platform_breakdown: List[PlatformStat]
    recent_activity: List[ActivityItem]
    has_brand_profile: bool
    openai_configured: bool
    embedded_count: int
    hindsight_connected: bool = False
    hindsight_bank_id: str = ""
    hindsight_total_memories: int = 0


class PerformanceAnalyticsResponse(BaseModel):
    date_range: str
    total_records: int
    avg_engagement: float
    total_views: int
    total_likes: int
    total_comments: int
    total_shares: int
    engagement_trend: List[EngagementTrendPoint]
    platform_comparison: List[PlatformStat]
    top_topics: List[TopicStat]
    top_performing: List[ContentSnippet]
    underperforming: List[ContentSnippet]
