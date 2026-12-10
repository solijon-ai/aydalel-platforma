"""Yangi so'rovni kimga berish (CLAUDE.md 7.17).

Tartib: mijozning o'z menejeri → ro'yxatga olingan qoidalar (6-qadam: manba sifati ×
menejer konversiyasi) → sozlamadagi rollardagi eng kam band xodim (ochiq bitimlar soni).

So'rov kelganda menejer topilmasa (masalan, `lead_roles` dagi rolda hali hech kim yo'q), bitim
mas'ulsiz qoladi: shablondagi `deal.created` qoidasi rahbar/egaga bir marta xabar beradi, worker
esa (`assign_unowned`) menejer paydo bo'lishi bilan yangi so'rovlarni avtomatik taqsimlaydi.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.models import Membership, MembershipRole, Role
from platform_core.models.crm import Contact, Deal, Task
from platform_core.services import audit, notifications, outbox, settings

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


# Bir chaqiruvda ko'pi bilan shuncha bitim (worker har daqiqa ishlaydi, qolgani keyingisida).
_SWEEP_BATCH = 200


async def assign_unowned(session: AsyncSession, tenant_id: UUID) -> int:
    """Mas'ulsiz ochiq yangi so'rovlarni taqsimlash (worker, har daqiqa). Nechta biriktirildi.

    Oyna — `auto_assign_unowned_days` (0 — o'chirilgan): eski, unutilgan bitimlar o'z-o'zidan
    kimgadir yuklanib qolmasin. Biriktirilganda bitimning mas'ulsiz ochiq vazifalari va mas'ulsiz
    mijoz kartasi ham shu xodimga o'tadi; yangi mas'ulga xabar, auditda yozuv.
    """
    days = int(await settings.get_value(session, tenant_id, "auto_assign_unowned_days") or 0)
    if days <= 0:
        return 0
    rows = (
        await session.scalars(
            select(Deal)
            .where(
                Deal.tenant_id == tenant_id,
                Deal.owner_id.is_(None),
                Deal.stage_kind == "open",
                Deal.deleted_at.is_(None),
                Deal.created_at >= datetime.now(UTC) - timedelta(days=days),
            )
            .order_by(Deal.created_at)
            .limit(_SWEEP_BATCH)
        )
    ).all()
    if not rows:
        return 0
    assigned = 0
    for deal in rows:
        contact = await session.get(Contact, deal.contact_id) if deal.contact_id else None
        owner = await pick_owner(session, tenant_id, contact=contact, source_id=deal.source_id)
        if owner is None:
            continue
        deal.owner_id = owner
        if contact is not None and contact.owner_id is None:
            contact.owner_id = owner
        await session.execute(
            update(Task)
            .where(
                Task.tenant_id == tenant_id,
                Task.deal_id == deal.id,
                Task.status == "open",
                Task.assignee_id.is_(None),
                Task.deleted_at.is_(None),
            )
            .values(assignee_id=owner)
        )
        await session.flush()
        await audit.record(
            session,
            tenant_id=tenant_id,
            action="deal.auto_assigned",
            object_type="deal",
            object_id=deal.id,
            old={"owner_id": None},
            new={"owner_id": str(owner)},
        )
        await outbox.emit(
            session,
            tenant_id=tenant_id,
            event_type="deal.updated",
            payload={"id": str(deal.id), "fields": ["owner_id"], "by": None, "system": True},
        )
        await notifications.notify(
            session,
            tenant_id=tenant_id,
            membership_ids=[owner],
            kind="sales.lead_assigned",
            title_key="notify.lead_assigned",
            params={"title": deal.title},
            link=f"/deals/{deal.id}",
        )
        assigned += 1
    await session.flush()
    return assigned
