"""Ulanishlar holati va kanallar (CLAUDE.md 10).

Har bir ulagich: qayta urinish, idempotentlik, `integrations` jadvalida holat, 24 soat
ma'lumot kelmasa ogohlantirish. Bitta ulagich ishlamasa, qolgan tizim ishlayveradi.
"""

from __future__ import annotations

import secrets as pysecrets
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import NotFound
from platform_core.models.inbox import Channel, Integration
from platform_core.rbac import Principal
from platform_core.schemas.inbox import ChannelIn, IntegrationIn
from platform_core.services import notifications, outbox, secrets


async def _store_secret(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Integration | None
) -> dict[str, Any]:
    secret = data.pop("secret", None)
    if secret is not None:
        value = secret.get_secret_value() if hasattr(secret, "get_secret_value") else str(secret)
        kind = str(data.get("kind") or (existing.kind if existing else "other"))
        stored = await secrets.put(
            session,
            tenant_id=principal.tenant_id,
            name=f"integration:{kind}:{pysecrets.token_hex(4)}",
            kind=kind,
            value=value,
            created_by=principal.membership_id,
            secret_id=existing.secret_id if existing else None,
        )
        data["secret_id"] = stored.id
    return data


INTEGRATIONS = resources.register(
    resources.ResourceSpec(
        key="integrations",
        object_type="integration",
        model=Integration,
        fields=IntegrationIn,
        read="integrations.manage",
        manage="integrations.manage",
        tag="integrations",
        filters=("kind", "status"),
        immutable=("kind",),
        writeonly=("secret",),
        readonly={
            "secret_id": UUID,
            "last_sync_at": datetime,
            "last_success_at": datetime,
            "last_error": str,
            "error_count": int,
        },
        before_save=_store_secret,
    )
)

CHANNELS = resources.register(
    resources.ResourceSpec(
        key="channels",
        reference=True,
        object_type="channel",
        model=Channel,
        fields=ChannelIn,
        read="inbox.read",
        manage="inbox.manage",
        tag="inbox",
        filters=("kind", "status", "integration_id"),
    )
)


async def get_integration(
    session: AsyncSession, tenant_id: UUID, integration_id: UUID
) -> Integration:
    item = await session.scalar(
        select(Integration).where(
            Integration.tenant_id == tenant_id,
            Integration.id == integration_id,
            Integration.deleted_at.is_(None),
        )
    )
    if item is None:
        raise NotFound()
    return item


async def find_active(session: AsyncSession, tenant_id: UUID, kind: str) -> Integration | None:
    item: Integration | None = (
        await session.scalars(
            select(Integration)
            .where(
                Integration.tenant_id == tenant_id,
                Integration.kind == kind,
                Integration.status != "disabled",
                Integration.deleted_at.is_(None),
            )
            .order_by(Integration.id)
        )
    ).first()
    return item


async def secret_of(session: AsyncSession, integration: Integration) -> str | None:
    if integration.secret_id is None:
        return None
    return await secrets.reveal(session, integration.tenant_id, integration.secret_id)


async def get_channel(session: AsyncSession, tenant_id: UUID, channel_id: UUID) -> Channel:
    channel = await session.scalar(
        select(Channel).where(
            Channel.tenant_id == tenant_id, Channel.id == channel_id, Channel.deleted_at.is_(None)
        )
    )
    if channel is None:
        raise NotFound()
    return channel


async def record_success(session: AsyncSession, integration: Integration) -> None:
    now = datetime.now(UTC)
    integration.last_sync_at = now
    integration.last_success_at = now
    integration.last_error = None
    integration.error_count = 0
    if integration.status == "error":
        integration.status = "active"
    await session.flush()


async def record_failure(session: AsyncSession, integration: Integration, error: str) -> None:
    """Xato matni qisqartiriladi; sirlar unga tushmasligi uchun ulagichlar faqat tur yozadi."""
    integration.last_sync_at = datetime.now(UTC)
    integration.last_error = error[:300]
    integration.error_count += 1
    if integration.error_count >= 3 and integration.status == "active":
        integration.status = "error"
        await outbox.emit(
            session,
            tenant_id=integration.tenant_id,
            event_type="integration.failed",
            payload={"id": str(integration.id), "kind": integration.kind},
        )
        owners = await notifications.members_with_role(session, integration.tenant_id, "owner")
        await notifications.notify(
            session,
            tenant_id=integration.tenant_id,
            membership_ids=owners,
            kind="integration.failed",
            title_key="notify.integration_failed",
            params={"name": integration.name, "kind": integration.kind},
            link=f"/settings/integrations/{integration.id}",
        )
    await session.flush()


async def check_staleness(session: AsyncSession, tenant_id: UUID, hours: int = 24) -> int:
    """24 soatdan beri ma'lumot kelmagan ulanishlar haqida egaga xabar (CLAUDE.md 10)."""
    threshold = datetime.now(UTC) - timedelta(hours=hours)
    stale = (
        await session.scalars(
            select(Integration).where(
                Integration.tenant_id == tenant_id,
                Integration.status == "active",
                Integration.deleted_at.is_(None),
                Integration.last_success_at.is_not(None),
                Integration.last_success_at < threshold,
            )
        )
    ).all()
    if not stale:
        return 0
    owners = await notifications.members_with_role(session, tenant_id, "owner")
    for item in stale:
        await notifications.notify(
            session,
            tenant_id=tenant_id,
            membership_ids=owners,
            kind="integration.stale",
            title_key="notify.integration_stale",
            params={"name": item.name, "hours": hours},
            link=f"/settings/integrations/{item.id}",
        )
    return len(stale)
