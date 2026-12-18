import re
from datetime import datetime, timedelta, timezone
from typing import List
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import (
    BrandProfile,
    Content,
    ContentCalendar,
    ContentMetric,
    Topic,
)
from app.services.memory_service import upsert_brand_embedding, upsert_content_embedding


def slugify_topic(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return slug or "general"


def get_or_create_topics(db: Session, user_id: UUID, topic_names: List[str]) -> List[Topic]:
    """Normalize and resolve Topic ORM instances for a user without duplicates."""
    seen: set[str] = set()
    resolved: List[Topic] = []
    for raw in topic_names:
        clean = raw.strip()
        if not clean:
            continue
        slug = slugify_topic(clean)
        if slug in seen:
            continue
        seen.add(slug)
        topic = db.execute(
            select(Topic).where(Topic.user_id == user_id, Topic.slug == slug)
        ).scalar_one_or_none()
        if not topic:
            topic = Topic(user_id=user_id, name=clean, slug=slug, category="Strategy")
            db.add(topic)
            db.flush()
        resolved.append(topic)
    return resolved


def seed_starter_workspace(db: Session, user_id: UUID) -> dict:
    """Populate realistic PostgreSQL records for testing or evaluating MEMORA end-to-end."""
    existing_brand = db.execute(
        select(BrandProfile).where(BrandProfile.user_id == user_id)
    ).scalar_one_or_none()

    if not existing_brand:
        existing_brand = BrandProfile(
            user_id=user_id,
            brand_name="Veloce AI",
            industry="B2B SaaS & Revenue Operations",
            target_audience="VP of Marketing, Growth Leads, and Technical Founders at Series A-C SaaS startups",
            tone_of_voice="Analytical, crisp, authoritative, zero-fluff",
            writing_guidelines="Lead with concrete metrics or counter-intuitive observations. Use short paragraphs, real examples, and clear takeaways.",
            content_pillars=[
                "AI Workflow Automation",
                "Product-Led Growth",
                "Customer Case Studies",
                "Engineering Culture",
                "Pricing & Packaging",
            ],
            avoid_topics=["Generic motivational quotes", "Unverified AI hype", "Crypto speculation"],
            sample_copy="Most teams automate reporting after pipeline drops. High-velocity RevOps teams wire anomaly alerts directly into customer onboarding.",
        )
        db.add(existing_brand)
        db.commit()
        db.refresh(existing_brand)
        upsert_brand_embedding(db, user_id, existing_brand)

    now = datetime.now(timezone.utc)
    starter_contents = [
        {
            "title": "How We Cut Onboarding Time by 42% Using Event-Driven Workflows",
            "summary": "Breakdown of our activation pipeline redesign and telemetry triggers.",
            "body": "When Series B teams stall in onboarding, it is rarely a UX issue—it is missing context. We instrumented 4 activation milestones and connected real-time Slack playbooks...",
            "platform": "LinkedIn",
            "status": "published",
            "content_type": "case-study",
            "days_ago": 24,
            "topics": ["AI Workflow Automation", "Product-Led Growth"],
            "metrics": {"views": 18400, "likes": 620, "comments": 84, "shares": 95, "clicks": 410, "impressions": 24500, "engagement_rate": 4.93},
        },
        {
            "title": "Why AI Content Calendars Fail Without Performance Memory",
            "summary": "Stateless prompts repeat topics. Retrieval-backed strategy compounds.",
            "body": "Prompting an LLM for 10 post ideas without historical metrics produces generic filler. Here is how semantic memory changes editorial ROI...",
            "platform": "LinkedIn",
            "status": "published",
            "content_type": "thought-leadership",
            "days_ago": 18,
            "topics": ["AI Workflow Automation"],
            "metrics": {"views": 24100, "likes": 890, "comments": 132, "shares": 164, "clicks": 620, "impressions": 31000, "engagement_rate": 5.82},
        },
        {
            "title": "5 Signals Your PLG Funnel Is Leaking Enterprise Buyers",
            "summary": "Diagnostic checklist from analyzing 120 SaaS self-serve funnels.",
            "body": "Self-serve signups look healthy until expansion stalls. Watch these five usage-to-seat ratios before hiring outbound reps...",
            "platform": "Blog",
            "status": "published",
            "content_type": "article",
            "days_ago": 15,
            "topics": ["Product-Led Growth"],
            "metrics": {"views": 9600, "likes": 210, "comments": 29, "shares": 74, "clicks": 540, "impressions": 12400, "engagement_rate": 6.87},
        },
        {
            "title": "Thread: Our Weekly AI Agent Audit Loop in 4 Steps",
            "summary": "Concise breakdown of LangGraph evaluation checks in production.",
            "body": "1/ Every strategy recommendation we ship tracks retrieved context. 2/ Here is the 4-node audit pipeline we run every Friday...",
            "platform": "X",
            "status": "published",
            "content_type": "thread",
            "days_ago": 12,
            "topics": ["AI Workflow Automation"],
            "metrics": {"views": 14200, "likes": 410, "comments": 48, "shares": 112, "clicks": 260, "impressions": 19500, "engagement_rate": 4.25},
        },
        {
            "title": "Inside Veloce's Engineering RFC Process for Fast Shipping",
            "summary": "How lightweight 1-page RFCs cut review cycles in half.",
            "body": "Long architecture docs gather dust. We switched to 1-page RFCs with explicit risk matrices and automated preview environments...",
            "platform": "Newsletter",
            "status": "published",
            "content_type": "newsletter",
            "days_ago": 42,
            "topics": ["Engineering Culture"],
            "metrics": {"views": 5800, "likes": 195, "comments": 18, "shares": 31, "clicks": 480, "impressions": 7200, "engagement_rate": 10.05},
        },
        {
            "title": "Live Demo: Automating Weekly Revenue Digests with Agents",
            "summary": "12-minute walkthrough connecting warehouse metrics to executive briefs.",
            "body": "In this walkthrough we wire PostgreSQL telemetry and pgvector retrieval into an automated Monday morning brief...",
            "platform": "YouTube",
            "status": "published",
            "content_type": "video",
            "days_ago": 9,
            "topics": ["AI Workflow Automation"],
            "metrics": {"views": 7400, "likes": 310, "comments": 44, "shares": 52, "clicks": 290, "impressions": 11800, "engagement_rate": 5.90},
        },
        {
            "title": "Quick Take: Stop Publishing Generic Monday Checklists",
            "summary": "Short opinion post on audience fatigue.",
            "body": "Another 10-bullet Monday productivity thread won't convert technical buyers. Share a postmortem instead.",
            "platform": "X",
            "status": "published",
            "content_type": "post",
            "days_ago": 6,
            "topics": ["Product-Led Growth"],
            "metrics": {"views": 4100, "likes": 78, "comments": 7, "shares": 9, "clicks": 32, "impressions": 6900, "engagement_rate": 1.82},
        },
        {
            "title": "How Northstar Labs Scaled Trial-to-Paid from 8% to 17%",
            "summary": "Customer spotlight featuring real activation numbers.",
            "body": "Northstar Labs rebuilt their trial lifecycle around guided data imports. Within 60 days, trial-to-paid more than doubled...",
            "platform": "LinkedIn",
            "status": "published",
            "content_type": "case-study",
            "days_ago": 3,
            "topics": ["Customer Case Studies", "Product-Led Growth"],
            "metrics": {"views": 16900, "likes": 540, "comments": 67, "shares": 88, "clicks": 395, "impressions": 21200, "engagement_rate": 5.14},
        },
        {
            "title": "Designing Semantic Memory Layers for Content Teams",
            "summary": "Draft deep-dive on pgvector retrieval and editorial feedback loops.",
            "body": "Draft outline covering structured SQL telemetry paired with cosine similarity search across past campaigns...",
            "platform": "Blog",
            "status": "draft",
            "content_type": "article",
            "days_ago": 1,
            "topics": ["AI Workflow Automation"],
            "metrics": {"views": 0, "likes": 0, "comments": 0, "shares": 0, "clicks": 0, "impressions": 0, "engagement_rate": 0.0},
        },
    ]

    existing_titles = set(
        db.execute(select(Content.title).where(Content.user_id == user_id)).scalars().all()
    )

    created_count = 0
    for item in starter_contents:
        if item["title"] in existing_titles:
            continue
        pub_dt = now - timedelta(days=int(item["days_ago"])) if item["status"] == "published" else None
        topics = get_or_create_topics(db, user_id, item["topics"])  # type: ignore[arg-type]
        c = Content(
            user_id=user_id,
            title=str(item["title"]),
            summary=str(item["summary"]),
            body=str(item["body"]),
            platform=str(item["platform"]),
            status=str(item["status"]),
            content_type=str(item["content_type"]),
            published_at=pub_dt,
            created_at=now - timedelta(days=int(item["days_ago"])),
            topics=topics,
        )
        db.add(c)
        db.flush()

        m_data = item["metrics"]
        metric = ContentMetric(
            content_id=c.id,
            views=m_data["views"],  # type: ignore[index]
            likes=m_data["likes"],  # type: ignore[index]
            comments=m_data["comments"],  # type: ignore[index]
            shares=m_data["shares"],  # type: ignore[index]
            clicks=m_data["clicks"],  # type: ignore[index]
            impressions=m_data["impressions"],  # type: ignore[index]
            engagement_rate=m_data["engagement_rate"],  # type: ignore[index]
            recorded_at=pub_dt or now,
        )
        db.add(metric)
        db.commit()
        db.refresh(c)
        upsert_content_embedding(db, user_id, c)
        created_count += 1

    # Add upcoming calendar items if none exist
    existing_cal = db.execute(
        select(ContentCalendar).where(ContentCalendar.user_id == user_id)
    ).scalars().first()
    cal_created = 0
    if not existing_cal:
        slots = [
            ("Usage-Based Pricing Teardown for AI SaaS", "LinkedIn", "Pricing & Packaging", 2, "planned"),
            ("3 Engineering Culture Habits That Protect Deep Work", "Newsletter", "Engineering Culture", 4, "scheduled"),
            ("Customer ROI Breakdown: 90-Day Payback Benchmarks", "Blog", "Customer Case Studies", 6, "in_progress"),
        ]
        for title, platform, topic_name, offset_days, status in slots:
            db.add(
                ContentCalendar(
                    user_id=user_id,
                    title=title,
                    description=f"Planned editorial piece targeting {topic_name} for {platform}.",
                    platform=platform,
                    topic_name=topic_name,
                    scheduled_for=now + timedelta(days=offset_days),
                    status=status,
                    ai_generated=False,
                )
            )
            cal_created += 1
        db.commit()

    return {
        "contents_created": created_count,
        "calendar_events_created": cal_created,
        "brand_profile_ready": True,
    }
