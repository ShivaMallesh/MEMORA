
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import get_settings
from app.core.database import check_database_health

settings = get_settings()

app = FastAPI(
    title="MEMORA AI Content Strategy Platform API",
    version="1.0.0",
    description="Backend API for MEMORA with PostgreSQL, pgvector semantic memory, and LangGraph strategy workflows.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/health", tags=["Health"])
def health_check():
    db_health = check_database_health()
    return {
        "status": "ok" if db_health["connected"] else "degraded",
        "app": settings.APP_NAME,
        "database_connected": db_health["connected"],
        "pgvector_enabled": db_health["pgvector_enabled"],
        "groq_configured": settings.is_groq_configured,
        "hindsight_configured": settings.is_hindsight_configured,
    }
