"""AI (LLM) kunlik byudjeti: tenant bo'yicha chaqiruvlar va tokenlar soni.

Hisob `ai_requests` jurnalidan (har bir LLM chaqiruvi shu yerga yoziladi), "kun" — tenant vaqt
zonasida. Chegara platforma sozlamasida (`AI_DAILY_CALLS_PER_TENANT`,
`AI_DAILY_TOKENS_PER_TENANT`; 0 — cheklanmagan). Kompaniya o'z sozlamasida (`tenants.settings`:
`ai_daily_calls`, `ai_daily_tokens`) uni faqat pasaytira oladi, oshira olmaydi.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, time
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.config import get_settings
from platform_core.errors import RateLimited
from platform_core.models import Tenant
from platform_core.models.ai import AiRequest
from platform_core.timeutil import DEFAULT_TIMEZONE


@dataclass(frozen=True, slots=True)
class Usage:
    calls: int
    tokens: int
    max_calls: int
    max_tokens: int

    @property
    def exceeded(self) -> bool:
        return (self.max_calls > 0 and self.calls >= self.max_calls) or (
            self.max_tokens > 0 and self.tokens >= self.max_tokens
        )


def _limit(platform: int, tenant_value: Any) -> int:
    """Kompaniya chegarasi platformanikidan past bo'lsagina qo'llanadi."""
    if isinstance(tenant_value, int) and not isinstance(tenant_value, bool) and tenant_value > 0:
        return tenant_value if platform <= 0 else min(platform, tenant_value)
    return platform


def _day_start(tz_name: str | None, now: datetime) -> datetime:
    try:
        zone = ZoneInfo(tz_name or DEFAULT_TIMEZONE)
    except (ZoneInfoNotFoundError, ValueError):
        zone = ZoneInfo(DEFAULT_TIMEZONE)
    local = now.astimezone(zone)
    return datetime.combine(local.date(), time.min, tzinfo=zone).astimezone(UTC)


async def usage_today(
    session: AsyncSession, tenant_id: UUID, *, now: datetime | None = None
) -> Usage:
    settings = get_settings()
    row = (
        await session.execute(
            select(Tenant.timezone, Tenant.settings).where(Tenant.id == tenant_id)
        )
    ).one_or_none()
    tz_name, tenant_settings = row if row is not None else (None, {})
    tenant_settings = tenant_settings or {}
    since = _day_start(tz_name, now or datetime.now(UTC))
    calls, tokens = (
        await session.execute(
            select(
                func.count(),
                func.coalesce(func.sum(AiRequest.input_tokens + AiRequest.output_tokens), 0),
            ).where(AiRequest.tenant_id == tenant_id, AiRequest.created_at >= since)
        )
    ).one()
    return Usage(
        calls=int(calls),
        tokens=int(tokens),
        max_calls=_limit(settings.ai_daily_calls_per_tenant, tenant_settings.get("ai_daily_calls")),
        max_tokens=_limit(
            settings.ai_daily_tokens_per_tenant, tenant_settings.get("ai_daily_tokens")
        ),
    )


async def allowed(session: AsyncSession, tenant_id: UUID) -> bool:
    """Fon vazifalari uchun: byudjet tugagan bo'lsa False (LLM chaqirilmaydi)."""
    return not (await usage_today(session, tenant_id)).exceeded


async def require(session: AsyncSession, tenant_id: UUID) -> None:
    """API uchun: byudjet tugagan bo'lsa 429 `ai.budget_exceeded`."""
    if not await allowed(session, tenant_id):
        raise RateLimited("ai.budget_exceeded")
