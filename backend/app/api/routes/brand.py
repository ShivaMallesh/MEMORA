from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import BrandProfile, User
from app.schemas.brand import BrandProfileOut, BrandProfileUpsert
from app.services.hindsight_service import retain_brand_profile_memory
from app.services.memory_service import upsert_brand_embedding

router = APIRouter(prefix="/brand", tags=["Brand Voice"])


def _compute_completeness(profile: BrandProfile) -> int:
    checks = [
        bool(profile.brand_name.strip()),
        bool(profile.industry.strip()),
        bool(profile.target_audience.strip()),
        bool(profile.tone_of_voice.strip()),
        bool(profile.writing_guidelines.strip()),
        len(profile.content_pillars or []) > 0,
        len(profile.avoid_topics or []) > 0,
        bool(profile.sample_copy.strip()),
    ]
    return int(round((sum(checks) / len(checks)) * 100))


def _serialize_brand(profile: BrandProfile) -> BrandProfileOut:
    out = BrandProfileOut.model_validate(profile)
    out.completeness_score = _compute_completeness(profile)
    return out


@router.get("", response_model=Optional[BrandProfileOut])
def get_brand_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.execute(
        select(BrandProfile).where(BrandProfile.user_id == current_user.id)
    ).scalar_one_or_none()
    if not profile:
        return None
    return _serialize_brand(profile)


@router.put("", response_model=BrandProfileOut)
def upsert_brand_profile(
    payload: BrandProfileUpsert,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.execute(
        select(BrandProfile).where(BrandProfile.user_id == current_user.id)
    ).scalar_one_or_none()

    pillars = [p.strip() for p in payload.content_pillars if p.strip()]
    avoid = [a.strip() for a in payload.avoid_topics if a.strip()]

    if profile:
        profile.brand_name = payload.brand_name.strip()
        profile.industry = payload.industry.strip()
        profile.target_audience = payload.target_audience.strip()
        profile.tone_of_voice = payload.tone_of_voice.strip()
        profile.writing_guidelines = payload.writing_guidelines.strip()
        profile.content_pillars = pillars
        profile.avoid_topics = avoid
        profile.sample_copy = payload.sample_copy.strip()
    else:
        profile = BrandProfile(
            user_id=current_user.id,
            brand_name=payload.brand_name.strip(),
            industry=payload.industry.strip(),
            target_audience=payload.target_audience.strip(),
            tone_of_voice=payload.tone_of_voice.strip(),
            writing_guidelines=payload.writing_guidelines.strip(),
            content_pillars=pillars,
            avoid_topics=avoid,
            sample_copy=payload.sample_copy.strip(),
        )
        db.add(profile)

    db.commit()
    db.refresh(profile)
    upsert_brand_embedding(db, current_user.id, profile)
    retain_brand_profile_memory(current_user.id, profile)
    return _serialize_brand(profile)
