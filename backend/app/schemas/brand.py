from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class BrandProfileUpsert(BaseModel):
    brand_name: str = Field(min_length=1, max_length=150)
    industry: str = Field(min_length=1, max_length=150)
    target_audience: str = Field(min_length=2, max_length=2000)
    tone_of_voice: str = Field(min_length=2, max_length=255)
    writing_guidelines: str = Field(default="", max_length=4000)
    content_pillars: List[str] = Field(default_factory=list)
    avoid_topics: List[str] = Field(default_factory=list)
    sample_copy: str = Field(default="", max_length=4000)


class BrandProfileOut(BaseModel):
    id: UUID
    user_id: UUID
    brand_name: str
    industry: str
    target_audience: str
    tone_of_voice: str
    writing_guidelines: str
    content_pillars: List[str]
    avoid_topics: List[str]
    sample_copy: str
    completeness_score: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
