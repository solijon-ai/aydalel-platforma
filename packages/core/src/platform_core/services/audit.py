"""Audit jurnali (CLAUDE.md 4.4): kim, qachon, qayerdan, nimani, eski va yangi qiymat."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.context import get_request_context
from platform_core.db.session import db_context
from platform_core.models import AuditLog
from platform_core.rbac import Principal
from platform_core.security.masking import mask_mapping


async def record(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    action: str,
    object_type: str,
    object_id: UUID | str | None = None,
    actor: Principal | None = None,
    actor_account_id: UUID | None = None,
    actor_membership_id: UUID | None = None,
    old: Mapping[str, Any] | None = None,
    new: Mapping[str, Any] | None = None,
) -> None:
    """O'zgarish bilan bir tranzaksiyada yoziladi. Sirlar va shaxsiy ma'lumot maskalanadi.

    `actor` bo'lmagan joylarda (kirish, chiqish — hali `Principal` yo'q) kim ekani
    `actor_account_id` + `actor_membership_id` orqali beriladi: jurnalda "Tizim" emas, xodim ko'rinadi.
    """
    ctx = get_request_context()
    session.add(
        AuditLog(
            tenant_id=tenant_id,
            actor_account_id=actor.account_id if actor else actor_account_id,
            actor_membership_id=actor.membership_id if actor else actor_membership_id,
            action=action,
            object_type=object_type,
            object_id=str(object_id) if object_id is not None else None,
            old_values=mask_mapping(old) if old is not None else None,
            new_values=mask_mapping(new) if new is not None else None,
            ip=ctx.ip,
            user_agent=ctx.user_agent,
            request_id=ctx.request_id,
        )
    )
    await session.flush()


async def record_denied(principal: Principal, permission: str, path: str) -> None:
    """Ruxsatsiz urinish. Alohida tranzaksiyada: asosiy so'rov bekor bo'lsa ham saqlanadi."""
    async with db_context(tenant_id=principal.tenant_id, account_id=principal.account_id) as s:
        await record(
            s,
            tenant_id=principal.tenant_id,
            actor=principal,
            action="access.denied",
            object_type="permission",
            object_id=permission,
            new={"path": path},
        )


@dataclass(frozen=True, slots=True)
class AuditEntry:
    id: UUID
    created_at: datetime
    actor_account_id: UUID | None
    actor_membership_id: UUID | None
    action: str
    object_type: str
    object_id: str | None
    old_values: dict[str, Any] | None
    new_values: dict[str, Any] | None
    ip: str | None


async def list_entries(
    session: AsyncSession,
    principal: Principal,
    *,
    cursor: UUID | None = None,
    limit: int = 50,
    action: str | None = None,
    object_type: str | None = None,
    object_id: str | None = None,
) -> tuple[list[AuditEntry], UUID | None]:
    """Yangidan eskiga. Kursor — oxirgi ko'rilgan yozuv ID'si (uuidv7 vaqt bo'yicha o'sadi)."""
    query = select(AuditLog).where(AuditLog.tenant_id == principal.tenant_id)
    if cursor is not None:
        query = query.where(AuditLog.id < cursor)
    if action:
        query = query.where(AuditLog.action == action)
    if object_type:
        query = query.where(AuditLog.object_type == object_type)
    if object_id:
        query = query.where(AuditLog.object_id == object_id)
    rows = (await session.scalars(query.order_by(AuditLog.id.desc()).limit(limit + 1))).all()
    entries = [
        AuditEntry(
            id=r.id,
            created_at=r.created_at,
            actor_account_id=r.actor_account_id,
            actor_membership_id=r.actor_membership_id,
            action=r.action,
            object_type=r.object_type,
            object_id=r.object_id,
            old_values=r.old_values,
            new_values=r.new_values,
            ip=r.ip,
        )
        for r in rows[:limit]
    ]
    next_cursor = entries[-1].id if len(rows) > limit else None
    return entries, next_cursor
