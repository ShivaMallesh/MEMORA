from datetime import datetime
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.strategy_graph import run_weekly_calendar_planner
from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import ContentCalendar, User
from app.schemas.calendar import (
    CalendarEventCreate,
    CalendarEventOut,
    CalendarEventUpdate,
    PlannedSlot,
    WeeklyPlanRequest,
    WeeklyPlanResponse,
)
from app.services.openai_client import OpenAINotConfiguredError, get_openai_setup_instructions

router = APIRouter(prefix="/calendar", tags=["Content Calendar"])


@router.get("", response_model=List[CalendarEventOut])
def list_calendar_events(
    start: Optional[datetime] = Query(default=None),
    end: Optional[datetime] = Query(default=None),
    platform: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = select(ContentCalendar).where(ContentCalendar.user_id == current_user.id)
    if start:
        query = query.where(ContentCalendar.scheduled_for >= start)
    if end:
        query = query.where(ContentCalendar.scheduled_for <= end)
    if platform and platform.lower() != "all":
        query = query.where(ContentCalendar.platform == platform)
    if status_filter and status_filter.lower() != "all":
        query = query.where(ContentCalendar.status == status_filter)

    events = db.execute(query.order_by(ContentCalendar.scheduled_for.asc())).scalars().all()
    return [CalendarEventOut.model_validate(ev) for ev in events]


@router.post("", response_model=CalendarEventOut, status_code=status.HTTP_201_CREATED)
def create_calendar_event(
    payload: CalendarEventCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = ContentCalendar(
        user_id=current_user.id,
        content_id=payload.content_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        platform=payload.platform.strip(),
        topic_name=payload.topic_name.strip(),
        scheduled_for=payload.scheduled_for,
        status=payload.status,
        ai_generated=payload.ai_generated,
        rationale=payload.rationale.strip(),
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return CalendarEventOut.model_validate(ev)


@router.put("/{event_id}", response_model=CalendarEventOut)
def update_calendar_event(
    event_id: UUID,
    payload: CalendarEventUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.execute(
        select(ContentCalendar).where(
            ContentCalendar.id == event_id, ContentCalendar.user_id == current_user.id
        )
    ).scalar_one_or_none()
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Calendar event not found.")

    if payload.title is not None:
        ev.title = payload.title.strip()
    if payload.description is not None:
        ev.description = payload.description.strip()
    if payload.platform is not None:
        ev.platform = payload.platform.strip()
    if payload.topic_name is not None:
        ev.topic_name = payload.topic_name.strip()
    if payload.scheduled_for is not None:
        ev.scheduled_for = payload.scheduled_for
    if payload.status is not None:
        ev.status = payload.status
    if payload.content_id is not None:
        ev.content_id = payload.content_id
    if payload.rationale is not None:
        ev.rationale = payload.rationale.strip()

    db.commit()
    db.refresh(ev)
    return CalendarEventOut.model_validate(ev)


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_calendar_event(
    event_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.execute(
        select(ContentCalendar).where(
            ContentCalendar.id == event_id, ContentCalendar.user_id == current_user.id
        )
    ).scalar_one_or_none()
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Calendar event not found.")
    db.delete(ev)
    db.commit()


@router.post("/ai-plan", response_model=WeeklyPlanResponse)
def generate_ai_weekly_plan(
    payload: WeeklyPlanRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        raw_slots, summary = run_weekly_calendar_planner(
            db=db,
            user_id=current_user.id,
            week_start=payload.week_start,
            posts_per_week=payload.posts_per_week,
            focus_platforms=payload.focus_platforms,
            goal=payload.goal,
        )
    except OpenAINotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": exc.code,
                "message": exc.message,
                "instructions": get_openai_setup_instructions(),
            },
        )

    slots = [
        PlannedSlot(
            title=s["title"],
            description=s["description"],
            platform=s["platform"],
            topic_name=s["topic_name"],
            scheduled_for=datetime.fromisoformat(s["scheduled_for"]),
            rationale=s["rationale"],
        )
        for s in raw_slots
    ]

    committed: List[CalendarEventOut] = []
    if payload.commit_to_calendar:
        for slot in slots:
            ev = ContentCalendar(
                user_id=current_user.id,
                title=slot.title,
                description=slot.description,
                platform=slot.platform,
                topic_name=slot.topic_name,
                scheduled_for=slot.scheduled_for,
                status="planned",
                ai_generated=True,
                rationale=slot.rationale,
            )
            db.add(ev)
            db.flush()
            committed.append(CalendarEventOut.model_validate(ev))
        db.commit()

    return WeeklyPlanResponse(
        slots=slots,
        committed_events=committed,
        reasoning_summary=summary,
    )
