"""Mebel oldindan buyurtmasi → Nasiya (Uzum Nasiya, Alif Nasiya) arizasi: yadro va ulagich tutashuvi.

Hodisalarni menejer chiqaradi (`POST /furniture-preorders/{id}/nasiya-submit|nasiya-check`).
Kalit yo'q yoki ulagich hali to'ldirilmagan (`not_implemented`) — buyurtma `manual` holatiga
o'tadi: menejer arizani provayder kabinetida qo'lda rasmiylashtiradi. Tarmoq xatosi — `error`.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from platform_connectors import nasiya
from platform_connectors.http import ConnectorError
from platform_core.models import OutboxEvent
from platform_core.models.crm import Contact
from platform_core.models.furniture import FurniturePreorder
from platform_core.services import audit, furniture, outbox

logger = logging.getLogger(__name__)

_STATUS = {"submitted": "submitted", "pending": "submitted", "approved": "approved"}


async def _client(session: AsyncSession, preorder: FurniturePreorder) -> nasiya.NasiyaClient | None:
    raw = await furniture.nasiya_credentials(session, preorder.tenant_id, preorder.payment_method)
    if raw is None:
        return None
    return nasiya.client_for(preorder.payment_method, nasiya.parse_credentials(raw))


async def _fail(session: AsyncSession, preorder: FurniturePreorder, exc: ConnectorError) -> None:
    preorder.nasiya_status = "manual" if exc.code == "not_implemented" else "error"
    preorder.nasiya_checked_at = datetime.now(UTC)
    logger.warning("nasiya ulagichi", extra={"provider": preorder.payment_method, "code": exc.code})
    await session.flush()


async def _record(session: AsyncSession, preorder: FurniturePreorder, action: str) -> None:
    await audit.record(
        session,
        tenant_id=preorder.tenant_id,
        action=f"furniture_preorder.{action}",
        object_type="furniture_preorder",
        object_id=preorder.id,
        new={"nasiya_status": preorder.nasiya_status},
    )


@outbox.on("furniture.nasiya_submit")
async def submit_application(session: AsyncSession, event: OutboxEvent) -> None:
    preorder = await session.get(FurniturePreorder, UUID(event.payload["id"]))
    if preorder is None or preorder.nasiya_status != "queued":
        return
    contact = await session.get(Contact, preorder.contact_id) if preorder.contact_id else None
    try:
        client = await _client(session, preorder)
        if client is None or preorder.total is None or contact is None or not contact.phone:
            preorder.nasiya_status = "manual"
            await session.flush()
            await _record(session, preorder, "nasiya_manual")
            return
        result = await client.create_application(
            nasiya.ApplicationRequest(
                reference=str(preorder.id),
                amount=preorder.total,
                currency=preorder.currency,
                phone=contact.phone,
                full_name=contact.full_name,
                items=[nasiya.ApplicationItem(preorder.template_code, 1, preorder.total)],
            )
        )
    except ConnectorError as exc:
        await _fail(session, preorder, exc)
        await _record(session, preorder, "nasiya_failed")
        return
    preorder.nasiya_application_id = result.application_id[:200]
    preorder.nasiya_status = _STATUS.get(result.status, "rejected")
    preorder.nasiya_checked_at = datetime.now(UTC)
    await session.flush()
    await _record(session, preorder, "nasiya_submitted")


@outbox.on("furniture.nasiya_check")
async def check_application(session: AsyncSession, event: OutboxEvent) -> None:
    preorder = await session.get(FurniturePreorder, UUID(event.payload["id"]))
    if preorder is None or not preorder.nasiya_application_id:
        return
    try:
        client = await _client(session, preorder)
        if client is None:
            return
        result = await client.get_status(preorder.nasiya_application_id)
    except ConnectorError as exc:
        await _fail(session, preorder, exc)
        return
    previous = preorder.nasiya_status
    preorder.nasiya_status = _STATUS.get(result.status, "rejected")
    preorder.nasiya_checked_at = datetime.now(UTC)
    await session.flush()
    if previous != preorder.nasiya_status:
        await _record(session, preorder, "nasiya_status_changed")
