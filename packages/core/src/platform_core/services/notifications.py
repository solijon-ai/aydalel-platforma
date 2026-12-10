"""Xodimlarga xabarnomalar. Ilovada ko'rinadi; `notification.created` hodisasi orqali
staff_bot Telegram'ga ham yetkazadi."""

from __future__ import annotations

import contextlib
from collections.abc import Iterable, Mapping
from datetime import UTC, date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.formatting import fmt_amount, fmt_date
from platform_core.i18n import translate
from platform_core.models import Membership, MembershipRole, Role, RolePermission
from platform_core.models.crm import Notification
from platform_core.modules import WILDCARD
from platform_core.rbac import Principal
from platform_core.services import outbox


async def members_with_permission(
    session: AsyncSession, tenant_id: UUID, permission: str
) -> list[UUID]:
    """Ruxsatga ega faol xodimlar (egasi `*` bilan har doim kiradi)."""
    rows = await session.execute(
        select(Membership.id)
        .distinct()
        .join(MembershipRole, MembershipRole.membership_id == Membership.id)
        .join(Role, Role.id == MembershipRole.role_id)
        .join(RolePermission, RolePermission.role_id == Role.id)
        .where(
            Membership.tenant_id == tenant_id,
            Membership.status == "active",
            Membership.deleted_at.is_(None),
            Role.deleted_at.is_(None),
            or_(RolePermission.permission == permission, RolePermission.permission == WILDCARD),
        )
    )
    return [row[0] for row in rows]


async def members_with_role(session: AsyncSession, tenant_id: UUID, role_code: str) -> list[UUID]:
    rows = await session.execute(
        select(Membership.id)
        .join(MembershipRole, MembershipRole.membership_id == Membership.id)
        .join(Role, Role.id == MembershipRole.role_id)
        .where(
            Membership.tenant_id == tenant_id,
            Membership.status == "active",
            Membership.deleted_at.is_(None),
            Role.code == role_code,
        )
    )
    return [row[0] for row in rows]


async def manager_of(session: AsyncSession, tenant_id: UUID, membership_id: UUID) -> UUID | None:
    return (
        await session.execute(
            select(Membership.reports_to_id).where(
                Membership.tenant_id == tenant_id, Membership.id == membership_id
            )
        )
    ).scalar_one_or_none()


async def notify(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    membership_ids: Iterable[UUID | None],
    kind: str,
    title_key: str,
    params: Mapping[str, Any] | None = None,
    link: str | None = None,
) -> list[Notification]:
    created: list[Notification] = []
    for membership_id in dict.fromkeys(m for m in membership_ids if m is not None):
        item = Notification(
            tenant_id=tenant_id,
            membership_id=membership_id,
            kind=kind,
            title_key=title_key,
            params={k: str(v) for k, v in (params or {}).items()},
            link=link,
        )
        session.add(item)
        created.append(item)
    if not created:
        return created
    await session.flush()
    await outbox.emit(
        session,
        tenant_id=tenant_id,
        event_type="notification.created",
        payload={"ids": [str(n.id) for n in created], "kind": kind},
    )
    return created


# Summa parametrlari: matnda «660 000», «134 247 461,68» ko'rinishida (o'quvchi tilida).
_MONEY_PARAMS = frozenset(
    {"amount", "revenue", "profit", "cash", "overdue", "forecast", "plan", "spend", "balance"}
)
# Sana parametrlari: ISO (2026-12-15) → 15.12.2026.
_DATE_PARAMS = frozenset({"date", "deadline"})


def render_params(params: Mapping[str, Any] | None, lang: str) -> dict[str, str]:
    """Parametrlarni ko'rsatish uchun formatlaydi. Saqlangan qiymat o'zgarmaydi (xom satr) —
    shuning uchun til o'quvchining tiliga qarab tanlanadi."""
    out: dict[str, str] = {}
    for key, raw in (params or {}).items():
        value = str(raw)
        if key in _MONEY_PARAMS:
            value = fmt_amount(value, lang)
        elif key in _DATE_PARAMS:
            with contextlib.suppress(ValueError):
                value = fmt_date(date.fromisoformat(value))
        out[key] = value
    return out


def render(notification: Notification, lang: str) -> str:
    return translate(notification.title_key, lang, render_params(notification.params, lang))


async def list_for(
    session: AsyncSession,
    principal: Principal,
    *,
    unread_only: bool = False,
    cursor: UUID | None = None,
    limit: int = 50,
) -> tuple[list[Notification], UUID | None]:
    query = select(Notification).where(
        Notification.tenant_id == principal.tenant_id,
        Notification.membership_id == principal.membership_id,
        Notification.deleted_at.is_(None),
    )
    if unread_only:
        query = query.where(Notification.read_at.is_(None))
    if cursor is not None:
        query = query.where(Notification.id < cursor)
    rows = (await session.scalars(query.order_by(Notification.id.desc()).limit(limit + 1))).all()
    return list(rows[:limit]), (rows[limit - 1].id if len(rows) > limit else None)


async def unread_count(session: AsyncSession, principal: Principal) -> int:
    return int(
        await session.scalar(
            select(func.count())
            .select_from(Notification)
            .where(
                Notification.tenant_id == principal.tenant_id,
                Notification.membership_id == principal.membership_id,
                Notification.read_at.is_(None),
                Notification.deleted_at.is_(None),
            )
        )
        or 0
    )


async def mark_read(
    session: AsyncSession, principal: Principal, ids: list[UUID] | None = None
) -> int:
    query = update(Notification).where(
        Notification.tenant_id == principal.tenant_id,
        Notification.membership_id == principal.membership_id,
        Notification.read_at.is_(None),
    )
    if ids is not None:
        query = query.where(Notification.id.in_(ids))
    result = await session.execute(query.values(read_at=datetime.now(UTC)))
    return int(getattr(result, "rowcount", 0) or 0)
