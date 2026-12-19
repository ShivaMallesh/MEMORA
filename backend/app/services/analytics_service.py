
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.services.hindsight_service import get_user_hindsight_summary
from app.models.entities import (
    BrandProfile,
    ChatSession,
    Content,
    ContentCalendar,
    MemoryEmbedding,
)
from app.schemas.analytics import (
    ActivityItem,
    ContentSnippet,
    DashboardSummary,
    EngagementTrendPoint,
    PerformanceAnalyticsResponse,
    PlatformStat,
    TopicStat,
)


def compute_engagement_rate(
    views: int,
    likes: int,
    comments: int,
    shares: int,
    clicks: int,
    impressions: int,
    explicit_rate: Optional[float] = None,
) -> float:
    """Compute engagement rate percentage from interaction metrics unless explicitly supplied."""
    if explicit_rate is not None:
        return round(float(explicit_rate), 2)
    denominator = max(impressions, views)
    if denominator <= 0:
        return 0.0
    interactions = likes + comments + shares + clicks
    rate = (interactions / denominator) * 100.0
    return round(min(rate, 100.0), 2)


def _content_to_snippet(item: Content) -> ContentSnippet:
    m = item.metrics
    return ContentSnippet(
        id=item.id,
        title=item.title,
        platform=item.platform,
        status=item.status,
        views=m.views if m else 0,
        likes=m.likes if m else 0,
        comments=m.comments if m else 0,
        shares=m.shares if m else 0,
        engagement_rate=round(m.engagement_rate, 2) if m else 0.0,
        published_at=item.published_at,
        topics=[t.name for t in item.topics],
    )


def _build_trend_and_platforms(
    items: List[Content],
) -> tuple[List[EngagementTrendPoint], List[PlatformStat]]:
    by_date: Dict[str, List[Content]] = defaultdict(list)
    by_platform: Dict[str, List[Content]] = defaultdict(list)

    for item in items:
        by_platform[item.platform].append(item)
        anchor = item.published_at or item.created_at
        if anchor:
            date_key = anchor.astimezone(timezone.utc).strftime("%Y-%m-%d")
            by_date[date_key].append(item)

    trend: List[EngagementTrendPoint] = []
    for date_key in sorted(by_date.keys()):
        day_items = by_date[date_key]
        rates = [c.metrics.engagement_rate for c in day_items if c.metrics]
        views = sum(c.metrics.views for c in day_items if c.metrics)
        dt = datetime.strptime(date_key, "%Y-%m-%d")
        trend.append(
            EngagementTrendPoint(
                date=date_key,
                label=dt.strftime("%b %d"),
                avg_engagement=round(sum(rates) / len(rates), 2) if rates else 0.0,
                total_views=views,
                posts_count=len(day_items),
            )
        )

    platform_stats: List[PlatformStat] = []
    for platform, p_items in sorted(by_platform.items()):
        rates = [c.metrics.engagement_rate for c in p_items if c.metrics]
        views = sum(c.metrics.views for c in p_items if c.metrics)
        interactions = sum(
            (c.metrics.likes + c.metrics.comments + c.metrics.shares + c.metrics.clicks)
            for c in p_items
            if c.metrics
        )
        published_count = sum(1 for c in p_items if c.status == "published")
        platform_stats.append(
            PlatformStat(
                platform=platform,
                posts_count=len(p_items),
                published_count=published_count,
                avg_engagement=round(sum(rates) / len(rates), 2) if rates else 0.0,
                total_views=views,
                total_interactions=interactions,
            )
        )

    platform_stats.sort(key=lambda x: x.avg_engagement, reverse=True)
    return trend, platform_stats


def get_dashboard_summary(db: Session, user_id: UUID) -> DashboardSummary:
    settings = get_settings()
    items = (
        db.execute(
            select(Content)
            .where(Content.user_id == user_id)
            .options(selectinload(Content.metrics), selectinload(Content.topics))
            .order_by(Content.updated_at.desc())
        )
        .scalars()
        .all()
    )

    total_content = len(items)
    published_items = [c for c in items if c.status == "published"]
    total_published = len(published_items)
    total_drafts = sum(1 for c in items if c.status == "draft")
    total_scheduled = sum(1 for c in items if c.status == "scheduled")

    metric_items = [c for c in items if c.metrics is not None]
    rates = [c.metrics.engagement_rate for c in metric_items if c.metrics]
    avg_engagement = round(sum(rates) / len(rates), 2) if rates else 0.0
    total_views = sum(c.metrics.views for c in metric_items if c.metrics)
    total_interactions = sum(
        (c.metrics.likes + c.metrics.comments + c.metrics.shares + c.metrics.clicks)
        for c in metric_items
        if c.metrics
    )

    top_item: Optional[Content] = None
    if metric_items:
        top_item = max(
            metric_items,
            key=lambda c: (
                c.metrics.engagement_rate if c.metrics else 0.0,
                c.metrics.views if c.metrics else 0,
            ),
        )

    trend, platform_breakdown = _build_trend_and_platforms(items)

    activities: List[ActivityItem] = []
    for c in items[:6]:
        activities.append(
            ActivityItem(
                id=f"content-{c.id}",
                type="content",
                title=c.title,
                subtitle=f"{c.platform} • {c.status.title()}",
                timestamp=c.updated_at,
                status=c.status,
            )
        )

    cal_events = (
        db.execute(
            select(ContentCalendar)
            .where(ContentCalendar.user_id == user_id)
            .order_by(ContentCalendar.updated_at.desc())
            .limit(4)
        )
        .scalars()
        .all()
    )
    for ev in cal_events:
        activities.append(
            ActivityItem(
                id=f"calendar-{ev.id}",
                type="calendar",
                title=ev.title,
                subtitle=f"Scheduled {ev.platform} • {ev.scheduled_for.strftime('%b %d')}",
                timestamp=ev.updated_at,
                status=ev.status,
            )
        )

    sessions = (
        db.execute(
            select(ChatSession)
            .where(ChatSession.user_id == user_id)
            .order_by(ChatSession.updated_at.desc())
            .limit(3)
        )
        .scalars()
        .all()
    )
    for s in sessions:
        activities.append(
            ActivityItem(
                id=f"chat-{s.id}",
                type="chat",
                title=s.title,
                subtitle=f"AI Strategy Session ({s.mode})",
                timestamp=s.updated_at,
                status="active",
            )
        )

    brand = db.execute(
        select(BrandProfile).where(BrandProfile.user_id == user_id)
    ).scalar_one_or_none()

    if brand:
        activities.append(
            ActivityItem(
                id=f"brand-{brand.id}",
                type="brand",
                title=f"Brand Voice: {brand.brand_name}",
                subtitle=f"{brand.industry} • {brand.tone_of_voice}",
                timestamp=brand.updated_at,
                status="configured",
            )
        )

    activities.sort(key=lambda a: a.timestamp, reverse=True)

    embedded_count = (
        db.execute(
            select(MemoryEmbedding.content_id)
            .where(
                MemoryEmbedding.user_id == user_id,
                MemoryEmbedding.source_type == "content",
                MemoryEmbedding.content_id.is_not(None),
            )
            .distinct()
        )
        .scalars()
        .all()
    )

    hs_summary = get_user_hindsight_summary(user_id=user_id, timeout=5.0)

    return DashboardSummary(
        total_content=total_content,
        total_published=total_published,
        total_drafts=total_drafts,
        total_scheduled=total_scheduled,
        avg_engagement=avg_engagement,
        total_views=total_views,
        total_interactions=total_interactions,
        top_performing_content=_content_to_snippet(top_item) if top_item else None,
        engagement_trend=trend,
        platform_breakdown=platform_breakdown,
        recent_activity=activities[:8],
        has_brand_profile=brand is not None,
        openai_configured=settings.is_groq_configured,
        embedded_count=len(embedded_count),
        hindsight_connected=bool(hs_summary.get("connected")),
        hindsight_bank_id=hs_summary.get("bank_id", ""),
        hindsight_total_memories=int(hs_summary.get("total_memories") or 0),
    )


def get_performance_analytics(
    db: Session,
    user_id: UUID,
    date_range: str = "30d",
    platform: Optional[str] = None,
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
) -> PerformanceAnalyticsResponse:
    query = (
        select(Content)
        .where(Content.user_id == user_id)
        .options(selectinload(Content.metrics), selectinload(Content.topics))
    )
    if platform and platform.lower() != "all":
        query = query.where(Content.platform == platform)

    items = db.execute(query.order_by(Content.created_at.desc())).scalars().all()

    now = datetime.now(timezone.utc)
    cutoff: Optional[datetime] = None
    if date_range == "7d":
        cutoff = now - timedelta(days=7)
    elif date_range == "30d":
        cutoff = now - timedelta(days=30)
    elif date_range == "90d":
        cutoff = now - timedelta(days=90)
    elif date_range == "custom" and start_date is not None:
        cutoff = start_date if start_date.tzinfo else start_date.replace(tzinfo=timezone.utc)

    end_bound: Optional[datetime] = None
    if end_date is not None:
        end_bound = end_date if end_date.tzinfo else end_date.replace(tzinfo=timezone.utc)

    filtered: List[Content] = []
    for c in items:
        anchor = c.published_at or c.created_at
        if anchor.tzinfo is None:
            anchor = anchor.replace(tzinfo=timezone.utc)
        if cutoff and anchor < cutoff:
            continue
        if end_bound and anchor > end_bound:
            continue
        filtered.append(c)

    metric_items = [c for c in filtered if c.metrics is not None]
    rates = [c.metrics.engagement_rate for c in metric_items if c.metrics]
    avg_engagement = round(sum(rates) / len(rates), 2) if rates else 0.0

    total_views = sum(c.metrics.views for c in metric_items if c.metrics)
    total_likes = sum(c.metrics.likes for c in metric_items if c.metrics)
    total_comments = sum(c.metrics.comments for c in metric_items if c.metrics)
    total_shares = sum(c.metrics.shares for c in metric_items if c.metrics)

    trend, platform_comparison = _build_trend_and_platforms(filtered)

    topic_map: Dict[str, List[Content]] = defaultdict(list)
    for c in filtered:
        for t in c.topics:
            topic_map[t.name].append(c)

    top_topics: List[TopicStat] = []
    for topic_name, t_items in topic_map.items():
        t_rates = [c.metrics.engagement_rate for c in t_items if c.metrics]
        t_views = sum(c.metrics.views for c in t_items if c.metrics)
        pub_dates = [c.published_at or c.created_at for c in t_items]
        top_topics.append(
            TopicStat(
                topic=topic_name,
                posts_count=len(t_items),
                avg_engagement=round(sum(t_rates) / len(t_rates), 2) if t_rates else 0.0,
                total_views=t_views,
                last_published_at=max(pub_dates) if pub_dates else None,
            )
        )
    top_topics.sort(key=lambda x: (x.avg_engagement, x.total_views), reverse=True)

    sorted_by_perf = sorted(
        metric_items,
        key=lambda c: (
            c.metrics.engagement_rate if c.metrics else 0.0,
            c.metrics.views if c.metrics else 0,
        ),
        reverse=True,
    )
    top_performing = [_content_to_snippet(c) for c in sorted_by_perf[:5]]

    underperforming_candidates = [
        c
        for c in metric_items
        if c.metrics and (c.metrics.engagement_rate < avg_engagement or c.metrics.views == 0)
    ]
    underperforming_candidates.sort(
        key=lambda c: (
            c.metrics.engagement_rate if c.metrics else 0.0,
            c.metrics.views if c.metrics else 0,
        )
    )
    underperforming = [_content_to_snippet(c) for c in underperforming_candidates[:5]]

    return PerformanceAnalyticsResponse(
        date_range=date_range,
        total_records=len(filtered),
        avg_engagement=avg_engagement,
        total_views=total_views,
        total_likes=total_likes,
        total_comments=total_comments,
        total_shares=total_shares,
        engagement_trend=trend,
        platform_comparison=platform_comparison,
        top_topics=top_topics[:10],
        top_performing=top_performing,
        underperforming=underperforming,
    )
