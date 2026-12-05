"""Domen hodisalari (transactional outbox).

Modullar bir-birini to'g'ridan-to'g'ri chaqirmaydi. O'zgarish qilgan kod `emit()` chaqiradi —
hodisa shu tranzaksiyada `outbox_events` ga yoziladi. Worker `relay_all()` orqali hodisalarni
obunachilarga yetkazadi:

    @on("member.deactivated")
    async def transfer_clients(session: AsyncSession, event: OutboxEvent) -> None: ...

Obunachi kamida bir marta chaqiriladi (xatoda qayta uriniladi), shuning uchun idempotent
bo'lishi kerak.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from collections.abc import Awaitable, Callable, Mapping
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from platform_core.db.session import db_context
from platform_core.models import OutboxEvent, Tenant
from platform_core.security.masking import mask_mapping

logger = logging.getLogger(__name__)

Handler = Callable[[AsyncSession, OutboxEvent], Awaitable[None]]
MAX_ATTEMPTS = 10

_handlers: dict[str, list[Handler]] = defaultdict(list)


def on(event_type: str) -> Callable[[Handler], Handler]:
    def register(handler: Handler) -> Handler:
        _handlers[event_type].append(handler)
        return handler

    return register


def handlers_for(event_type: str) -> list[Handler]:
    """Aniq tur obunachilari, keyin "*" (barcha hodisalar: avtomatlashtirish qoidalari)."""
    return [*_handlers.get(event_type, ()), *_handlers.get("*", ())]


async def emit(
    session: AsyncSession, *, tenant_id: UUID, event_type: str, payload: Mapping[str, Any]
) -> None:
    """Hodisani joriy tranzaksiyaga qo'shadi. Tranzaksiya bekor bo'lsa hodisa ham yo'qoladi."""
    session.add(OutboxEvent(tenant_id=tenant_id, event_type=event_type, payload=dict(payload)))
    await session.flush()


async def process_pending(session: AsyncSession, tenant_id: UUID, *, limit: int = 100) -> int:
    """Bitta tenantning kutayotgan hodisalarini obunachilarga yetkazadi."""
    events = (
        await session.scalars(
            select(OutboxEvent)
            .where(
                OutboxEvent.tenant_id == tenant_id,
                OutboxEvent.processed_at.is_(None),
                OutboxEvent.attempts < MAX_ATTEMPTS,
            )
            .order_by(OutboxEvent.id)
            .limit(limit)
            .with_for_update(skip_locked=True)
        )
    ).all()

    done = 0
    for event in events:
        try:
            # Savepoint: bitta obunachining xatosi boshqa hodisalarni bekor qilmaydi.
            async with session.begin_nested():
                for handler in handlers_for(event.event_type):
                    await handler(session, event)
        except Exception as exc:
            event.attempts += 1
            event.last_error = type(exc).__name__
            logger.exception(
                "outbox obunachisi xato berdi",
                extra={"event_id": str(event.id), "event_type": event.event_type},
            )
        else:
            event.processed_at = datetime.now(UTC)
            done += 1
    await session.flush()
    return done


async def relay_all(engine: AsyncEngine, *, limit_per_tenant: int = 100) -> int:
    """Barcha faol tenantlar bo'yicha aylanadi. `engine` — app_worker roli bilan ulangan."""
    async with db_context(engine=engine) as session:
        tenant_ids = (
            await session.scalars(
                select(Tenant.id).where(Tenant.status == "active", Tenant.deleted_at.is_(None))
            )
        ).all()

    total = 0
    for tenant_id in tenant_ids:
        try:
            async with db_context(tenant_id=tenant_id, engine=engine) as session:
                total += await process_pending(session, tenant_id, limit=limit_per_tenant)
        except Exception:
            # Bitta tenantdagi nosozlik qolganlarini to'xtatmaydi.
            logger.exception("outbox: tenant qayta ishlanmadi", extra={"tenant_id": str(tenant_id)})
    return total


# Shaxsning o'ziga ham yuboriladigan hodisalar (2FA o'zgarishi: "bu men emasman" deyish uchun).
_SUBJECT_NOTIFIED = frozenset({"security.mfa_enabled", "security.mfa_disabled"})


@on("security.bruteforce_suspected")
@on("security.refresh_token_reuse")
@on("auth.new_device_login")
@on("security.mfa_enabled")
@on("security.mfa_disabled")
@on("security.bulk_read")
@on("security.night_bulk_read")
async def _log_security_event(session: AsyncSession, event: OutboxEvent) -> None:
    """Xavfsizlik hodisasi: logga va egaga xabarnoma (staff_bot Telegram'ga yetkazadi)."""
    from platform_core.services import notifications

    logger.warning(
        "xavfsizlik hodisasi",
        extra={"event_type": event.event_type, "tenant_id": str(event.tenant_id)}
        | mask_mapping(event.payload),
    )
    owners = await notifications.members_with_role(session, event.tenant_id, "owner")
    who = ""
    recipients = list(owners)
    member_id = event.payload.get("membership_id")
    if member_id:
        from platform_core.models import Membership

        member = await session.get(Membership, UUID(str(member_id)))
        if member is not None and member.tenant_id == event.tenant_id:
            who = member.display_name
            if event.event_type in _SUBJECT_NOTIFIED:
                recipients.append(member.id)
    await notifications.notify(
        session,
        tenant_id=event.tenant_id,
        membership_ids=recipients,
        kind=event.event_type,
        title_key=f"notify.{event.event_type.replace('.', '_')}",
        params={
            "ip": str(event.payload.get("ip", "")),
            "name": who or "—",
            "rows": str(event.payload.get("rows", "")),
        },
        link="/settings/audit",
    )
