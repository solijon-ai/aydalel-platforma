"""Rejali vazifalar uchun: barcha faol tenantlar bo'yicha aylanish (worker roli bilan).

Har bir tenant alohida tranzaksiyada, o'z RLS kontekstida; bittasidagi xato qolganlarini
to'xtatmaydi.
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from platform_core.db.session import db_context
from platform_core.models import Tenant

logger = logging.getLogger(__name__)

TenantJob = Callable[[AsyncSession, UUID], Awaitable[int]]


async def tenant_ids(engine: AsyncEngine) -> list[UUID]:
    async with db_context(engine=engine) as session:
        return list(
            (
                await session.scalars(
                    select(Tenant.id).where(Tenant.status == "active", Tenant.deleted_at.is_(None))
                )
            ).all()
        )


async def for_each_tenant(engine: AsyncEngine, job: TenantJob, *, name: str = "") -> int:
    total = 0
    for tenant_id in await tenant_ids(engine):
        try:
            async with db_context(tenant_id=tenant_id, engine=engine) as session:
                total += await job(session, tenant_id)
        except Exception:
            logger.exception(
                "rejali vazifa xato berdi", extra={"job": name, "tenant_id": str(tenant_id)}
            )
    return total
