from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.database import check_database_health, get_db
from app.models.entities import (
    BrandProfile,
    ChatSession,
    Content,
    ContentCalendar,
    MemoryEmbedding,
    Topic,
    User,
)
from app.schemas.settings import (
    BackfillEmbeddingsOut,
    GroqTestOut,
    HindsightTestOut,
    SystemStatusOut,
)
from app.services.hindsight_service import (
    get_user_hindsight_overview,
    test_hindsight_connection,
)
from app.services.memory_service import backfill_user_embeddings
from app.services.openai_client import (
    OpenAINotConfiguredError,
    get_groq_setup_instructions,
    test_groq_connection,
)
from app.services.seed_service import seed_starter_workspace

router = APIRouter(prefix="/settings", tags=["Settings & Diagnostics"])


@router.get("/status", response_model=SystemStatusOut)
def get_system_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    db_health = check_database_health()

    total_contents = db.execute(
        select(func.count(Content.id)).where(Content.user_id == current_user.id)
    ).scalar_one()

    embedded_count = db.execute(
        select(func.count(func.distinct(MemoryEmbedding.content_id))).where(
            MemoryEmbedding.user_id == current_user.id,
            MemoryEmbedding.source_type == "content",
            MemoryEmbedding.content_id.is_not(None),
        )
    ).scalar_one()

    hs_overview = get_user_hindsight_overview(
        user_id=current_user.id,
        memory_limit=1,
        ensure_bank=True,
    )

    total_int = int(total_contents or 0)
    emb_int = int(embedded_count or 0)

    return SystemStatusOut(
        app_name=settings.APP_NAME,
        environment=settings.APP_ENV,
        database_connected=db_health["connected"],
        pgvector_enabled=db_health["pgvector_enabled"],
        database_error=db_health["error"],
        groq_configured=settings.is_groq_configured,
        groq_chat_model=settings.GROQ_CHAT_MODEL,
        masked_groq_key=settings.masked_groq_key,
        hindsight_configured=bool(hs_overview.get("configured")),
        hindsight_connected=bool(hs_overview.get("connected")),
        hindsight_api_url=hs_overview.get("api_url") or settings.HINDSIGHT_API_URL,
        hindsight_bank_id=hs_overview["bank_id"],
        hindsight_total_memories=int(hs_overview.get("total_memories") or 0),
        hindsight_error=hs_overview.get("error"),
        openai_embedding_configured=settings.is_openai_configured,
        openai_embedding_model=settings.OPENAI_EMBEDDING_MODEL,
        total_user_contents=total_int,
        embedded_contents_count=emb_int,
        missing_embeddings_count=max(0, total_int - emb_int),
        setup_instructions=get_groq_setup_instructions(),
    )


@router.post("/test-groq", response_model=GroqTestOut)
def test_groq(current_user: User = Depends(get_current_user)):
    res = test_groq_connection()
    return GroqTestOut(**res)


@router.post("/test-hindsight", response_model=HindsightTestOut)
def test_hindsight(current_user: User = Depends(get_current_user)):
    res = test_hindsight_connection(current_user.id)
    return HindsightTestOut(**res)


@router.post("/backfill-embeddings", response_model=BackfillEmbeddingsOut)
def backfill_embeddings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        res = backfill_user_embeddings(db, current_user.id)
        return BackfillEmbeddingsOut(**res)
    except OpenAINotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": exc.code,
                "message": exc.message,
                "instructions": get_groq_setup_instructions(),
            },
        )


@router.post("/seed-starter")
def seed_starter_data(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = seed_starter_workspace(db, current_user.id)
    return {
        "message": "Starter content strategy dataset loaded into PostgreSQL.",
        **result,
    }


@router.delete("/workspace-data")
def reset_workspace_data(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.execute(
        delete(MemoryEmbedding).where(
            MemoryEmbedding.user_id == current_user.id
        )
    )
    db.execute(
        delete(ContentCalendar).where(
            ContentCalendar.user_id == current_user.id
        )
    )
    db.execute(
        delete(ChatSession).where(
            ChatSession.user_id == current_user.id
        )
    )
    db.execute(delete(Content).where(Content.user_id == current_user.id))
    db.execute(delete(Topic).where(Topic.user_id == current_user.id))
    db.execute(
        delete(BrandProfile).where(
            BrandProfile.user_id == current_user.id
        )
    )
    db.commit()

    return {"message": "Workspace data cleared from PostgreSQL."}
