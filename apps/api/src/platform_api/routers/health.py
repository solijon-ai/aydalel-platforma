from __future__ import annotations

from fastapi import APIRouter
from sqlalchemy import text

from platform_core.db.session import db_context

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict[str, str]:
    """Jarayon tirik."""
    return {"status": "ok"}


@router.get("/health/ready")
async def ready() -> dict[str, str]:
    """Baza bilan aloqa bor (uptime monitoring va orkestrator uchun)."""
    async with db_context() as session:
        await session.execute(text("SELECT 1"))
    return {"status": "ready"}
