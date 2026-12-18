from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel


class TopicCoverageItem(BaseModel):
    topic: str
    post_count: int
    avg_engagement: float
    total_views: int
    last_published_at: Optional[datetime]
    days_since_last: Optional[int]
    status: str  # covered | repeated | low_coverage | missing
    reason: str


class GapRecommendation(BaseModel):
    topic: str
    suggested_title: str
    recommended_platform: str
    angle: str
    rationale: str
    priority: str  # high | medium


class GapAnalysisResponse(BaseModel):
    total_content_analyzed: int
    total_unique_topics: int
    brand_pillars_count: int
    covered_topics: List[TopicCoverageItem]
    repeated_topics: List[TopicCoverageItem]
    low_coverage_topics: List[TopicCoverageItem]
    missing_topics: List[TopicCoverageItem]
    ai_recommendations: List[GapRecommendation] = []
    ai_configured: bool = False
    ai_error: Optional[str] = None
