"""Tashqi tizimlardan keladigan webhooklar (kirishsiz, imzo bilan tekshiriladi — CLAUDE.md 4.5).

Har bir so'rov: imzo/maxfiy token → idempotentlik (`webhook_events`) → umumiy formatga
aylantirish (ulagich) → yadro servisi. Tenant URL'dan olinadi va RLS konteksti shu bilan
o'rnatiladi; maxfiy token tenant siriga bog'langani uchun boshqa tenant nomidan so'rov
yuborib bo'lmaydi.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response
from redis.exceptions import RedisError
from sqlalchemy import select

from platform_api.deps import PUBLIC
from platform_connectors import meta, telegram, whatsapp
from platform_connectors.http import ConnectorError
from platform_core.config import get_settings
from platform_core.db.session import db_context
from platform_core.errors import AuthError, NotFound
from platform_core.models.inbox import Channel
from platform_core.security.ratelimit import RateLimiter
from platform_core.services import (
    client_cabinet,
    inbox,
    integrations,
    platform_settings,
    staff_bot,
    webhooks,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/webhooks", tags=["webhooks"])

_MAX_BODY = 1024 * 1024


async def _json(request: Request) -> tuple[bytes, dict[str, Any]]:
    body = await request.body()
    if len(body) > _MAX_BODY:
        raise AuthError("webhook.too_large")
    try:
        data = json.loads(body or b"{}")
    except ValueError as exc:
        raise AuthError("webhook.bad_payload") from exc
    if not isinstance(data, dict):
        raise AuthError("webhook.bad_payload")
    return body, data


@router.post("/telegram/{tenant_id}/{channel_id}", openapi_extra=PUBLIC, status_code=200)
async def telegram_client_bot(
    tenant_id: UUID, channel_id: UUID, request: Request
) -> dict[str, bool]:
    """Mijozlar boti (har tenantda o'z tokeni bilan)."""
    _, update = await _json(request)
    welcome: list[staff_bot.BotReply] = []
    async with db_context(tenant_id=tenant_id) as session:
        try:
            channel = await integrations.get_channel(session, tenant_id, channel_id)
        except NotFound as exc:
            raise AuthError("webhook.bad_signature") from exc
        if channel.kind != "telegram" or channel.integration_id is None:
            raise AuthError("webhook.bad_signature")
        integration = await integrations.get_integration(session, tenant_id, channel.integration_id)
        token = await integrations.secret_of(session, integration) or ""
        header = request.headers.get("x-telegram-bot-api-secret-token")
        if not token or not telegram.verify_webhook(token, str(channel.id), header):
            raise AuthError("webhook.bad_signature")
        if channel.status != "active":
            return {"ok": True}
        event_id = await webhooks.accept(
            session,
            tenant_id=tenant_id,
            provider=f"telegram:{channel.id}",
            external_id=str(update.get("update_id", "")),
            payload=update,
        )
        if event_id is None:
            return {"ok": True}
        if client_cabinet.is_cabinet_update(update):
            # Mijoz kabineti (/orders, /docs, /debt, /repeat, /manager va tugmalar) — 7.18.
            replies = await client_cabinet.handle_update(session, tenant_id, channel, update)
            await _deliver_client(token, replies)
            await integrations.record_success(session, integration)
            await webhooks.finish(session, event_id)
            return {"ok": True}
        inbound = telegram.parse_update(update)
        if inbound is None:
            await webhooks.finish(session, event_id, status="ignored")
            return {"ok": True}
        await inbox.ingest(session, tenant_id=tenant_id, channel=channel, inbound=inbound)
        # `/start` (saytdagi tugma yoki birinchi kirish) — darhol salom va «Mening hovlim» tugmasi.
        welcome = await client_cabinet.start_reply(session, tenant_id, channel, update)
        await integrations.record_success(session, integration)
        await webhooks.finish(session, event_id)
    if welcome:
        await _deliver_client(token, welcome)
    return {"ok": True}


async def _deliver_client(token: str, replies: list[staff_bot.BotReply]) -> None:
    bot = telegram.TelegramBot(token)
    for reply in replies:
        try:
            await bot.deliver(reply)
        except ConnectorError:
            logger.warning("mijozlar boti javobi yuborilmadi")


@router.post("/staff-bot", openapi_extra=PUBLIC, status_code=200)
async def staff_bot_webhook(request: Request) -> dict[str, bool]:
    """Xodimlar boti (bitta umumiy): /start, /tasks, tasdiq tugmalari."""
    settings = get_settings()
    token = await platform_settings.get("staff_bot_token")
    header = request.headers.get("x-telegram-bot-api-secret-token")
    if not token or not telegram.verify_webhook(token, "staff", header):
        raise AuthError("webhook.bad_signature")
    _, update = await _json(request)
    if not await _first_delivery(request, update):
        # Telegram javob kechiksa o'sha yangilanishni qayta yuboradi: tasdiq tugmasi yoki
        # buyruq ikki marta bajarilmasin
        return {"ok": True}
    replies = await staff_bot.handle_update(update, tma_url=settings.tma_url or None)
    bot = telegram.TelegramBot(token)
    for reply in replies:
        try:
            await bot.deliver(reply)
        except ConnectorError:
            logger.warning("staff_bot javobi yuborilmadi")
    return {"ok": True}


async def _first_delivery(request: Request, update: dict[str, Any]) -> bool:
    """`update_id` birinchi marta kelyaptimi (1 soat eslab qolinadi; Redis ishlamasa — ha)."""
    update_id = update.get("update_id")
    if not isinstance(update_id, int):
        return True
    limiter: RateLimiter = request.app.state.rate_limiter
    try:
        return await limiter.allow(f"staffbot:update:{update_id}", limit=1, window_seconds=3600)
    except RedisError:
        logger.exception("staff_bot takror tekshiruvi ishlamadi")
        return True


def meta_verify_token(app_secret: str, integration_id: UUID) -> str:
    return hmac.new(
        app_secret.encode(), f"verify:{integration_id}".encode(), hashlib.sha256
    ).hexdigest()[:40]


@router.get("/meta/{tenant_id}/{integration_id}", openapi_extra=PUBLIC)
async def meta_subscribe(
    tenant_id: UUID,
    integration_id: UUID,
    mode: str = Query(alias="hub.mode", default=""),
    token: str = Query(alias="hub.verify_token", default=""),
    challenge: str = Query(alias="hub.challenge", default="", max_length=200),
) -> Response:
    """Meta obunani tasdiqlash: `hub.verify_token` integratsiya sozlamasida ko'rsatilgani."""
    async with db_context(tenant_id=tenant_id) as session:
        try:
            integration = await integrations.get_integration(session, tenant_id, integration_id)
        except NotFound as exc:
            raise AuthError("webhook.bad_signature") from exc
        creds = meta.credentials(await integrations.secret_of(session, integration))
    expected = meta_verify_token(creds.get("app_secret", ""), integration_id)
    if (
        mode != "subscribe"
        or not creds.get("app_secret")
        or not hmac.compare_digest(expected, token)
    ):
        raise AuthError("webhook.bad_signature")
    return Response(content=challenge, media_type="text/plain")


@router.post("/meta/{tenant_id}/{integration_id}", openapi_extra=PUBLIC, status_code=200)
async def meta_events(tenant_id: UUID, integration_id: UUID, request: Request) -> dict[str, bool]:
    """Instagram Direct, Messenger, WhatsApp va izohlar (avtojavob uchun)."""
    body, payload = await _json(request)
    async with db_context(tenant_id=tenant_id) as session:
        try:
            integration = await integrations.get_integration(session, tenant_id, integration_id)
        except NotFound as exc:
            raise AuthError("webhook.bad_signature") from exc
        creds = meta.credentials(await integrations.secret_of(session, integration))
        signature = request.headers.get("x-hub-signature-256")
        if not creds.get("app_secret") or not meta.verify_signature(
            creds["app_secret"], body, signature
        ):
            raise AuthError("webhook.bad_signature")
        digest = hashlib.sha256(body).hexdigest()
        event_id = await webhooks.accept(
            session,
            tenant_id=tenant_id,
            provider=f"meta:{integration.id}",
            external_id=digest,
            payload=payload,
        )
        if event_id is None:
            return {"ok": True}
        parsed = meta.parse_messaging(payload) + whatsapp.parse_webhook(payload)
        channels = (
            await session.scalars(
                select(Channel).where(
                    Channel.tenant_id == tenant_id,
                    Channel.integration_id == integration.id,
                    Channel.status == "active",
                    Channel.deleted_at.is_(None),
                )
            )
        ).all()
        by_external = {c.external_id: c for c in channels}
        handled = 0
        for account_id, inbound in parsed:
            channel = by_external.get(account_id)
            if channel is None:
                continue
            await inbox.ingest(session, tenant_id=tenant_id, channel=channel, inbound=inbound)
            handled += 1
        for comment in meta.parse_comments(payload):
            channel = by_external.get(comment.account_id)
            if channel is not None:
                await inbox.handle_comment(session, tenant_id, channel, comment)
                handled += 1
        await integrations.record_success(session, integration)
        await webhooks.finish(session, event_id, status="processed" if handled else "ignored")
    return {"ok": True}
