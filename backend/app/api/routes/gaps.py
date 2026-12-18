from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import User
from app.schemas.gaps import GapAnalysisResponse
from app.services.gap_service import compute_topic_coverage, generate_gap_analysis_with_ai

router = APIRouter(prefix="/gaps", tags=["Content Gap Analysis"])


@router.get("", response_model=GapAnalysisResponse)
def get_topic_gaps(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return compute_topic_coverage(db, current_user.id)


@router.post("/recommendations", response_model=GapAnalysisResponse)
def get_ai_gap_recommendations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return generate_gap_analysis_with_ai(db, current_user.id)
