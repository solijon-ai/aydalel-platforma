"""Yagona xabarlar oynasi (CLAUDE.md 7.2).

Instagram, Facebook, Telegram, WhatsApp, sayt chati → bitta oyna; har bir suhbat mijoz
kartasiga bog'lanadi. Javob tezligi ish vaqtida o'lchanadi, SLA (standart 15 daqiqa)
buzilsa — menejerga, keyin rahbarga ogohlantirish.

Ulagichlar (connectors/) kanalga xos formatni `InboundMessage` ga aylantiradi va `ingest`
ni chaqiradi. Chiquvchi xabar `queued` holatida yoziladi, `message.outgoing` hodisasi orqali
worker ulagich bilan yuboradi.
"""

from __future__ import annotations

import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict, NotFound
from platform_core.models import Tenant
from platform_core.models.crm import Contact, Deal, LeadSource
from platform_core.models.inbox import Channel, Conversation, Message, ReplyTemplate
from platform_core.rbac import Principal
from platform_core.schemas.ads import Attribution
from platform_core.schemas.crm import TimelineEntry
from platform_core.schemas.inbox import (
    ConversationIn,
    InboundComment,
    InboundMessage,
    ReplyTemplateIn,
)
from platform_core.services import (
    assignment,
    attribution,
    audit,
    contacts,
    deals,
    notifications,
    outbox,
    settings,
)
from platform_core.textlang import detect_language
from platform_core.worktime import work_seconds_between

_CODE = re.compile(r"^[a-z0-9][a-z0-9_.-]{0,62}$")


async def _conversation_names(
    session: AsyncSession, principal: Principal, items: list[dict[str, Any]]
) -> None:
    contact_ids = {i["contact_id"] for i in items if i.get("contact_id")}
    channel_ids = {i["channel_id"] for i in items if i.get("channel_id")}
    names = (
        dict(
            (
                await session.execute(
                    select(Contact.id, Contact.full_name).where(Contact.id.in_(contact_ids))
                )
            ).all()
        )
        if contact_ids
        else {}
    )
    channels = (
        {
            cid: (kind, name)
            for cid, kind, name in (
                await session.execute(
                    select(Channel.id, Channel.kind, Channel.name).where(
                        Channel.id.in_(channel_ids)
                    )
                )
            ).all()
        }
        if channel_ids
        else {}
    )
    for item in items:
        item["contact_name"] = names.get(item.get("contact_id"))  # type: ignore[arg-type]
        kind, name = channels.get(item.get("channel_id"), (None, None))  # type: ignore[arg-type]
        item["channel_kind"], item["channel_name"] = kind, name


CONVERSATIONS = resources.register(
    resources.ResourceSpec(
        key="conversations",
        object_type="conversation",
        model=Conversation,
        fields=ConversationIn,
        read="inbox.read",
        manage="inbox.reply",
        tag="inbox",
        owner_field="assignee_id",
        filters=("status", "channel_id", "contact_id", "assignee_id", "handler", "deal_id"),
        ranges=("last_message_at", "awaiting_since"),
        readonly={
            "channel_id": UUID,
            "contact_id": UUID,
            "external_thread_id": str,
            "language": str,
            "last_message_at": datetime,
            "last_inbound_at": datetime,
            "last_outbound_at": datetime,
            "awaiting_since": datetime,
            "first_response_seconds": int,
            "unread_count": int,
            "handoff_reason": str,
            "contact_name": str,
            "channel_kind": str,
            "channel_name": str,
        },
        creatable=False,
        deletable=False,
        decorate=_conversation_names,
    )
)

REPLY_TEMPLATES = resources.register(
    resources.ResourceSpec(
        key="reply-templates",
        reference=True,
        object_type="reply_template",
        model=ReplyTemplate,
        fields=ReplyTemplateIn,
        read="inbox.read",
        manage="inbox.manage",
        tag="inbox",
        search=("title", "shortcut"),
    )
)

# Suhbatni kimga biriktirish (6-qadam: manba sifati × menejer konversiyasi). Birinchi
# natija bergan qoida g'olib; hech biri bermasa — kanal standart mas'uli.
Assigner = Callable[[AsyncSession, UUID, Channel, Contact], Awaitable[UUID | None]]
ASSIGNERS: list[Assigner] = []


# Izoh hodisasi obunachilari (marketing: kalit so'z avtojavobi).
CommentHandler = Callable[[AsyncSession, UUID, Channel, InboundComment], Awaitable[None]]
COMMENT_HANDLERS: list[CommentHandler] = []


async def handle_comment(
    session: AsyncSession, tenant_id: UUID, channel: Channel, comment: InboundComment
) -> None:
    for handler in COMMENT_HANDLERS:
        await handler(session, tenant_id, channel, comment)


@dataclass(frozen=True, slots=True)
class IngestResult:
    message: Message | None
    conversation: Conversation
    contact: Contact
    contact_created: bool
    deal: Deal | None
    duplicate: bool = False


def _referral_code(referral: dict[str, Any]) -> str | None:
    code = str(referral.get("start") or referral.get("source") or "").lower().strip()
    return code if _CODE.match(code) else None


async def _source_for(
    session: AsyncSession, tenant_id: UUID, channel: Channel, referral: dict[str, Any]
) -> UUID | None:
    code = str(referral.get("source") or referral.get("start") or "").lower()
    if code:
        found = await session.scalar(
            select(LeadSource.id).where(
                LeadSource.tenant_id == tenant_id,
                LeadSource.code == code,
                LeadSource.deleted_at.is_(None),
            )
        )
        if found is not None:
            return found
    return channel.source_id


async def _assign(
    session: AsyncSession, tenant_id: UUID, channel: Channel, contact: Contact
) -> UUID | None:
    if contact.owner_id is not None:
        return contact.owner_id
    for assigner in ASSIGNERS:
        chosen = await assigner(session, tenant_id, channel, contact)
        if chosen is not None:
            return chosen
    if channel.default_owner_id is not None:
        return channel.default_owner_id
    return await assignment.pick_owner(
        session, tenant_id, contact=contact, source_id=channel.source_id
    )


async def ingest(
    session: AsyncSession, *, tenant_id: UUID, channel: Channel, inbound: InboundMessage
) -> IngestResult:
    """Kiruvchi xabar: mijoz (kanal ID → telefon → yangi) → suhbat → xabar → kerak bo'lsa bitim."""
    site_start = attribution.parse_site_start(inbound.referral.get("start"))
    referral = {**inbound.referral, "source": attribution.SITE_SOURCE} if site_start else None
    source_id = await _source_for(session, tenant_id, channel, referral or inbound.referral)
    contact, contact_created = await contacts.resolve_contact(
        session,
        tenant_id=tenant_id,
        channel=channel.kind,
        external_id=inbound.sender_id,
        phone=inbound.phone,
        full_name=inbound.sender_name,
        source_id=source_id,
        language=inbound.language,
    )
    if site_start is not None:
        await attribution.record(
            session,
            tenant_id=tenant_id,
            attribution=attribution.site_start_attribution(site_start),
            channel=channel.kind,
            contact_id=contact.id,
        )
        await attribution.link_visitor(session, tenant_id, site_start.visitor_id, contact.id)
    elif contact_created or inbound.referral:
        await attribution.record(
            session,
            tenant_id=tenant_id,
            attribution=Attribution(
                source_code=_referral_code(inbound.referral),
                utm_campaign=inbound.referral.get("ad_id") or inbound.referral.get("source_id"),
            ),
            channel=channel.kind,
            contact_id=contact.id,
        )
    start = str(inbound.referral.get("start") or "")
    if start.lower().startswith("partner-"):
        from platform_core.services import partners

        await partners.attach_code(session, contact, start[8:])
    conversation = await session.scalar(
        select(Conversation)
        .where(
            Conversation.tenant_id == tenant_id,
            Conversation.channel_id == channel.id,
            Conversation.external_thread_id == inbound.thread_id,
            Conversation.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if conversation is None:
        assignee = await _assign(session, tenant_id, channel, contact)
        if contact.owner_id is None and assignee is not None:
            contact.owner_id = assignee
        conversation = Conversation(
            tenant_id=tenant_id,
            channel_id=channel.id,
            contact_id=contact.id,
            external_thread_id=inbound.thread_id,
            assignee_id=assignee,
            handler="ai" if channel.ai_enabled else "human",
        )
        session.add(conversation)
        await session.flush()
    elif conversation.contact_id != contact.id:
        contact = await session.get(Contact, conversation.contact_id) or contact

    if inbound.external_id:
        duplicate = await session.scalar(
            select(Message.id).where(
                Message.tenant_id == tenant_id,
                Message.conversation_id == conversation.id,
                Message.direction == "in",
                Message.external_id == inbound.external_id,
            )
        )
        if duplicate is not None:
            return IngestResult(None, conversation, contact, False, None, duplicate=True)

    now = datetime.now(UTC)
    language = inbound.language or detect_language(inbound.text)
    message = Message(
        tenant_id=tenant_id,
        conversation_id=conversation.id,
        contact_id=contact.id,
        direction="in",
        author_kind="contact",
        body=inbound.text[:20000] or "[media]",
        language=language,
        attachments=inbound.attachments,
        external_id=inbound.external_id,
        status="received",
        sent_at=inbound.sent_at or now,
    )
    session.add(message)
    conversation.status = "open"
    conversation.last_message_at = now
    conversation.last_inbound_at = now
    conversation.unread_count += 1
    conversation.awaiting_since = conversation.awaiting_since or now
    if language and not conversation.language:
        conversation.language = language
    if language and not contact.language:
        contact.language = language

    deal = None
    if conversation.deal_id is None:
        deal = await deals.open_deal_of(session, tenant_id, contact.id)
        if deal is None:
            deal = await deals.create_system_deal(
                session,
                tenant_id=tenant_id,
                title=f"{channel.name}: {contact.full_name}",
                contact=contact,
                source_id=source_id,
                owner_id=conversation.assignee_id,
            )
        conversation.deal_id = deal.id
    await session.flush()
    await outbox.emit(
        session,
        tenant_id=tenant_id,
        event_type="message.received",
        payload={
            "id": str(message.id),
            "conversation_id": str(conversation.id),
            "contact_id": str(contact.id),
            "channel_id": str(channel.id),
            "channel": channel.kind,
            "deal_id": str(conversation.deal_id) if conversation.deal_id else None,
            "owner_id": str(conversation.assignee_id) if conversation.assignee_id else None,
            "language": language,
            "referral": inbound.referral,
            "contact_created": contact_created,
            "handler": conversation.handler,
        },
    )
    return IngestResult(message, conversation, contact, contact_created, deal)


async def load_conversation(
    session: AsyncSession, principal: Principal, conversation_id: UUID, *, manage: bool = False
) -> Conversation:
    conversation: Conversation = await resources.load(
        session,
        principal,
        CONVERSATIONS,
        conversation_id,
        permission=CONVERSATIONS.manage if manage else CONVERSATIONS.read,
        for_update=manage,
    )
    return conversation


async def _register_response(
    session: AsyncSession, conversation: Conversation, message: Message
) -> None:
    """Javob tezligi: mijozning birinchi javobsiz xabaridan shu javobgacha (ish vaqtida)."""
    now = datetime.now(UTC)
    if conversation.awaiting_since is not None:
        tenant = await session.get(Tenant, conversation.tenant_id)
        work_hours = await settings.get_value(session, conversation.tenant_id, "work_hours")
        message.response_seconds = work_seconds_between(
            conversation.awaiting_since, now, tenant.timezone if tenant else "UTC", work_hours
        )
        if conversation.first_response_seconds is None:
            conversation.first_response_seconds = message.response_seconds
    conversation.awaiting_since = None
    conversation.sla_alert_level = 0
    conversation.unread_count = 0
    conversation.last_outbound_at = now
    conversation.last_message_at = now
    if conversation.deal_id is not None:
        deal = await session.get(Deal, conversation.deal_id)
        if deal is not None:
            await deals.mark_first_contact(session, deal)


async def send(
    session: AsyncSession,
    principal: Principal,
    conversation_id: UUID,
    *,
    text: str,
    translate: bool = True,
    attachments: list[dict[str, Any]] | None = None,
) -> Message:
    conversation = await load_conversation(session, principal, conversation_id, manage=True)
    channel = await session.get(Channel, conversation.channel_id)
    if channel is None or channel.status != "active":
        raise Conflict("inbox.channel_inactive")
    language = detect_language(text) or principal.locale
    translate_to = (
        conversation.language
        if translate and conversation.language and conversation.language != language
        else None
    )
    message = Message(
        tenant_id=principal.tenant_id,
        conversation_id=conversation.id,
        contact_id=conversation.contact_id,
        direction="out",
        author_kind="staff",
        sender_membership_id=principal.membership_id,
        created_by=principal.membership_id,
        body=text,
        language=language,
        attachments=attachments or [],
        status="queued",
        translate_to=translate_to,
    )
    session.add(message)
    await _register_response(session, conversation, message)
    conversation.handler = "human"
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="message.sent",
        object_type="conversation",
        object_id=conversation.id,
        new={"message_id": str(message.id), "length": len(text)},
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type="message.outgoing",
        payload={"id": str(message.id), "conversation_id": str(conversation.id)},
    )
    return message


async def send_automatic(
    session: AsyncSession,
    *,
    conversation: Conversation,
    text: str,
    author_kind: str = "bot",
    counts_as_response: bool = False,
) -> Message:
    """Bot / avtojavob xabari. Odam javobi emas: SLA taymeri to'xtamaydi (sozlansa — to'xtaydi)."""
    message = Message(
        tenant_id=conversation.tenant_id,
        conversation_id=conversation.id,
        contact_id=conversation.contact_id,
        direction="out",
        author_kind=author_kind,
        body=text,
        language=conversation.language,
        status="queued",
    )
    session.add(message)
    conversation.last_message_at = datetime.now(UTC)
    conversation.last_outbound_at = conversation.last_message_at
    if counts_as_response:
        await _register_response(session, conversation, message)
    await session.flush()
    await outbox.emit(
        session,
        tenant_id=conversation.tenant_id,
        event_type="message.outgoing",
        payload={"id": str(message.id), "conversation_id": str(conversation.id)},
    )
    return message


async def list_messages(
    session: AsyncSession,
    principal: Principal,
    conversation_id: UUID,
    *,
    cursor: UUID | None = None,
    limit: int = 50,
) -> tuple[list[Message], UUID | None]:
    await load_conversation(session, principal, conversation_id)
    query = select(Message).where(
        Message.tenant_id == principal.tenant_id,
        Message.conversation_id == conversation_id,
        Message.deleted_at.is_(None),
    )
    if cursor is not None:
        query = query.where(Message.id < cursor)
    rows = (await session.scalars(query.order_by(Message.id.desc()).limit(limit + 1))).all()
    return list(rows[:limit]), (rows[limit - 1].id if len(rows) > limit else None)


async def mark_read(session: AsyncSession, principal: Principal, conversation_id: UUID) -> None:
    conversation = await load_conversation(session, principal, conversation_id, manage=True)
    conversation.unread_count = 0
    await session.flush()


async def handoff_to_human(
    session: AsyncSession, conversation: Conversation, reason: str, summary: str | None = None
) -> None:
    """AI suhbatni odamga o'tkazadi (7.3): xulosa bilan, mas'ulga xabar."""
    conversation.handler = "human"
    conversation.handoff_reason = reason
    await session.flush()
    await notifications.notify(
        session,
        tenant_id=conversation.tenant_id,
        membership_ids=[conversation.assignee_id],
        kind="inbox.handoff",
        title_key="notify.inbox_handoff",
        params={"reason": reason, "summary": summary or ""},
        link=f"/inbox/{conversation.id}",
    )


async def check_sla(session: AsyncSession, tenant_id: UUID) -> int:
    """Javobsiz suhbatlar: SLA oshsa mas'ulga, 2 baravar oshsa rahbar va egaga xabar."""
    from platform_core.services import automation

    # Daqiqalar va kimga xabar — `automation_rules` da (tenant sozlaydi). Quyidagisi qoidasi
    # hali qo'shilmagan kompaniyalar uchun (`make prod-reapply-template` gacha).
    if await automation.has_rules(session, tenant_id, "schedule.conversation_unanswered"):
        return await automation.run_schedule(session, tenant_id, "schedule.conversation_unanswered")
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        return 0
    config = await settings.get_settings_for(session, tenant_id)
    sla_seconds = int(config["sla_minutes"]) * 60
    now = datetime.now(UTC)
    waiting = (
        await session.scalars(
            select(Conversation).where(
                Conversation.tenant_id == tenant_id,
                Conversation.awaiting_since.is_not(None),
                Conversation.status == "open",
                Conversation.handler == "human",
                Conversation.sla_alert_level < 2,
                Conversation.deleted_at.is_(None),
            )
        )
    ).all()
    alerted = 0
    for conversation in waiting:
        assert conversation.awaiting_since is not None  # noqa: S101 - so'rov sharti
        elapsed = work_seconds_between(
            conversation.awaiting_since, now, tenant.timezone, config["work_hours"]
        )
        level = 2 if elapsed >= 2 * sla_seconds else 1 if elapsed >= sla_seconds else 0
        if level <= conversation.sla_alert_level:
            continue
        recipients: list[UUID | None] = [conversation.assignee_id]
        if level == 2:
            if conversation.assignee_id is not None:
                recipients.append(
                    await notifications.manager_of(session, tenant_id, conversation.assignee_id)
                )
            recipients.extend(await notifications.members_with_role(session, tenant_id, "owner"))
        await notifications.notify(
            session,
            tenant_id=tenant_id,
            membership_ids=recipients,
            kind=f"inbox.sla_{level}",
            title_key=f"notify.inbox_sla_{level}",
            params={"minutes": elapsed // 60},
            link=f"/inbox/{conversation.id}",
        )
        conversation.sla_alert_level = level
        alerted += 1
    await session.flush()
    return alerted


async def get_message(session: AsyncSession, tenant_id: UUID, message_id: UUID) -> Message:
    message = await session.scalar(
        select(Message).where(Message.tenant_id == tenant_id, Message.id == message_id)
    )
    if message is None:
        raise NotFound()
    return message


def message_out(message: Message) -> dict[str, Any]:
    return {
        column: getattr(message, column)
        for column in (
            "id",
            "conversation_id",
            "direction",
            "author_kind",
            "sender_membership_id",
            "body",
            "language",
            "translations",
            "attachments",
            "status",
            "error",
            "sent_at",
            "response_seconds",
            "created_at",
        )
    }


@contacts.timeline_source
async def _message_timeline(
    session: AsyncSession, principal: Principal, contact_id: UUID
) -> list[TimelineEntry]:
    if not principal.can("inbox.read"):
        return []
    conditions = [
        Conversation.tenant_id == principal.tenant_id,
        Conversation.contact_id == contact_id,
        Conversation.deleted_at.is_(None),
    ]
    scoped = await resources.scope_condition(
        session, principal, "inbox.read", Conversation.assignee_id
    )
    if scoped is not None:
        conditions.append(scoped)
    rows = (
        await session.execute(
            select(Message, Channel.kind)
            .join(Conversation, Conversation.id == Message.conversation_id)
            .join(Channel, Channel.id == Conversation.channel_id)
            .where(*conditions)
            .order_by(Message.id.desc())
            .limit(50)
        )
    ).all()
    return [
        TimelineEntry(
            at=m.created_at,
            kind=f"message.{m.direction}",
            object_type="conversation",
            object_id=m.conversation_id,
            title=m.body[:200],
            data={"channel": kind, "author": m.author_kind},
        )
        for m, kind in rows
    ]
