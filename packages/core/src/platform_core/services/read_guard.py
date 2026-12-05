"""Ommaviy o'qishni (ma'lumot yig'ib olishni) aniqlash — CLAUDE.md 4.2, 4.4.

Butun bazani eksport qilish faqat egaga ruxsat etilgan. Ro'yxat endpointlarini sahifama-sahifa
aylanib chiqish ham amalda eksport, shuning uchun har xodim oynada o'qigan qatorlar sanaladi:

- `bulk_read_alert_rows` dan oshsa — audit (`security.bulk_read`) va egaga xabar;
- tunda (tenant vaqt zonasida) pastroq `bulk_read_night_alert_rows` chegarasi — alohida xabar;
- `bulk_read_block_rows` dan oshsa — 429 (`security.bulk_read_blocked`). Egasi bloklanmaydi
  (unga eksport ruxsat), lekin ogohlantirish va audit unga ham yoziladi (o'g'irlangan sessiya).

Ogohlantirishlar oynada bir martadan ko'p chiqmaydi. Hisoblagich ishlamasa (Redis) so'rov
to'xtatilmaydi — xato logga yoziladi.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from redis.exceptions import RedisError

from platform_core.config import get_settings
from platform_core.context import get_request_context
from platform_core.db.session import db_context
from platform_core.errors import RateLimited
from platform_core.rbac import Principal
from platform_core.security.ratelimit import RateLimiter
from platform_core.services import audit, outbox
from platform_core.timeutil import DEFAULT_TIMEZONE, tenant_timezone

logger = logging.getLogger(__name__)

OWNER_ROLE = "owner"


def is_night(moment: datetime, tz_name: str | None, start_hour: int, end_hour: int) -> bool:
    """Tenant vaqt zonasida tungi soatlarmi (`start_hour` ≤ soat yoki soat < `end_hour`)."""
    try:
        zone = ZoneInfo(tz_name or DEFAULT_TIMEZONE)
    except (ZoneInfoNotFoundError, ValueError):
        zone = ZoneInfo(DEFAULT_TIMEZONE)
    hour = moment.astimezone(zone).hour
    if start_hour <= end_hour:
        return start_hour <= hour < end_hour
    return hour >= start_hour or hour < end_hour


async def _report(principal: Principal, event_type: str, rows: int, path: str) -> None:
    """Audit + egaga hodisa. Alohida tranzaksiyada: so'rov 429 bilan tugasa ham saqlanadi."""
    ip = get_request_context().ip
    async with db_context(tenant_id=principal.tenant_id, account_id=principal.account_id) as s:
        await audit.record(
            s,
            tenant_id=principal.tenant_id,
            actor=principal,
            action=event_type,
            object_type="membership",
            object_id=principal.membership_id,
            new={"rows": rows, "path": path},
        )
        await outbox.emit(
            s,
            tenant_id=principal.tenant_id,
            event_type=event_type,
            payload={
                "membership_id": str(principal.membership_id),
                "rows": rows,
                "path": path,
                "ip": ip,
            },
        )


async def _night_now(principal: Principal) -> bool:
    settings = get_settings()
    async with db_context(tenant_id=principal.tenant_id, account_id=principal.account_id) as s:
        tz_name = await tenant_timezone(s, principal.tenant_id)
    return is_night(datetime.now(UTC), tz_name, settings.night_start_hour, settings.night_end_hour)


async def track_rows_read(
    limiter: RateLimiter, principal: Principal, rows: int, *, path: str
) -> None:
    """Ro'yxat endpointi qaytargan qatorlarni hisobga oladi; chegaradan oshsa — 429."""
    if rows <= 0:
        return
    settings = get_settings()
    window = settings.bulk_read_window_seconds
    scope = f"{principal.tenant_id}:{principal.membership_id}"
    try:
        total = await limiter.add(f"bulkread:{scope}", rows, window_seconds=window)

        async def once(kind: str) -> bool:
            return await limiter.allow(f"bulkalert:{kind}:{scope}", limit=1, window_seconds=window)

        if (
            settings.bulk_read_alert_rows > 0
            and total >= settings.bulk_read_alert_rows
            and await once("day")
        ):
            await _report(principal, "security.bulk_read", total, path)
        if (
            settings.bulk_read_night_alert_rows > 0
            and total >= settings.bulk_read_night_alert_rows
            and await _night_now(principal)
            and await once("night")
        ):
            await _report(principal, "security.night_bulk_read", total, path)
        blocked = (
            settings.bulk_read_block_rows > 0
            and total > settings.bulk_read_block_rows
            and OWNER_ROLE not in principal.roles
        )
    except RedisError:
        logger.exception("ommaviy o'qish hisoblagichi ishlamayapti")
        return
    if blocked:
        raise RateLimited("security.bulk_read_blocked")
