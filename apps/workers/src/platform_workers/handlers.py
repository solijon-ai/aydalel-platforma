"""Tashqi tizimga chiqadigan hodisa obunachilari: yadro (`platform_core`) va ulagichlar
(`platform_connectors`) shu yerda tutashadi. Yadro tashqi tizimni bilmaydi.

Worker ishga tushganda (va testlarda) shu modul import qilinadi — obunachilar ro'yxatga
tushadi.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

import platform_core.domain  # noqa: F401 - domen obunachilari
from platform_connectors import meta, telegram, whatsapp
from platform_connectors.http import ConnectorError
from platform_core.config import get_settings
from platform_core.models import OutboxEvent
from platform_core.models.crm import Notification
from platform_core.models.inbox import Channel, Conversation, Integration, Message
from platform_core.services import integrations, outbox, staff_bot

logger = logging.getLogger(__name__)


async def _send(channel: Channel, token: str, conversation: Conversation, text: str) -> str:
    if channel.kind == "telegram":
        return str(
            await telegram.TelegramBot(token).send_message(
                conversation.external_thread_id, text, html=False
            )
        )
    if channel.kind in {"instagram", "facebook"}:
        creds = meta.credentials(token)
        return await meta.send_message(
            creds.get("access_token", ""), conversation.external_thread_id, text
        )
    if channel.kind == "whatsapp":
        creds = meta.credentials(token)
        return await whatsapp.send_text(
            creds.get("access_token", ""),
            channel.external_id or "",
            conversation.external_thread_id,
            text,
        )
    return ""  # sayt chati: mijoz o'zi oladi (polling)


@outbox.on("message.outgoing")
async def deliver_message(session: AsyncSession, event: OutboxEvent) -> None:
    message = await session.get(Message, UUID(event.payload["id"]))
    if message is None or message.status != "queued":
        return
    conversation = await session.get(Conversation, message.conversation_id)
    channel = await session.get(Channel, conversation.channel_id) if conversation else None
    if conversation is None or channel is None:
        return
    text = (
        message.translations.get(message.translate_to)
        if message.translate_to and message.translations.get(message.translate_to)
        else message.body
    )
    integration: Integration | None = None
    token = ""
    if channel.integration_id is not None:
        integration = await session.get(Integration, channel.integration_id)
        if integration is not None:
            token = await integrations.secret_of(session, integration) or ""
    if channel.kind in {"telegram", "instagram", "facebook", "whatsapp"} and not token:
        message.status, message.error = "failed", "not_configured"
        await session.flush()
        return
    try:
        external_id = await _send(channel, token, conversation, str(text))
    except ConnectorError as exc:
        message.status, message.error = "failed", exc.code
        if integration is not None:
            await integrations.record_failure(session, integration, str(exc))
        await session.flush()
        return
    message.status = "sent"
    message.external_id = external_id or None
    message.sent_at = datetime.now(UTC)
    if integration is not None:
        await integrations.record_success(session, integration)
    await session.flush()


@outbox.on("notification.created")
async def deliver_notifications(session: AsyncSession, event: OutboxEvent) -> None:
    """Xodimga Telegram xabari (staff_bot). Bot sozlanmagan bo'lsa — faqat ilovada qoladi."""
    settings = get_settings()
    token = settings.staff_bot_token.get_secret_value()
    if not token:
        return
    ids = [UUID(i) for i in event.payload.get("ids", [])]
    rows = (
        await session.scalars(
            select(Notification).where(
                Notification.tenant_id == event.tenant_id,
                Notification.id.in_(ids),
                Notification.delivered_at.is_(None),
            )
        )
    ).all()
    bot = telegram.TelegramBot(token)
    for notification in rows:
        reply = await staff_bot.notification_reply(
            session, notification, tma_url=settings.tma_url or None
        )
        if reply is None:
            continue
        try:
            await bot.deliver(reply)
        except ConnectorError:
            logger.warning(
                "xabarnoma yetkazilmadi", extra={"notification_id": str(notification.id)}
            )
            continue
        notification.delivered_at = datetime.now(UTC)
        notification.channel = "telegram"
    await session.flush()
