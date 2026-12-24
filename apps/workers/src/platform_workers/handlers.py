"""Tashqi tizimga chiqadigan hodisa obunachilari: yadro (`platform_core`) va ulagichlar
(`platform_connectors`) shu yerda tutashadi. Yadro tashqi tizimni bilmaydi.

Worker ishga tushganda (va testlarda) shu modul import qilinadi — obunachilar ro'yxatga
tushadi.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

import platform_core.domain  # noqa: F401 - domen obunachilari
import platform_workers.furniture  # noqa: F401 - Nasiya arizalari (mebel)
from platform_connectors import cbu, google_ads, meta, telegram, whatsapp
from platform_connectors.http import ConnectorError
from platform_core.config import get_settings
from platform_core.models import OutboxEvent
from platform_core.models.ads import AdAccount, ConversionEvent
from platform_core.models.crm import Contact, Deal, Notification
from platform_core.models.inbox import Channel, Conversation, Integration, Message
from platform_core.services import ads, attribution, fx, inbox, integrations, outbox, staff_bot
from platform_core.timeutil import tenant_today, tenant_today_for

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
    await translate_outgoing(session, message)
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
    from platform_core.services import platform_settings

    settings = get_settings()
    token = await platform_settings.get("staff_bot_token", session=session)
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
    until = await tenant_today_for(session, tenant_id)
    since = until - timedelta(days=3)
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


# --- Meta Custom Audiences: sotuv → marketing aylanmasi (7.16) ---


class _MetaAudienceGateway:
    """`ad_audiences.AudienceGateway` — Meta ulagichi orqali."""

    def __init__(self, token: str, ad_account_id: str) -> None:
        self._token = token
        self._account = ad_account_id

    async def create(self, name: str, description: str) -> str:
        return await meta.create_custom_audience(
            self._token, self._account, name=name, description=description
        )

    async def upload(
        self, audience_id: str, rows: list[list[str]], *, session_id: int, replace: bool
    ) -> int:
        return await meta.upload_audience(
            self._token, audience_id, rows, session_id=session_id, replace=replace
        )

    async def delete(self, audience_id: str) -> None:
        await meta.delete_audience(self._token, audience_id)

    async def lookalike(
        self, origin_audience_id: str, *, name: str, country: str, ratio: Any
    ) -> str:
        return await meta.create_lookalike(
            self._token,
            self._account,
            origin_audience_id=origin_audience_id,
            name=name,
            country=country,
            ratio=ratio,
        )


async def _sync_audience(session: AsyncSession, audience: Any, *, force: bool) -> int:
    from platform_core.services import ad_audiences

    account = await session.get(AdAccount, audience.ad_account_id)
    if (
        account is None
        or account.deleted_at is not None
        or not account.active
        or account.platform != "meta"
        or account.integration_id is None
    ):
        await ad_audiences.mark_failed(session, audience, "no_ad_account")
        return 0
    integration = await session.get(Integration, account.integration_id)
    if integration is None or integration.status == "disabled":
        await ad_audiences.mark_failed(session, audience, "integration_disabled")
        return 0
    if not integration.settings.get("send_pii"):
        # Mijozlar ro'yxatini Meta'ga yuborish — egasi huquqshunos bilan kelishib yoqadi.
        await ad_audiences.mark_failed(session, audience, "pii_disabled")
        return 0
    token = meta.credentials(await integrations.secret_of(session, integration)).get(
        "access_token", ""
    )
    try:
        count = await ad_audiences.sync(
            session,
            audience,
            _MetaAudienceGateway(token, account.external_id),
            meta.audience_row,
            meta.session_id_for,
            force=force,
        )
    except ConnectorError as exc:
        await ad_audiences.mark_failed(session, audience, exc.code)
        await integrations.record_failure(session, integration, str(exc))
        return 0
    await integrations.record_success(session, integration)
    return count


async def sync_audiences(session: AsyncSession, tenant_id: UUID) -> int:
    """Har kuni: `auto_sync` yoqilgan auditoriyalar (tarkib o'zgarmasa — so'rov yuborilmaydi)."""
    from platform_core.services import ad_audiences

    total = 0
    for audience in await ad_audiences.active_for_sync(session, tenant_id):
        total += await _sync_audience(session, audience, force=False)
    return total


@outbox.on("ad_audience.sync_requested")
async def on_audience_sync_requested(session: AsyncSession, event: OutboxEvent) -> None:
    from platform_core.models.ads import AdAudience

    audience = await session.get(AdAudience, UUID(event.payload["id"]))
    if audience is None or audience.deleted_at is not None:
        return
    await _sync_audience(session, audience, force=bool(event.payload.get("force")))


@outbox.on("contact.unsubscribed")
async def on_unsubscribed_resync_audiences(session: AsyncSession, event: OutboxEvent) -> None:
    """Rozilik qaytarib olindi — Meta'dagi auditoriyalardan darhol chiqariladi (GDPR)."""
    from platform_core.services import ad_audiences

    for audience in await ad_audiences.active_for_sync(session, event.tenant_id, scheduled=False):
        if audience.external_id:
            await _sync_audience(session, audience, force=False)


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
    # Filtr o'zgargach hali solishtirilmagan g'oliblar (raqobatchilar, imkoniyatlar)
    await radar.rematch_awards(session, tenant_id)
    terms = await radar.search_terms(session, tenant_id)
    proxy = get_settings().tender_proxy_url.get_secret_value().strip() or None
    total = 0
    for source in sources:
        if not radar.due(source):
            continue
        try:
            items, awards = await tender_connector.collect(
                source.base_url, source.settings or {}, terms, proxy
            )
        except tender_connector.PartialCollect as exc:
            # Olingan sahifalar yo'qolmaydi, lekin manba xato bilan belgilanadi
            total += await radar.ingest(session, tenant_id, source.code, exc.items)
            await radar.source_failed(session, source, str(exc))
            continue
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


# --- AI (9-qadam): LLM chaqiruvi shu yerda, mantiq `platform_core.services.ai` da ---


async def _complete(
    session: AsyncSession,
    tenant_id: UUID,
    *,
    system: str,
    user: str,
    schema: dict[str, Any],
    effort: str,
) -> Any:
    from platform_connectors import llm
    from platform_core.services import ai as ai_service
    from platform_core.services import ai_budget

    credentials = await ai_service.credentials(session, tenant_id)
    if credentials is None and llm._backend is None:
        return None
    if not await ai_budget.allowed(session, tenant_id):
        # Kunlik AI byudjeti tugagan: LLM chaqirilmaydi (bot odamga o'tkazadi).
        logger.warning("AI kunlik byudjeti tugadi", extra={"tenant_id": str(tenant_id)})
        return None
    key, model = credentials or ("", None)
    try:
        return await llm.complete(
            key, system=system, user=user, schema=schema, effort=effort, model=model
        )
    except ConnectorError:
        logger.warning("LLM chaqiruvi bajarilmadi", extra={"tenant_id": str(tenant_id)})
        return None


@outbox.on("message.received")
async def ai_on_message(session: AsyncSession, event: OutboxEvent) -> None:
    """Kiruvchi xabar: kerak bo'lsa tarjima; suhbat AI rejimida bo'lsa — mijozlar boti javobi."""
    from platform_core.models import Tenant
    from platform_core.services import ai

    message = await session.get(Message, UUID(event.payload["id"]))
    if message is None:
        return
    conversation = await session.get(Conversation, message.conversation_id)
    tenant = await session.get(Tenant, event.tenant_id)
    if conversation is None or tenant is None:
        return
    if (
        message.language
        and message.language not in tenant.languages
        and tenant.default_language not in (message.translations or {})
    ):
        system, user = ai.translate_prompt(message.body, tenant.default_language)
        result = await _complete(
            session,
            tenant.id,
            system=system,
            user=user,
            schema=ai.SCHEMAS["translate"],
            effort="low",
        )
        if result is not None:
            await ai.journal(
                session,
                tenant_id=tenant.id,
                purpose="translate",
                result=result,
                request_summary=user,
                object_type="message",
                object_id=message.id,
            )
            await ai.apply_translation(session, message, tenant.default_language, result)
    if conversation.handler != "ai" or "ai_assistant" not in tenant.enabled_modules:
        return
    if (message.body or "").startswith("/start"):  # bot o'zi salom beradi (client_cabinet)
        return
    already = await session.scalar(
        select(Message.id).where(
            Message.tenant_id == tenant.id,
            Message.conversation_id == conversation.id,
            Message.direction == "out",
            Message.id > message.id,
        )
    )
    if already is not None:  # avtojavob yoki odam allaqachon javob berdi
        return
    system, user, facts = await ai.assistant_prompt(session, conversation)
    result = await _complete(
        session, tenant.id, system=system, user=user, schema=ai.SCHEMAS["assistant"], effort="low"
    )
    if result is None:
        await inbox.handoff_to_human(session, conversation, "ai_unavailable", None)
        return
    await ai.journal(
        session,
        tenant_id=tenant.id,
        purpose="assistant",
        result=result,
        request_summary=user,
        object_type="conversation",
        object_id=conversation.id,
    )
    await ai.apply_assistant(session, conversation, result, facts)


async def translate_outgoing(session: AsyncSession, message: Message) -> None:
    from platform_core.services import ai

    if not message.translate_to or (message.translations or {}).get(message.translate_to):
        return
    system, user = ai.translate_prompt(message.body, message.translate_to)
    result = await _complete(
        session,
        message.tenant_id,
        system=system,
        user=user,
        schema=ai.SCHEMAS["translate"],
        effort="low",
    )
    if result is not None:
        await ai.journal(
            session,
            tenant_id=message.tenant_id,
            purpose="translate",
            result=result,
            request_summary=user,
            object_type="message",
            object_id=message.id,
        )
        await ai.apply_translation(session, message, message.translate_to, result)


@outbox.on("call.ended")
async def ai_score_call(session: AsyncSession, event: OutboxEvent) -> None:
    from platform_core.models.sales import Call
    from platform_core.services import ai

    call = await session.get(Call, UUID(event.payload["id"]))
    if call is None or not call.transcript:
        return
    system, user = ai.call_score_prompt(call.transcript)
    result = await _complete(
        session,
        call.tenant_id,
        system=system,
        user=user,
        schema=ai.SCHEMAS["call_score"],
        effort="medium",
    )
    if result is not None:
        await ai.journal(
            session,
            tenant_id=call.tenant_id,
            purpose="call_score",
            result=result,
            request_summary=user[:2000],
            object_type="call",
            object_id=call.id,
        )
        await ai.apply_call_score(session, call, result)


@outbox.on("tender.matched")
async def ai_score_tender(session: AsyncSession, event: OutboxEvent) -> None:
    from platform_core.models.radar import Tender
    from platform_core.services import ai, radar

    tender = await session.get(Tender, UUID(event.payload["id"]))
    if tender is None:
        return
    if (tender.summary or {}).get("announced") is not None:
        return  # hodisa qayta kelgan: baho va xabar allaqachon bo'lgan
    system, user = ai.tender_prompt(tender)
    result = await _complete(
        session,
        tender.tenant_id,
        system=system,
        user=user,
        schema=ai.SCHEMAS["tender"],
        effort="low",
    )
    if result is not None:
        await ai.journal(
            session,
            tenant_id=tender.tenant_id,
            purpose="tender_score",
            result=result,
            request_summary=user[:2000],
            object_type="tender",
            object_id=tender.id,
        )
        await ai.apply_tender_score(session, tender, result)
    # Yakuniy baho (AI yoki qoida bo'yicha) ma'lum — chegaradan past bo'lmasa xabar
    await radar.announce(session, tender)


async def weekly_summary(session: AsyncSession, tenant_id: UUID, *, force: bool = False) -> int:
    """Dushanba 09:00 (tenant vaqti): natija + 3 muammo + 3 tavsiya + reklama bo'yicha qaror."""
    from datetime import datetime as _dt

    from platform_core.models import Tenant
    from platform_core.services import ai
    from platform_core.services import settings as tenant_settings

    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        return 0
    weekday = int(await tenant_settings.get_value(session, tenant_id, "weekly_report_weekday"))
    stamp = tenant_today(tenant.timezone).isocalendar()
    marker = f"{stamp.year}-W{stamp.week}"
    if not force and (
        not ai.due_for_weekly(_dt.now(UTC), tenant.timezone, weekday)
        or (tenant.settings or {}).get("_weekly_sent") == marker
    ):
        return 0
    system, user, data = await ai.weekly_context(session, tenant_id)
    result = await _complete(
        session, tenant_id, system=system, user=user, schema=ai.SCHEMAS["weekly"], effort="medium"
    )
    if result is not None:
        await ai.journal(
            session,
            tenant_id=tenant_id,
            purpose="weekly_summary",
            result=result,
            request_summary=user[:4000],
        )
    await ai.store_weekly(session, tenant_id, result, data)
    tenant.settings = {**(tenant.settings or {}), "_weekly_sent": marker}
    await session.flush()
    return 1
