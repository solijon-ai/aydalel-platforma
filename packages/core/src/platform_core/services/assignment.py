"""Yangi so'rovni kimga berish (CLAUDE.md 7.17).

Tartib: mijozning o'z menejeri → ro'yxatga olingan qoidalar (6-qadam: manba sifati ×
menejer konversiyasi) → sozlamadagi rollardagi eng kam band xodim (ochiq bitimlar soni).
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.models import Membership, MembershipRole, Role
from platform_core.models.crm import Contact, Deal
from platform_core.services import settings

Picker = Callable[[AsyncSession, UUID, UUID | None], Awaitable[UUID | None]]
PICKERS: list[Picker] = []


async def candidates(session: AsyncSession, tenant_id: UUID) -> list[UUID]:
    roles = list(await settings.get_value(session, tenant_id, "lead_roles"))
    rows = await session.execute(
        select(Membership.id)
        .distinct()
        .join(MembershipRole, MembershipRole.membership_id == Membership.id)
        .join(Role, Role.id == MembershipRole.role_id)
        .where(
            Membership.tenant_id == tenant_id,
            Membership.status == "active",
            Membership.deleted_at.is_(None),
            Role.code.in_(roles),
            Role.deleted_at.is_(None),
        )
    )
    return [row[0] for row in rows]


async def least_loaded(session: AsyncSession, tenant_id: UUID, members: list[UUID]) -> UUID | None:
    if not members:
        return None
    load = dict(
        (
            await session.execute(
                select(Deal.owner_id, func.count())
                .where(
                    Deal.tenant_id == tenant_id,
                    Deal.owner_id.in_(members),
                    Deal.stage_kind == "open",
                    Deal.deleted_at.is_(None),
                )
                .group_by(Deal.owner_id)
            )
        ).all()
    )
    return min(members, key=lambda m: (load.get(m, 0), str(m)))


async def pick_owner(
    session: AsyncSession,
    tenant_id: UUID,
    *,
    contact: Contact | None = None,
    source_id: UUID | None = None,
) -> UUID | None:
    if contact is not None and contact.owner_id is not None:
        return contact.owner_id
    for picker in PICKERS:
        chosen = await picker(session, tenant_id, source_id)
        if chosen is not None:
            return chosen
    return await least_loaded(session, tenant_id, await candidates(session, tenant_id))
