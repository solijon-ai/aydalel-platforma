"""Tenant vaqt zonasidagi "bugun" (CLAUDE.md 12: bazada UTC, ko'rsatishda tenant zonasi).

Konteynerlar UTC'da ishlaydi: `date.today()` Toshkentda 00:00–05:00 oralig'ida kechagi
sanani beradi (invoys, xarajat, KPI davri). Biznes sanasi doim shu yordamchilar orqali olinadi.
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.models import Tenant

DEFAULT_TIMEZONE = "Asia/Tashkent"


def _zone(tz_name: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(tz_name or DEFAULT_TIMEZONE)
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo(DEFAULT_TIMEZONE)


def local_date(moment: datetime, tz_name: str | None) -> date:
    """Vaqt nuqtasining tenant zonasidagi sanasi. Zonasiz `datetime` UTC deb olinadi."""
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    return moment.astimezone(_zone(tz_name)).date()


def tenant_today(tz_name: str | None, *, now: datetime | None = None) -> date:
    """Tenant vaqt zonasidagi bugungi sana. `now` — testlar uchun (soat o'rniga)."""
    return local_date(now if now is not None else datetime.now(UTC), tz_name)


async def tenant_timezone(session: AsyncSession, tenant_id: UUID) -> str:
    """Tenant vaqt zonasini bir marta o'qish (topilmasa — standart zona)."""
    tz_name = await session.scalar(select(Tenant.timezone).where(Tenant.id == tenant_id))
    return tz_name or DEFAULT_TIMEZONE


async def tenant_today_for(session: AsyncSession, tenant_id: UUID) -> date:
    """Faqat `tenant_id` ma'lum bo'lganda: zonani bazadan olib, tenant bugunini qaytaradi."""
    return tenant_today(await tenant_timezone(session, tenant_id))
