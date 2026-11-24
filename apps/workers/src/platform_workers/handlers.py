"""Tashqi tizimga chiqadigan hodisa obunachilari: yadro (`platform_core`) va ulagichlar
(`platform_connectors`) shu yerda tutashadi. Yadro tashqi tizimni bilmaydi.

Worker ishga tushganda (va testlarda) shu modul import qilinadi — obunachilar ro'yxatga
tushadi.
"""

from __future__ import annotations

import logging
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

import platform_core.domain  # noqa: F401 - domen obunachilari
from platform_connectors import cbu, google_ads, meta, telegram, whatsapp
from platform_connectors.http import ConnectorError
from platform_core.config import get_settings
from platform_core.models import OutboxEvent
from platform_core.models.ads import AdAccount, ConversionEvent
from platform_core.models.crm import Contact, Deal, Notification
from platform_core.models.inbox import Channel, Conversation, Integration, Message
from platform_core.services import ads, attribution, fx, integrations, outbox, staff_bot

logger = logging.getLogger(__name__)


async def _send(
    channel: Channel,
    token: str,
    conversation: Conversation,
    text: str,
    comment_id: str | None = None,
) -> str:
    if channel.kind == "telegram":
        return str(
            await telegram.TelegramBot(token).send_message(
                conversation.external_thread_id, text, html=False
            )
        )
    if channel.kind in {"instagram", "facebook"}:
        creds = meta.credentials(token)
        if comment_id:
            return await meta.private_reply(creds.get("access_token", ""), comment_id, text)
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
        comment_id = next(
            (
                a.get("comment_id")
                for a in message.attachments or []
                if a.get("type") == "comment_reply"
            ),
            None,
        )
        external_id = await _send(channel, token, conversation, str(text), comment_id)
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


# --- Reklama: kunlik xarajat va Conversions API (CLAUDE.md 7.8, 9) ---


async def sync_ads(session: AsyncSession, tenant_id: UUID) -> int:
    """Oxirgi 3 kun xarajatini qayta tortadi (kechikkan tuzatishlar ham tushadi)."""
    since = date.today() - timedelta(days=3)
    until = date.today()
    accounts = (
        await session.scalars(
            select(AdAccount).where(
                AdAccount.tenant_id == tenant_id,
                AdAccount.active.is_(True),
                AdAccount.integration_id.is_not(None),
                AdAccount.deleted_at.is_(None),
            )
        )
    ).all()
    total = 0
    for account in accounts:
        integration = await session.get(Integration, account.integration_id)
        if integration is None or integration.status == "disabled":
            continue
        raw = await integrations.secret_of(session, integration)
        try:
            if account.platform == "meta":
                fetched = await meta.fetch_ad_insights(
                    meta.credentials(raw).get("access_token", ""),
                    account.external_id,
                    since,
                    until,
                    account.currency,
                )
            elif account.platform == "google":
                fetched = await google_ads.fetch_campaign_spend(
                    google_ads.credentials(raw), account.external_id, since, until, account.currency
                )
            else:
                continue
        except ConnectorError as exc:
            await integrations.record_failure(session, integration, str(exc))
            continue
        total += await ads.upsert_spend(
            session,
            account,
            [
                ads.SpendRow(
                    campaign_external_id=r.campaign_id,
                    campaign_name=r.campaign_name,
                    day=r.day,
                    impressions=r.impressions,
                    clicks=r.clicks,
                    spend=r.spend,
                    currency=r.currency,
                    leads=r.leads,
                )
                for r in fetched
            ],
        )
        await integrations.record_success(session, integration)
    return total


@outbox.on("deal.created")
@outbox.on("deal.won")
async def send_meta_conversion(session: AsyncSession, event: OutboxEvent) -> None:
    """Meta Conversions API: so'rov (Lead) va sotuv (Purchase). Shaxsiy ma'lumot faqat
    ruxsat berilganda va xesh ko'rinishida (CLAUDE.md 16 — huquqshunos tasdig'i)."""
    integration = await integrations.find_active(session, event.tenant_id, "meta_ads")
    if integration is None or not integration.settings.get("pixel_id"):
        return
    deal = await session.get(Deal, UUID(event.payload["id"]))
    if deal is None:
        return
    event_name = "Purchase" if event.event_type == "deal.won" else "Lead"
    inserted = await session.execute(
        pg_insert(ConversionEvent)
        .values(tenant_id=event.tenant_id, deal_id=deal.id, platform="meta", event_name=event_name)
        .on_conflict_do_nothing(index_elements=["tenant_id", "deal_id", "platform", "event_name"])
        .returning(ConversionEvent.id)
    )
    conversion_id = inserted.scalar_one_or_none()
    if conversion_id is None:
        return
    conversion = await session.get(ConversionEvent, conversion_id)
    assert conversion is not None  # noqa: S101
    contact = await session.get(Contact, deal.contact_id) if deal.contact_id else None
    send_pii = bool(integration.settings.get("send_pii")) and bool(
        contact and contact.consent_marketing
    )
    touch = None
    if contact is not None:
        _, touch = await attribution.choose_source(session, event.tenant_id, contact.id)
    fbclid = attribution.click_id_for(touch, "fbclid")
    try:
        await meta.send_conversion(
            meta.credentials(await integrations.secret_of(session, integration)).get(
                "access_token", ""
            ),
            str(integration.settings["pixel_id"]),
            event_name=event_name,
            event_id=f"{deal.id}:{event_name}",
            event_time=deal.won_at or deal.created_at,
            phone=contact.phone if send_pii and contact else None,
            email=contact.email if send_pii and contact else None,
            value=deal.amount if event_name == "Purchase" else None,
            currency=deal.currency,
            click_id=f"fb.1.{int(deal.created_at.timestamp() * 1000)}.{fbclid}" if fbclid else None,
            test_code=integration.settings.get("test_event_code"),
        )
    except ConnectorError as exc:
        conversion.status, conversion.error = "failed", exc.code
        await integrations.record_failure(session, integration, str(exc))
        return
    conversion.status, conversion.sent_at = "sent", datetime.now(UTC)
    await integrations.record_success(session, integration)


# --- Valyuta kursi (CBU, har kuni) ---

FX_CURRENCIES = {"USD", "EUR", "RUB", "CNY", "TRY", "KZT", "GBP"}


async def sync_fx(session: AsyncSession, tenant_id: UUID) -> int:
    try:
        rates = await cbu.fetch_rates(FX_CURRENCIES)
    except ConnectorError:
        logger.warning("CBU kursi olinmadi", extra={"tenant_id": str(tenant_id)})
        return 0
    return await fx.store_rates(session, tenant_id, rates, "cbu")


# --- Instagram kontent statistikasi (har kuni, 7.7) ---


async def sync_content(session: AsyncSession, tenant_id: UUID) -> int:
    from platform_core.services import marketing as marketing_service

    integration = await integrations.find_active(session, tenant_id, "instagram")
    if integration is None or not integration.settings.get("ig_user_id"):
        return 0
    token = meta.credentials(await integrations.secret_of(session, integration)).get(
        "access_token", ""
    )
    try:
        media = await meta.fetch_media_insights(token, str(integration.settings["ig_user_id"]))
    except ConnectorError as exc:
        await integrations.record_failure(session, integration, str(exc))
        return 0
    count = await marketing_service.upsert_media(
        session, tenant_id, str(integration.settings["ig_user_id"]), media
    )
    await integrations.record_success(session, integration)
    return count


# --- Tender portallari (har 1–2 soatda, yumshoq tezlikda) va outbound xatlar ---


async def collect_tenders(session: AsyncSession, tenant_id: UUID) -> int:
    from platform_connectors import tenders as tender_connector
    from platform_core.models.radar import TenderSource
    from platform_core.services import radar

    sources = (
        await session.scalars(
            select(TenderSource).where(
                TenderSource.tenant_id == tenant_id,
                TenderSource.active.is_(True),
                TenderSource.deleted_at.is_(None),
            )
        )
    ).all()
    total = 0
    for source in sources:
        if not radar.due(source):
            continue
        try:
            items, awards = await tender_connector.collect(source.base_url, source.settings or {})
        except ConnectorError as exc:
            await radar.source_failed(session, source, str(exc))
            continue
        total += await radar.ingest(session, tenant_id, source.code, items)
        if awards:
            await radar.ingest_awards(session, tenant_id, source.code, awards)
        await radar.source_succeeded(session, source)
    return total


async def send_sequences(session: AsyncSession, tenant_id: UUID) -> int:
    from platform_connectors import email as email_connector
    from platform_core.services import export

    integration = await integrations.find_active(session, tenant_id, "smtp")
    if integration is None:
        return 0
    password = await integrations.secret_of(session, integration) or ""
    base = get_settings().public_api_url.rstrip("/")
    sent = 0
    for message in await export.due_messages(session, tenant_id):
        try:
            await email_connector.send(
                integration.settings,
                password,
                to=message["to"],
                subject=message["subject"],
                body=message["body"]
                + export.unsubscribe_footer(base, message["token"], message["lang"]),
                unsubscribe_url=f"{base}/api/v1/public/unsubscribe/{message['token']}",
            )
        except ConnectorError as exc:
            await integrations.record_failure(session, integration, str(exc))
            break
        await export.advance(session, message["enrollment_id"])
        sent += 1
    if sent:
        await integrations.record_success(session, integration)
    return sent
