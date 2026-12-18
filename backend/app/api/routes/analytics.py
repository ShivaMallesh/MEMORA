from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import User
from app.schemas.analytics import DashboardSummary, PerformanceAnalyticsResponse
from app.services.analytics_service import get_dashboard_summary, get_performance_analytics

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/dashboard", response_model=DashboardSummary)
def dashboard_analytics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_dashboard_summary(db, current_user.id)


@router.get("/performance", response_model=PerformanceAnalyticsResponse)
def performance_analytics(
    date_range: str = Query(default="30d", pattern="^(7d|30d|90d|all|custom)$"),
    platform: Optional[str] = Query(default=None),
    start_date: Optional[datetime] = Query(default=None),
    end_date: Optional[datetime] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_performance_analytics(
        db=db,
        user_id=current_user.id,
        date_range=date_range,
        platform=platform,
        start_date=start_date,
        end_date=end_date,
    )
