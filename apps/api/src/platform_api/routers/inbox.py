"""Yagona xabarlar oynasi: suhbat xabarlari, javob yozish, kanalni ulash."""

from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel

from platform_api.crud import page_model
from platform_api.deps import (
    SessionDep,
    enforce_ai_limits,
    page_limit,
    require_permission,
    track_rows,
)
from platform_connectors import telegram
from platform_connectors.http import ConnectorError
from platform_core import resources
from platform_core.config import get_settings
from platform_core.errors import Conflict, ValidationFailed
from platform_core.rbac import Principal
from platform_core.schemas.inbox import MessageOut, SendMessageIn
from platform_core.services import audit, inbox, integrations

router = APIRouter(tags=["inbox"])

Reader = Annotated[Principal, Depends(require_permission("inbox.read"))]
Replier = Annotated[Principal, Depends(require_permission("inbox.reply"))]
ChannelManager = Annotated[Principal, Depends(require_permission("inbox.manage"))]
IntegrationManager = Annotated[Principal, Depends(require_permission("integrations.manage"))]
MessagePage: Any = page_model(MessageOut)


@router.get("/conversations/{conversation_id}/messages", response_model=MessagePage)
async def conversation_messages(
    conversation_id: UUID,
    request: Request,
    session: SessionDep,
    principal: Reader,
    cursor: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> Any:
    items, next_cursor = await inbox.list_messages(
        session, principal, conversation_id, cursor=cursor, limit=page_limit(limit)
    )
    await track_rows(request, principal, len(items))
    return MessagePage(
        items=[MessageOut.model_validate(inbox.message_out(m)) for m in items],
        next_cursor=next_cursor,
    )


@router.post(
    "/conversations/{conversation_id}/messages", response_model=MessageOut, status_code=201
)
async def send_message(
    conversation_id: UUID,
    body: SendMessageIn,
    request: Request,
    session: SessionDep,
    principal: Replier,
) -> Any:
    """Javob yozish. Mijoz tili boshqa bo'lsa, uning tiliga tarjima qilib yuboriladi."""
    message = await inbox.send(
        session,
        principal,
        conversation_id,
        text=body.text,
        translate=body.translate,
        attachments=body.attachments,
    )
    if message.translate_to:
        # Tarjima LLM chaqiradi: limit/byudjetdan oshsa 429, xabar saqlanmaydi.
        await enforce_ai_limits(request, principal)
    return MessageOut.model_validate(inbox.message_out(message))


@router.post("/conversations/{conversation_id}/read", status_code=204)
async def read_conversation(
    conversation_id: UUID, session: SessionDep, principal: Replier
) -> Response:
    await inbox.mark_read(session, principal, conversation_id)
    return Response(status_code=204)


class ConnectOut(BaseModel):
    webhook_url: str
    bot: dict[str, Any] = {}


@router.post("/channels/{channel_id}/connect", response_model=ConnectOut)
async def connect_channel(channel_id: UUID, session: SessionDep, principal: ChannelManager) -> Any:
    """Telegram mijozlar botini ulash: webhook manzili va maxfiy tokeni o'rnatiladi."""
    settings = get_settings()
    channel = await resources.load(
        session, principal, integrations.CHANNELS, channel_id, permission="inbox.manage"
    )
    if channel.kind != "telegram" or channel.integration_id is None:
        raise ValidationFailed("inbox.connect_unsupported")
    if not settings.public_api_url:
        raise Conflict("inbox.public_url_missing")
    integration = await integrations.get_integration(
        session, principal.tenant_id, channel.integration_id
    )
    token = await integrations.secret_of(session, integration)
    if not token:
        raise ValidationFailed("inbox.token_missing")
    base = settings.public_api_url.rstrip("/")
    url = f"{base}/api/v1/webhooks/telegram/{principal.tenant_id}/{channel.id}"
    bot = telegram.TelegramBot(token)
    try:
        me = await bot.get_me()
        await bot.set_webhook(url, telegram.webhook_secret(token, str(channel.id)))
    except ConnectorError as exc:
        await integrations.record_failure(session, integration, str(exc))
        raise Conflict("inbox.connect_failed") from exc
    channel.external_id = str(me.get("id", channel.external_id or ""))
    await integrations.record_success(session, integration)
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="channel.connected",
        object_type="channel",
        object_id=channel.id,
        new={"kind": channel.kind},
    )
    return ConnectOut(webhook_url=url, bot={"username": me.get("username"), "id": me.get("id")})


class WebhookInfoOut(BaseModel):
    webhook_url: str
    verify_token: str | None = None


@router.get("/integrations/{integration_id}/webhook", response_model=WebhookInfoOut)
async def integration_webhook_info(
    integration_id: UUID, session: SessionDep, principal: IntegrationManager
) -> Any:
    """Meta / WhatsApp sozlamasiga kiritiladigan webhook manzili va tasdiqlash tokeni."""
    from platform_api.routers.webhooks import meta_verify_token
    from platform_connectors import meta

    integration = await integrations.get_integration(session, principal.tenant_id, integration_id)
    base = get_settings().public_api_url.rstrip("/")
    url = f"{base}/api/v1/webhooks/meta/{principal.tenant_id}/{integration.id}"
    creds = meta.credentials(await integrations.secret_of(session, integration))
    token = (
        meta_verify_token(creds["app_secret"], integration.id) if creds.get("app_secret") else None
    )
    return WebhookInfoOut(webhook_url=url, verify_token=token)
