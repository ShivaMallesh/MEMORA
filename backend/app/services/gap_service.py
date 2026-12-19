from collections import defaultdict
from datetime import datetime, timezone
from typing import Dict, List
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.models.entities import BrandProfile, Content
from app.schemas.gaps import GapAnalysisResponse, GapRecommendation, TopicCoverageItem
from app.services.hindsight_service import recall_user_memories_detailed
from app.services.openai_client import OpenAINotConfiguredError, chat_completion_json


def compute_topic_coverage(db: Session, user_id: UUID) -> GapAnalysisResponse:
    """Analyze DB content topics and brand pillars to classify covered, repeated, low-coverage, and missing topics."""
    settings = get_settings()
    contents = (
        db.execute(
            select(Content)
            .where(Content.user_id == user_id)
            .options(selectinload(Content.topics), selectinload(Content.metrics))
        )
        .scalars()
        .all()
    )
    brand = db.execute(select(BrandProfile).where(BrandProfile.user_id == user_id)).scalar_one_or_none()

    now = datetime.now(timezone.utc)
    topic_posts: Dict[str, List[Content]] = defaultdict(list)
    canonical_name: Dict[str, str] = {}

    for c in contents:
        for t in c.topics:
            key = t.name.strip().lower()
            if not key:
                continue
            canonical_name.setdefault(key, t.name.strip())
            topic_posts[key].append(c)

    total_posts = len(contents)
    all_rates = [c.metrics.engagement_rate for c in contents if c.metrics]
    workspace_avg_eng = round(sum(all_rates) / len(all_rates), 2) if all_rates else 0.0

    covered: List[TopicCoverageItem] = []
    repeated: List[TopicCoverageItem] = []
    low_coverage: List[TopicCoverageItem] = []
    missing: List[TopicCoverageItem] = []

    for key, posts in topic_posts.items():
        name = canonical_name[key]
        count = len(posts)
        rates = [p.metrics.engagement_rate for p in posts if p.metrics]
        avg_eng = round(sum(rates) / len(rates), 2) if rates else 0.0
        total_views = sum(p.metrics.views for p in posts if p.metrics)
        dates = [p.published_at or p.created_at for p in posts]
        last_dt = max(dates) if dates else None
        if last_dt and last_dt.tzinfo is None:
            last_dt = last_dt.replace(tzinfo=timezone.utc)
        days_since = (now - last_dt).days if last_dt else None
        share = (count / total_posts) if total_posts > 0 else 0.0

        # Classification rules computed directly from DB statistics
        if count >= 3 and (share >= 0.28 or (avg_eng < workspace_avg_eng and count >= 4)):
            repeated.append(
                TopicCoverageItem(
                    topic=name,
                    post_count=count,
                    avg_engagement=avg_eng,
                    total_views=total_views,
                    last_published_at=last_dt,
                    days_since_last=days_since,
                    status="repeated",
                    reason=(
                        f"Accounts for {round(share * 100)}% of library ({count} posts); "
                        f"avg engagement {avg_eng}% vs workspace {workspace_avg_eng}%."
                    ),
                )
            )
        elif count == 1 or (days_since is not None and days_since > 35):
            reason = (
                "Only 1 piece covers this topic so far."
                if count == 1
                else f"No new content in {days_since} days (stale coverage)."
            )
            low_coverage.append(
                TopicCoverageItem(
                    topic=name,
                    post_count=count,
                    avg_engagement=avg_eng,
                    total_views=total_views,
                    last_published_at=last_dt,
                    days_since_last=days_since,
                    status="low_coverage",
                    reason=reason,
                )
            )
        else:
            covered.append(
                TopicCoverageItem(
                    topic=name,
                    post_count=count,
                    avg_engagement=avg_eng,
                    total_views=total_views,
                    last_published_at=last_dt,
                    days_since_last=days_since,
                    status="covered",
                    reason=f"Healthy cadence with {count} posts and {avg_eng}% avg engagement.",
                )
            )

    # Check brand pillars for zero-coverage missing topics
    pillars = brand.content_pillars if brand else []
    for pillar in pillars:
        p_clean = (pillar or "").strip()
        if not p_clean:
            continue
        p_key = p_clean.lower()
        # Match exact or substring in existing topic keys
        matched = any(p_key == existing or p_key in existing or existing in p_key for existing in topic_posts)
        if not matched:
            missing.append(
                TopicCoverageItem(
                    topic=p_clean,
                    post_count=0,
                    avg_engagement=0.0,
                    total_views=0,
                    last_published_at=None,
                    days_since_last=None,
                    status="missing",
                    reason="Defined as a core Brand Voice pillar with zero published or drafted content.",
                )
            )

    covered.sort(key=lambda x: x.avg_engagement, reverse=True)
    repeated.sort(key=lambda x: x.post_count, reverse=True)
    low_coverage.sort(key=lambda x: (x.post_count, -(x.days_since_last or 0)))

    return GapAnalysisResponse(
        total_content_analyzed=total_posts,
        total_unique_topics=len(topic_posts),
        brand_pillars_count=len(pillars),
        covered_topics=covered,
        repeated_topics=repeated,
        low_coverage_topics=low_coverage,
        missing_topics=missing,
        ai_recommendations=[],
        ai_configured=settings.is_groq_configured,
        ai_error=None,
    )


def generate_gap_analysis_with_ai(db: Session, user_id: UUID) -> GapAnalysisResponse:
    """Compute structural topic gaps and enrich with Groq strategic gap recommendations.."""
    base = compute_topic_coverage(db, user_id)
    brand = db.execute(select(BrandProfile).where(BrandProfile.user_id == user_id)).scalar_one_or_none()
    contents = (
        db.execute(
            select(Content)
            .where(Content.user_id == user_id)
            .options(selectinload(Content.metrics), selectinload(Content.topics))
            .order_by(Content.updated_at.desc())
            .limit(20)
        )
        .scalars()
        .all()
    )

    brand_summary = (
        {
            "brand_name": brand.brand_name,
            "industry": brand.industry,
            "target_audience": brand.target_audience,
            "tone_of_voice": brand.tone_of_voice,
            "content_pillars": brand.content_pillars,
            "avoid_topics": brand.avoid_topics,
        }
        if brand
        else {"note": "No brand profile configured yet."}
    )

    recent_titles = [
        {
            "title": c.title,
            "platform": c.platform,
            "topics": [t.name for t in c.topics],
            "engagement_rate": c.metrics.engagement_rate if c.metrics else 0.0,
        }
        for c in contents
    ]

    hs_recall = recall_user_memories_detailed(
        user_id=user_id,
        query="content gaps target audience preferred formats topics of interest topics to avoid strategy priorities",
        max_tokens=900,
        include_brand_preferences=True,
        limit=8,
    )
    hs_memories = [
        {"text": m.get("text"), "type": m.get("type"), "tags": m.get("tags", [])}
        for m in hs_recall.get("memories", [])
    ]

    system_prompt = (
        "You are MEMORA, a senior AI content strategist. "
        "Analyze the user's real database topic coverage, Hindsight long-term memories/preferences, brand voice, and historical content performance. "
        "Identify the highest-impact content gaps (both missing brand pillars and industry-essential subtopics not yet covered) "
        "and return JSON with key 'recommendations' as a list of 4-6 objects with keys: "
        "topic, suggested_title, recommended_platform, angle, rationale, priority ('high' or 'medium'). "
        "Never recommend topics in avoid_topics or excluded by Hindsight memories. Ground every rationale in the provided data."
    )

    user_prompt = (
        f"Hindsight Long-Term Memories: {hs_memories}\n"
        f"Brand Profile: {brand_summary}\n"
        f"Covered Topics: {[t.model_dump(mode='json') for t in base.covered_topics]}\n"
        f"Repeated Topics (avoid over-indexing): {[t.model_dump(mode='json') for t in base.repeated_topics]}\n"
        f"Low Coverage Topics: {[t.model_dump(mode='json') for t in base.low_coverage_topics]}\n"
        f"Missing Brand Pillars: {[t.model_dump(mode='json') for t in base.missing_topics]}\n"
        f"Recent Content History: {recent_titles}\n"
    )

    try:
        data = chat_completion_json(system_prompt=system_prompt, user_prompt=user_prompt, temperature=0.35)
        raw_recs = data.get("recommendations", [])
        recs: List[GapRecommendation] = []
        for r in raw_recs[:6]:
            if not isinstance(r, dict) or not r.get("topic"):
                continue
            recs.append(
                GapRecommendation(
                    topic=str(r.get("topic", "")),
                    suggested_title=str(r.get("suggested_title", "")),
                    recommended_platform=str(r.get("recommended_platform", "LinkedIn")),
                    angle=str(r.get("angle", "")),
                    rationale=str(r.get("rationale", "")),
                    priority="high" if str(r.get("priority", "")).lower() == "high" else "medium",
                )
            )
        base.ai_recommendations = recs
        base.ai_configured = True
        base.ai_error = None
    except OpenAINotConfiguredError as exc:
        base.ai_recommendations = []
        base.ai_error = exc.message

    return base
