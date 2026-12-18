from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field

CalendarStatus = Literal["planned", "in_progress", "scheduled", "published"]


class CalendarEventCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    description: str = Field(default="", max_length=3000)
    platform: str = Field(min_length=1, max_length=64)
    topic_name: str = Field(default="", max_length=120)
    scheduled_for: datetime
    status: CalendarStatus = "planned"
    content_id: Optional[UUID] = None
    ai_generated: bool = False
    rationale: str = Field(default="", max_length=2000)


class CalendarEventUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=3000)
    platform: Optional[str] = Field(default=None, min_length=1, max_length=64)
    topic_name: Optional[str] = Field(default=None, max_length=120)
    scheduled_for: Optional[datetime] = None
    status: Optional[CalendarStatus] = None
    content_id: Optional[UUID] = None
    rationale: Optional[str] = Field(default=None, max_length=2000)


class CalendarEventOut(BaseModel):
    id: UUID
    user_id: UUID
    content_id: Optional[UUID]
    title: str
    description: str
    platform: str
    topic_name: str
    scheduled_for: datetime
    status: str
    ai_generated: bool
    rationale: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class WeeklyPlanRequest(BaseModel):
    week_start: datetime
    posts_per_week: int = Field(default=5, ge=2, le=10)
    focus_platforms: List[str] = Field(default_factory=list)
    goal: Optional[str] = Field(default=None, max_length=500)
    commit_to_calendar: bool = False


class PlannedSlot(BaseModel):
    title: str
    description: str
    platform: str
    topic_name: str
    scheduled_for: datetime
    rationale: str


class WeeklyPlanResponse(BaseModel):
    slots: List[PlannedSlot]
    committed_events: List[CalendarEventOut] = Field(default_factory=list)
    reasoning_summary: str
