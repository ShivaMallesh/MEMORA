import logging
from typing import Any, Dict, List, Tuple
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.models.entities import BrandProfile, Content, MemoryEmbedding
from app.schemas.assistant import RetrievedMemoryItem
from app.services.openai_client import OpenAINotConfiguredError, create_embedding

logger = logging.getLogger(__name__)


def format_content_for_embedding(content: Content) -> str:
    topic_names = ", ".join(t.name for t in content.topics) if content.topics else "General"
    metrics_str = ""
    if content.metrics:
        metrics_str = (
            f"Views: {content.metrics.views}, Likes: {content.metrics.likes}, "
            f"Comments: {content.metrics.comments}, Shares: {content.metrics.shares}, "
            f"Engagement Rate: {content.metrics.engagement_rate}%"
        )
    parts = [
        f"Title: {content.title}",
        f"Platform: {content.platform} ({content.content_type})",
        f"Status: {content.status}",
        f"Topics: {topic_names}",
    ]
    if content.summary:
        parts.append(f"Summary: {content.summary}")
    if metrics_str:
        parts.append(f"Performance: {metrics_str}")
    parts.append(f"Body: {content.body[:3500]}")
    return "\n".join(parts)


def upsert_content_embedding(db: Session, user_id: UUID, content: Content) -> bool:
    """Create or update pgvector embedding for a content record. Returns False if OpenAI is unavailable."""
    settings = get_settings()
    if not settings.is_openai_configured:
        return False

    source_text = format_content_for_embedding(content)
    try:
        vector = create_embedding(source_text)
    except OpenAINotConfiguredError as exc:
        logger.warning("Skipping content embedding for %s: %s", content.id, exc.message)
        return False

    existing = db.execute(
        select(MemoryEmbedding).where(
            MemoryEmbedding.user_id == user_id,
            MemoryEmbedding.content_id == content.id,
            MemoryEmbedding.source_type == "content",
        )
    ).scalar_one_or_none()

    metadata = {
        "title": content.title,
        "platform": content.platform,
        "status": content.status,
        "topics": [t.name for t in content.topics],
        "engagement_rate": content.metrics.engagement_rate if content.metrics else 0.0,
    }

    if existing:
        existing.source_text = source_text
        existing.embedding = vector
        existing.metadata_json = metadata
    else:
        db.add(
            MemoryEmbedding(
                user_id=user_id,
                content_id=content.id,
                source_type="content",
                source_text=source_text,
                embedding=vector,
                metadata_json=metadata,
            )
        )
    db.commit()
    return True


def upsert_brand_embedding(db: Session, user_id: UUID, brand: BrandProfile) -> bool:
    """Embed brand voice profile in pgvector semantic memory when OpenAI is configured."""
    settings = get_settings()
    if not settings.is_openai_configured:
        return False

    source_text = (
        f"Brand: {brand.brand_name}\n"
        f"Industry: {brand.industry}\n"
        f"Audience: {brand.target_audience}\n"
        f"Tone: {brand.tone_of_voice}\n"
        f"Pillars: {', '.join(brand.content_pillars or [])}\n"
        f"Guidelines: {brand.writing_guidelines}\n"
        f"Avoid: {', '.join(brand.avoid_topics or [])}\n"
        f"Sample Copy: {brand.sample_copy[:1500]}"
    )
    try:
        vector = create_embedding(source_text)
    except OpenAINotConfiguredError as exc:
        logger.warning("Skipping brand embedding for user %s: %s", user_id, exc.message)
        return False

    existing = db.execute(
        select(MemoryEmbedding).where(
            MemoryEmbedding.user_id == user_id,
            MemoryEmbedding.source_type == "brand_profile",
        )
    ).scalar_one_or_none()

    metadata = {"brand_name": brand.brand_name, "industry": brand.industry}
    if existing:
        existing.source_text = source_text
        existing.embedding = vector
        existing.metadata_json = metadata
    else:
        db.add(
            MemoryEmbedding(
                user_id=user_id,
                content_id=None,
                source_type="brand_profile",
                source_text=source_text,
                embedding=vector,
                metadata_json=metadata,
            )
        )
    db.commit()
    return True


def search_semantic_memory(
    db: Session, user_id: UUID, query: str, limit: int = 5
) -> Tuple[List[RetrievedMemoryItem], str, str | None]:
    """
    Retrieve semantically relevant historical content via pgvector cosine distance.
    If OpenAI API is not configured, falls back to keyword structured retrieval for inspection endpoints
    while clearly labeling the retrieval mode.
    """
    settings = get_settings()
    if settings.is_openai_configured:
        try:
            query_vec = create_embedding(query)
            distance_expr = MemoryEmbedding.embedding.cosine_distance(query_vec)
            rows = db.execute(
                select(MemoryEmbedding, distance_expr.label("distance"))
                .where(
                    MemoryEmbedding.user_id == user_id,
                    MemoryEmbedding.source_type == "content",
                    MemoryEmbedding.content_id.is_not(None),
                )
                .order_by(distance_expr.asc())
                .limit(limit)
            ).all()

            if rows:
                content_ids = [row[0].content_id for row in rows if row[0].content_id]
                contents = (
                    db.execute(
                        select(Content)
                        .where(Content.id.in_(content_ids))
                        .options(selectinload(Content.metrics), selectinload(Content.topics))
                    )
                    .scalars()
                    .all()
                )
                content_map = {c.id: c for c in contents}
                results: List[RetrievedMemoryItem] = []
                for mem, dist in rows:
                    c = content_map.get(mem.content_id)  # type: ignore[arg-type]
                    if not c:
                        continue
                    similarity = round(max(0.0, 1.0 - float(dist)), 4)
                    results.append(
                        RetrievedMemoryItem(
                            content_id=c.id,
                            title=c.title,
                            platform=c.platform,
                            engagement_rate=round(c.metrics.engagement_rate, 2) if c.metrics else 0.0,
                            views=c.metrics.views if c.metrics else 0,
                            similarity=similarity,
                            topics=[t.name for t in c.topics],
                            published_at=(c.published_at or c.created_at).isoformat(),
                        )
                    )
                return results, "semantic_pgvector", None
            return [], "semantic_pgvector", "No embedded content memories found yet. Create content or backfill embeddings in Settings."
        except OpenAINotConfiguredError as exc:
            note = exc.message
        except Exception as exc:
            note = f"Semantic search fallback triggered: {exc}"
    else:
        note = (
            "PostgreSQL keyword fallback active (OPENAI_API_KEY is optional and only needed for pgvector content embeddings; "
            "Hindsight long-term memory operates independently)."
        )

    # Structured keyword fallback (explicitly labeled)
    terms = [t.lower() for t in query.split() if len(t) > 2]
    all_contents = (
        db.execute(
            select(Content)
            .where(Content.user_id == user_id)
            .options(selectinload(Content.metrics), selectinload(Content.topics))
            .order_by(Content.updated_at.desc())
        )
        .scalars()
        .all()
    )
    scored: List[Tuple[float, Content]] = []
    for c in all_contents:
        haystack = f"{c.title} {c.summary} {c.body} {' '.join(t.name for t in c.topics)}".lower()
        hits = sum(1 for term in terms if term in haystack)
        score = round(min(1.0, hits / max(len(terms), 1)), 4) if terms else 0.5
        if hits > 0 or not terms:
            scored.append((score, c))
    scored.sort(key=lambda pair: (pair[0], pair[1].metrics.engagement_rate if pair[1].metrics else 0.0), reverse=True)

    fallback_results = [
        RetrievedMemoryItem(
            content_id=c.id,
            title=c.title,
            platform=c.platform,
            engagement_rate=round(c.metrics.engagement_rate, 2) if c.metrics else 0.0,
            views=c.metrics.views if c.metrics else 0,
            similarity=score,
            topics=[t.name for t in c.topics],
            published_at=(c.published_at or c.created_at).isoformat(),
        )
        for score, c in scored[:limit]
    ]
    return fallback_results, "structured_fallback", note


def build_structured_memory_snapshot(db: Session, user_id: UUID) -> Dict[str, Any]:
    """Assemble structured content history, metrics summary, and brand voice context from PostgreSQL."""
    contents = (
        db.execute(
            select(Content)
            .where(Content.user_id == user_id)
            .options(selectinload(Content.metrics), selectinload(Content.topics))
            .order_by(Content.published_at.desc().nullslast(), Content.created_at.desc())
        )
        .scalars()
        .all()
    )
    brand = db.execute(select(BrandProfile).where(BrandProfile.user_id == user_id)).scalar_one_or_none()

    history = [
        {
            "id": str(c.id),
            "title": c.title,
            "platform": c.platform,
            "status": c.status,
            "topics": [t.name for t in c.topics],
            "published_at": (c.published_at or c.created_at).isoformat(),
            "views": c.metrics.views if c.metrics else 0,
            "engagement_rate": round(c.metrics.engagement_rate, 2) if c.metrics else 0.0,
        }
        for c in contents[:25]
    ]

    return {
        "total_contents": len(contents),
        "recent_history": history,
        "brand_profile": {
            "brand_name": brand.brand_name,
            "industry": brand.industry,
            "target_audience": brand.target_audience,
            "tone_of_voice": brand.tone_of_voice,
            "writing_guidelines": brand.writing_guidelines,
            "content_pillars": brand.content_pillars,
            "avoid_topics": brand.avoid_topics,
        }
        if brand
        else None,
    }


def backfill_user_embeddings(db: Session, user_id: UUID) -> Dict[str, Any]:
    """Generate missing pgvector embeddings for all user content and brand profile."""
    if not get_settings().is_openai_configured:
        raise OpenAINotConfiguredError(
            "OpenAI API key is required to generate semantic embeddings. Set OPENAI_API_KEY in backend/.env."
        )

    contents = (
        db.execute(
            select(Content)
            .where(Content.user_id == user_id)
            .options(selectinload(Content.metrics), selectinload(Content.topics))
        )
        .scalars()
        .all()
    )
    existing_ids = set(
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

    embedded = 0
    skipped = 0
    for c in contents:
        if c.id in existing_ids:
            skipped += 1
            continue
        if upsert_content_embedding(db, user_id, c):
            embedded += 1

    brand = db.execute(select(BrandProfile).where(BrandProfile.user_id == user_id)).scalar_one_or_none()
    if brand:
        upsert_brand_embedding(db, user_id, brand)

    return {
        "processed": len(contents),
        "embedded": embedded,
        "skipped": skipped,
        "message": f"Embedded {embedded} content items into pgvector memory ({skipped} already up-to-date).",
    }
