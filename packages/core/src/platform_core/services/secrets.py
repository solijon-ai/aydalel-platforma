"""Sirlar (CLAUDE.md 4.3): Meta token, bot tokeni, 1C paroli, bank kalitlari.

Faqat envelope encryption bilan saqlanadi; qiymat API javobiga, logga, xato xabariga,
AI promptiga hech qachon chiqmaydi. Ochish konteksti tenant va nomga bog'langan: boshqa
tenantning shifrlangan qiymatini ko'chirib qo'yish ishlamaydi.
"""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.errors import NotFound
from platform_core.models.inbox import Secret
from platform_core.security import crypto


def _context(tenant_id: UUID, secret_id: UUID) -> str:
    return f"secret:{tenant_id}:{secret_id}"


async def put(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    name: str,
    kind: str,
    value: str,
    created_by: UUID | None = None,
    secret_id: UUID | None = None,
) -> Secret:
    """Yangi sir yoki mavjudini almashtirish (rotatsiya)."""
    secret: Secret | None = None
    if secret_id is not None:
        secret = await session.scalar(
            select(Secret).where(Secret.tenant_id == tenant_id, Secret.id == secret_id)
        )
    if secret is None:
        secret = Secret(
            tenant_id=tenant_id, name=name, kind=kind, ciphertext="-", created_by=created_by
        )
        session.add(secret)
        await session.flush()
    else:
        secret.rotated_at = datetime.now(UTC)
    secret.ciphertext = crypto.encrypt(value, context=_context(tenant_id, secret.id))
    await session.flush()
    return secret


async def reveal(session: AsyncSession, tenant_id: UUID, secret_id: UUID) -> str:
    """Faqat ulagich chaqirishdan oldin, server ichida ishlatiladi."""
    secret = await session.scalar(
        select(Secret).where(
            Secret.tenant_id == tenant_id, Secret.id == secret_id, Secret.deleted_at.is_(None)
        )
    )
    if secret is None:
        raise NotFound()
    return crypto.decrypt(secret.ciphertext, context=_context(tenant_id, secret.id))
