from fastapi import APIRouter

from app.api.routes import analytics, assistant, auth, brand, calendar, content, gaps, settings

api_router = APIRouter(prefix="/api")
api_router.include_router(auth.router)
api_router.include_router(content.router)
api_router.include_router(analytics.router)
api_router.include_router(gaps.router)
api_router.include_router(brand.router)
api_router.include_router(assistant.router)
api_router.include_router(calendar.router)
api_router.include_router(settings.router)
