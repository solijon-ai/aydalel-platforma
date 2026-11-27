"""Platforma admini: kompaniyalar ro'yxati va obunani boshqarish.

Kompaniyaning biznes ma'lumotiga (mijozlar, bitimlar, pul) bu yerdan yo'l yo'q — faqat nomi,
shabloni, xodimlar soni va tarifi. Tarif o'zgarishi o'sha kompaniyaning audit jurnaliga
yoziladi: egasi kim va qachon o'zgartirganini ko'radi.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.db.session import db_context
from platform_core.errors import NotFound, ValidationFailed
from platform_core.models import Tenant
from platform_core.rbac import Principal
from platform_core.services import audit, billing, platform_settings


@dataclass(frozen=True, slots=True)
class TenantRow:
    id: UUID
    slug: str
    name: str
    template_key: str
    status: str
    created_at: datetime
    billing: dict[str, Any]


async def _billing_of(tenant_id: UUID) -> dict[str, Any]:
    # Xodimlar soni va obuna tenant RLS ostida: har kompaniya o'z kontekstida o'qiladi.
    async with db_context(tenant_id=tenant_id) as scoped:
        return await billing.overview(scoped, tenant_id)


async def list_tenants(session: AsyncSession, principal: Principal) -> list[TenantRow]:
    await platform_settings.require_admin(session, principal)
    tenants = (
        await session.scalars(
            select(Tenant).where(Tenant.deleted_at.is_(None)).order_by(Tenant.created_at)
        )
    ).all()
    return [
        TenantRow(
            id=t.id,
            slug=t.slug,
            name=t.name,
            template_key=t.template_key,
            status=t.status,
            created_at=t.created_at,
            billing=await _billing_of(t.id),
        )
        for t in tenants
    ]


async def set_subscription(
    session: AsyncSession,
    principal: Principal,
    tenant_id: UUID,
    *,
    plan_code: str | None,
    status: str = "active",
) -> TenantRow:
    """Kompaniyaga tarif biriktiradi; `plan_code=None` — obunani olib tashlaydi (cheklovsiz)."""
    await platform_settings.require_admin(session, principal)
    if status not in {"trial", "active"}:
        raise ValidationFailed("platform.bad_subscription_status")
    tenant = await session.scalar(
        select(Tenant).where(Tenant.id == tenant_id, Tenant.deleted_at.is_(None))
    )
    if tenant is None:
        raise NotFound()
    async with db_context(tenant_id=tenant_id) as scoped:
        before = await billing.current(scoped, tenant_id)
        old_plan = before[1].code if before else None
        if plan_code is None:
            await billing.cancel(scoped, tenant_id)
        else:
            await billing.subscribe(scoped, tenant_id, plan_code, status=status)
        # Kompaniyaning o'z jurnaliga: egasi tarifni kim o'zgartirganini ko'radi.
        await audit.record(
            scoped,
            tenant_id=tenant_id,
            actor_account_id=principal.account_id,
            action="billing.subscription_set",
            object_type="tenant",
            object_id=tenant_id,
            old={"plan_code": old_plan},
            new={"plan_code": plan_code, "status": status if plan_code else None, "by": "platform"},
        )
    return TenantRow(
        id=tenant.id,
        slug=tenant.slug,
        name=tenant.name,
        template_key=tenant.template_key,
        status=tenant.status,
        created_at=tenant.created_at,
        billing=await _billing_of(tenant_id),
    )
