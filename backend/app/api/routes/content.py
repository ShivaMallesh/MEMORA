from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import Content, ContentMetric, MemoryEmbedding, Topic, User
from app.schemas.content import ContentCreate, ContentListResponse, ContentOut, ContentUpdate
from app.services.analytics_service import compute_engagement_rate
from app.services.hindsight_service import retain_content_outcome_memory
from app.services.memory_service import upsert_content_embedding
from app.services.seed_service import get_or_create_topics

router = APIRouter(prefix="/content", tags=["Content Library"])


def _serialize_content(item: Content, embedded_ids: set[UUID]) -> ContentOut:
    data = ContentOut.model_validate(item)
    data.is_embedded = item.id in embedded_ids
    return data


def _get_embedded_content_ids(db: Session, user_id: UUID) -> set[UUID]:
    ids = (
        db.execute(
            select(MemoryEmbedding.content_id).where(
                MemoryEmbedding.user_id == user_id,
                MemoryEmbedding.source_type == "content",
                MemoryEmbedding.content_id.is_not(None),
            )
        )
        .scalars()
        .all()
    )
    return {cid for cid in ids if cid is not None}


@router.get("", response_model=ContentListResponse)
def list_content(
    search: Optional[str] = Query(default=None),
    platform: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    topic: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        select(Content)
        .where(Content.user_id == current_user.id)
        .options(selectinload(Content.topics), selectinload(Content.metrics))
    )
    if platform and platform.lower() != "all":
        query = query.where(Content.platform == platform)
    if status_filter and status_filter.lower() != "all":
        query = query.where(Content.status == status_filter)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.where(
            or_(
                Content.title.ilike(term),
                Content.summary.ilike(term),
                Content.body.ilike(term),
            )
        )
    if topic and topic.strip():
        query = query.join(Content.topics).where(Topic.name.ilike(f"%{topic.strip()}%"))

    all_matching = db.execute(query.order_by(Content.updated_at.desc())).scalars().unique().all()
    total = len(all_matching)
    paged = all_matching[offset : offset + limit]
    embedded_ids = _get_embedded_content_ids(db, current_user.id)

    return ContentListResponse(
        items=[_serialize_content(item, embedded_ids) for item in paged],
        total=total,
    )


@router.get("/{content_id}", response_model=ContentOut)
def get_content(
    content_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = db.execute(
        select(Content)
        .where(Content.id == content_id, Content.user_id == current_user.id)
        .options(selectinload(Content.topics), selectinload(Content.metrics))
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content item not found.")
    embedded_ids = _get_embedded_content_ids(db, current_user.id)
    return _serialize_content(item, embedded_ids)


@router.post("", response_model=ContentOut, status_code=status.HTTP_201_CREATED)
def create_content(
    payload: ContentCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    topics = get_or_create_topics(db, current_user.id, payload.topics)
    published_at = payload.published_at
    if payload.status == "published" and published_at is None:
        published_at = datetime.now(timezone.utc)

    item = Content(
        user_id=current_user.id,
        title=payload.title.strip(),
        body=payload.body.strip(),
        summary=payload.summary.strip(),
        platform=payload.platform,
        status=payload.status,
        content_type=payload.content_type.strip() or "post",
        external_url=payload.external_url.strip() if payload.external_url else None,
        published_at=published_at,
        topics=topics,
    )
    db.add(item)
    db.flush()

    m = payload.metrics
    views = m.views if m else 0
    likes = m.likes if m else 0
    comments = m.comments if m else 0
    shares = m.shares if m else 0
    clicks = m.clicks if m else 0
    impressions = m.impressions if m else 0
    eng_rate = compute_engagement_rate(
        views=views,
        likes=likes,
        comments=comments,
        shares=shares,
        clicks=clicks,
        impressions=impressions,
        explicit_rate=m.engagement_rate if m else None,
    )

    db.add(
        ContentMetric(
            content_id=item.id,
            views=views,
            likes=likes,
            comments=comments,
            shares=shares,
            clicks=clicks,
            impressions=impressions,
            engagement_rate=eng_rate,
            recorded_at=published_at or datetime.now(timezone.utc),
        )
    )
    db.commit()
    db.refresh(item)

    item = db.execute(
        select(Content)
        .where(Content.id == item.id)
        .options(selectinload(Content.topics), selectinload(Content.metrics))
    ).scalar_one()

    is_embedded = upsert_content_embedding(db, current_user.id, item)
    retain_content_outcome_memory(current_user.id, item)
    out = ContentOut.model_validate(item)
    out.is_embedded = is_embedded
    return out


@router.put("/{content_id}", response_model=ContentOut)
def update_content(
    content_id: UUID,
    payload: ContentUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = db.execute(
        select(Content)
        .where(Content.id == content_id, Content.user_id == current_user.id)
        .options(selectinload(Content.topics), selectinload(Content.metrics))
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content item not found.")

    if payload.title is not None:
        item.title = payload.title.strip()
    if payload.body is not None:
        item.body = payload.body.strip()
    if payload.summary is not None:
        item.summary = payload.summary.strip()
    if payload.platform is not None:
        item.platform = payload.platform
    if payload.status is not None:
        item.status = payload.status
        if payload.status == "published" and item.published_at is None and payload.published_at is None:
            item.published_at = datetime.now(timezone.utc)
    if payload.content_type is not None:
        item.content_type = payload.content_type.strip() or "post"
    if payload.external_url is not None:
        item.external_url = payload.external_url.strip() or None
    if payload.published_at is not None:
        item.published_at = payload.published_at
    if payload.topics is not None:
        item.topics = get_or_create_topics(db, current_user.id, payload.topics)

    if payload.metrics is not None:
        m = payload.metrics
        eng_rate = compute_engagement_rate(
            views=m.views,
            likes=m.likes,
            comments=m.comments,
            shares=m.shares,
            clicks=m.clicks,
            impressions=m.impressions,
            explicit_rate=m.engagement_rate,
        )
        if item.metrics:
            item.metrics.views = m.views
            item.metrics.likes = m.likes
            item.metrics.comments = m.comments
            item.metrics.shares = m.shares
            item.metrics.clicks = m.clicks
            item.metrics.impressions = m.impressions
            item.metrics.engagement_rate = eng_rate
        else:
            db.add(
                ContentMetric(
                    content_id=item.id,
                    views=m.views,
                    likes=m.likes,
                    comments=m.comments,
                    shares=m.shares,
                    clicks=m.clicks,
                    impressions=m.impressions,
                    engagement_rate=eng_rate,
                )
            )

    db.commit()
    item = db.execute(
        select(Content)
        .where(Content.id == item.id)
        .options(selectinload(Content.topics), selectinload(Content.metrics))
    ).scalar_one()

    is_embedded = upsert_content_embedding(db, current_user.id, item)
    retain_content_outcome_memory(current_user.id, item)
    if not is_embedded:
        embedded_ids = _get_embedded_content_ids(db, current_user.id)
        is_embedded = item.id in embedded_ids

    out = ContentOut.model_validate(item)
    out.is_embedded = is_embedded
    return out


@router.delete("/{content_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_content(
    content_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = db.execute(
        select(Content).where(Content.id == content_id, Content.user_id == current_user.id)
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content item not found.")
    db.delete(item)
    db.commit()
