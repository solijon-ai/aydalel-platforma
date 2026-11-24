"""Kiruvchi webhooklar idempotentligi (CLAUDE.md 4.5): bir xil tashqi ID qayta kelsa —
qayta ishlanmaydi. Shaxsiy ma'lumot nusxasi saqlanmaydi: faqat kalitlar ro'yxati."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.models.inbox import WebhookEvent


async def accept(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    provider: str,
    external_id: str,
    payload: dict[str, Any] | None = None,
) -> UUID | None:
    """Yangi hodisa bo'lsa uning ID'si, takror bo'lsa None."""
    statement = (
        insert(WebhookEvent)
        .values(
            tenant_id=tenant_id,
            provider=provider,
            external_id=external_id[:200],
            payload={"keys": sorted(str(k) for k in (payload or {}))[:30]},
        )
        .on_conflict_do_nothing(index_elements=["tenant_id", "provider", "external_id"])
        .returning(WebhookEvent.id)
    )
    event_id: UUID | None = (await session.execute(statement)).scalar_one_or_none()
    return event_id


async def finish(
    session: AsyncSession, event_id: UUID, *, status: str = "processed", error: str | None = None
) -> None:
    event = await session.get(WebhookEvent, event_id)
    if event is not None:
        event.status = status
        event.error = error[:300] if error else None
        event.processed_at = datetime.now(UTC)
        await session.flush()
