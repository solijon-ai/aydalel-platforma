"""Marketing (CLAUDE.md 7.7): kontent reja, video → sotuv kuzatuvi, kalit so'z avtojavobi,
ssenariy kutubxonasi, haftalik tahlil qoidalari.

Har bir post o'z so'rov manbasini oladi (`content-<id>`): bio havolasi, bot start parametri,
avtojavob — hammasi shu manbaga yoziladi, shuning uchun "shu video qancha sotuv berdi" ko'rinadi.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.analytics.metrics import BaseConverter
from platform_core.i18n import localized
from platform_core.models import Tenant
from platform_core.models.crm import Contact, Deal, LeadSource
from platform_core.models.inbox import Channel, Conversation, Message
from platform_core.models.marketing import (
    AutoreplyLog,
    ContentItem,
    ContentScript,
    ContentStatsDaily,
    KeywordAutoreply,
    ShootingDay,
)
from platform_core.money import ZERO, q2, ratio
from platform_core.rbac import Principal
from platform_core.schemas.inbox import InboundComment
from platform_core.schemas.marketing import (
    AutoreplyIn,
    ContentItemIn,
    ContentScriptIn,
    ContentStatsIn,
    ShootingDayIn,
)
from platform_core.services import (
    assignment,
    contacts,
    deals,
    inbox,
    outbox,
    tasks,
)
from platform_core.timeutil import local_date, tenant_today_for


async def ensure_content_source(session: AsyncSession, item: ContentItem) -> UUID:
    if item.source_id is not None:
        return item.source_id
    code = f"content-{str(item.id)[-12:]}"
    source = LeadSource(
        tenant_id=item.tenant_id,
        code=code,
        name=(item.hook_text or item.caption or code)[:120],
        kind="content",
        channel=item.platform,
        content_item_id=item.id,
        partner_id=item.collab_partner_id,
    )
    session.add(source)
    await session.flush()
    item.source_id = source.id
    await session.flush()
    return source.id


async def _content_source(
    session: AsyncSession,
    principal: Principal,
    item: ContentItem,
    changes: dict[str, Any],
    created: bool,
) -> None:
    await ensure_content_source(session, item)


CONTENT = resources.register(
    resources.ResourceSpec(
        key="content-items",
        object_type="content_item",
        model=ContentItem,
        fields=ContentItemIn,
        read="marketing.read",
        manage="marketing.manage",
        tag="marketing",
        search=("hook_text", "caption", "external_id"),
        filters=("platform", "kind", "status", "assignee_id", "collab_partner_id", "account_ref"),
        ranges=("planned_on", "published_at"),
        readonly={"source_id": UUID},
        after_save=_content_source,
    )
)
CONTENT_STATS = resources.register(
    resources.ResourceSpec(
        key="content-stats",
        object_type="content_stats",
        model=ContentStatsDaily,
        fields=ContentStatsIn,
        read="marketing.read",
        manage="marketing.manage",
        tag="marketing",
        filters=("content_id",),
        ranges=("day",),
        immutable=("content_id", "day"),
    )
)
SCRIPTS = resources.register(
    resources.ResourceSpec(
        key="content-scripts",
        object_type="content_script",
        model=ContentScript,
        fields=ContentScriptIn,
        read="marketing.read",
        manage="marketing.manage",
        tag="marketing",
        reference=True,
        search=("title",),
        filters=("kind", "status", "tags"),
    )
)
SHOOTING_DAYS = resources.register(
    resources.ResourceSpec(
        key="shooting-days",
        object_type="shooting_day",
        model=ShootingDay,
        fields=ShootingDayIn,
        read="marketing.read",
        manage="marketing.manage",
        tag="marketing",
        reference=True,
        ranges=("day",),
    )
)
AUTOREPLIES = resources.register(
    resources.ResourceSpec(
        key="keyword-autoreplies",
        object_type="keyword_autoreply",
        model=KeywordAutoreply,
        fields=AutoreplyIn,
        read="marketing.read",
        manage="marketing.manage",
        tag="marketing",
        reference=True,
        filters=("active", "content_item_id", "scope"),
    )
)


def _matches(rule: KeywordAutoreply, text: str) -> bool:
    words = text.strip().lower()
    keyword = rule.keyword.strip().lower()
    return words == keyword if rule.match == "exact" else keyword in words


async def _rules(
    session: AsyncSession, tenant_id: UUID, channel: str, scope: str
) -> list[KeywordAutoreply]:
    return [
        r
        for r in (
            await session.scalars(
                select(KeywordAutoreply).where(
                    KeywordAutoreply.tenant_id == tenant_id,
                    KeywordAutoreply.active.is_(True),
                    KeywordAutoreply.deleted_at.is_(None),
                    KeywordAutoreply.scope.in_((scope, "both")),
                )
            )
        ).all()
        if channel in (r.channels or [])
    ]


async def _log_once(
    session: AsyncSession,
    rule: KeywordAutoreply,
    channel: str,
    sender_id: str,
    comment_id: str | None,
    contact_id: UUID | None,
) -> bool:
    inserted = await session.execute(
        insert(AutoreplyLog)
        .values(
            tenant_id=rule.tenant_id,
            rule_id=rule.id,
            channel=channel,
            sender_id=sender_id,
            comment_id=comment_id,
            contact_id=contact_id,
        )
        .on_conflict_do_nothing()
        .returning(AutoreplyLog.id)
    )
    return inserted.scalar_one_or_none() is not None


def _reply_text(rule: KeywordAutoreply, lang: str) -> str:
    text = localized(rule.reply_text, lang)
    questions = [
        localized(q.get("text") if isinstance(q.get("text"), dict) else q, lang)
        for q in rule.questions or []
    ]
    if questions:
        text = text + "\n\n" + "\n".join(f"{i}. {q}" for i, q in enumerate(questions, start=1) if q)
    return text


async def _lead_from_rule(
    session: AsyncSession,
    rule: KeywordAutoreply,
    contact_id: UUID,
    conversation: Conversation | None,
) -> None:
    """Lead CRM'ga (manba = post), menejerga N daqiqalik vazifa."""
    contact = await session.get(Contact, contact_id)
    if contact is None:
        return
    source_id = None
    if rule.content_item_id is not None:
        item = await session.get(ContentItem, rule.content_item_id)
        if item is not None:
            source_id = await ensure_content_source(session, item)
    if source_id and contact.source_id is None:
        contact.source_id = source_id
    deal = await deals.open_deal_of(session, rule.tenant_id, contact.id)
    if deal is None:
        owner = await assignment.pick_owner(
            session, rule.tenant_id, contact=contact, source_id=source_id
        )
        contact.owner_id = contact.owner_id or owner
        deal = await deals.create_system_deal(
            session,
            tenant_id=rule.tenant_id,
            title=f"{rule.keyword.upper()}: {contact.full_name}",
            contact=contact,
            source_id=source_id,
            owner_id=owner,
        )
    elif source_id and deal.source_id is None:
        deal.source_id = source_id
    if conversation is not None and conversation.deal_id is None:
        conversation.deal_id = deal.id
    await tasks.create_auto_task(
        session,
        tenant_id=rule.tenant_id,
        title=f"Avtojavob ({rule.keyword}): {contact.full_name} — bog'laning",
        assignee_id=deal.owner_id,
        due_at=datetime.now(UTC) + timedelta(minutes=rule.task_minutes),
        kind="call",
        priority="high",
        contact_id=contact.id,
        deal_id=deal.id,
        source="rule",
        rule_code=f"autoreply:{rule.id}",
        dedupe_key=f"autoreply:{rule.id}:{contact.id}",
    )
    await outbox.emit(
        session,
        tenant_id=rule.tenant_id,
        event_type="autoreply.triggered",
        payload={"rule_id": str(rule.id), "deal_id": str(deal.id), "contact_id": str(contact.id)},
    )


async def on_comment(
    session: AsyncSession, tenant_id: UUID, channel: Channel, comment: InboundComment
) -> None:
    """Izohda kalit so'z → Direct'da shaxsiy javob (Meta: izohga bir marta), lead va vazifa."""
    for rule in await _rules(session, tenant_id, channel.kind, "comments"):
        if rule.content_item_id is not None:
            item = await session.get(ContentItem, rule.content_item_id)
            if item is None or (item.external_id and item.external_id != comment.media_id):
                continue
        if not _matches(rule, comment.text):
            continue
        contact, _ = await contacts.resolve_contact(
            session,
            tenant_id=tenant_id,
            channel=channel.kind,
            external_id=comment.sender_id,
            full_name=comment.sender_name,
        )
        if not await _log_once(
            session, rule, channel.kind, comment.sender_id, comment.comment_id, contact.id
        ):
            continue
        tenant = await session.get(Tenant, tenant_id)
        conversation = await _conversation(session, channel, contact.id, comment.sender_id)
        message = await inbox.send_automatic(
            session,
            conversation=conversation,
            text=_reply_text(
                rule, contact.language or (tenant.default_language if tenant else "uz")
            ),
            author_kind="bot",
        )
        # Izohga javob — oddiy Direct emas: worker `private_reply` bilan yuboradi.
        message.attachments = [{"type": "comment_reply", "comment_id": comment.comment_id}]
        await _lead_from_rule(session, rule, contact.id, conversation)
        break


async def _conversation(
    session: AsyncSession, channel: Channel, contact_id: UUID, thread_id: str
) -> Conversation:
    conversation = await session.scalar(
        select(Conversation).where(
            Conversation.tenant_id == channel.tenant_id,
            Conversation.channel_id == channel.id,
            Conversation.external_thread_id == thread_id,
            Conversation.deleted_at.is_(None),
        )
    )
    if conversation is None:
        conversation = Conversation(
            tenant_id=channel.tenant_id,
            channel_id=channel.id,
            contact_id=contact_id,
            external_thread_id=thread_id,
            handler="human",
        )
        session.add(conversation)
        await session.flush()
    return conversation


@outbox.on("message.received")
async def on_direct_message(session: AsyncSession, event: Any) -> None:
    """Direct / Telegram xabarida kalit so'z — bir marta avtojavob (24 soatlik oyna ichida)."""
    message = await session.get(Message, UUID(event.payload["id"]))
    if message is None:
        return
    channel_kind = str(event.payload.get("channel", ""))
    conversation = await session.get(Conversation, message.conversation_id)
    if conversation is None:
        return
    for rule in await _rules(session, event.tenant_id, channel_kind, "dm"):
        if not _matches(rule, message.body):
            continue
        if not await _log_once(
            session, rule, channel_kind, conversation.external_thread_id, None, message.contact_id
        ):
            continue
        tenant = await session.get(Tenant, event.tenant_id)
        await inbox.send_automatic(
            session,
            conversation=conversation,
            text=_reply_text(
                rule, conversation.language or (tenant.default_language if tenant else "uz")
            ),
        )
        await _lead_from_rule(session, rule, message.contact_id, conversation)
        break


inbox.COMMENT_HANDLERS.append(on_comment)


async def content_report(
    session: AsyncSession, tenant_id: UUID, start: date, end: date
) -> list[dict[str, Any]]:
    """Video → sotuv: har bir post bo'yicha ko'rishlar, so'rovlar, sotuvlar, tushum."""
    tenant = await session.get(Tenant, tenant_id)
    assert tenant is not None  # noqa: S101
    to_base = BaseConverter(session, tenant)
    items = (
        await session.scalars(
            select(ContentItem).where(
                ContentItem.tenant_id == tenant_id,
                ContentItem.deleted_at.is_(None),
                ContentItem.status != "idea",
            )
        )
    ).all()
    stats = {
        row.content_id: row
        for row in (
            await session.execute(
                select(
                    ContentStatsDaily.content_id,
                    func.max(ContentStatsDaily.views).label("views"),
                    func.max(ContentStatsDaily.reach).label("reach"),
                    func.max(ContentStatsDaily.shares).label("shares"),
                    func.max(ContentStatsDaily.saves).label("saves"),
                    func.max(ContentStatsDaily.direct_messages).label("dms"),
                    func.avg(ContentStatsDaily.retention_3s).label("retention"),
                    func.avg(ContentStatsDaily.completion_rate).label("completion"),
                    func.avg(ContentStatsDaily.avg_watch_time_ms).label("watch_ms"),
                )
                .where(
                    ContentStatsDaily.tenant_id == tenant_id,
                    ContentStatsDaily.day >= start,
                    ContentStatsDaily.day <= end,
                    ContentStatsDaily.deleted_at.is_(None),
                )
                .group_by(ContentStatsDaily.content_id)
            )
        ).all()
    }
    rows = []
    for item in items:
        if item.source_id is None:
            continue
        deals_rows = (
            await session.scalars(
                select(Deal).where(
                    Deal.tenant_id == tenant_id,
                    Deal.source_id == item.source_id,
                    Deal.deleted_at.is_(None),
                )
            )
        ).all()
        won = [d for d in deals_rows if d.stage_kind == "won"]
        revenue = ZERO
        for deal in won:
            revenue += await to_base(
                deal.amount,
                deal.currency,
                local_date(deal.won_at or deal.created_at, tenant.timezone),
            )
        stat = stats.get(item.id)
        retention = stat.retention if stat else None
        completion = stat.completion if stat else None
        watch_ms = Decimal(stat.watch_ms) if stat and stat.watch_ms is not None else None
        rows.append(
            {
                "content_id": str(item.id),
                "kind": item.kind,
                "hook_text": item.hook_text,
                "views": int(stat.views or 0) if stat else 0,
                "reach": int(stat.reach or 0) if stat else 0,
                "shares": int(stat.shares or 0) if stat else 0,
                "saves": int(stat.saves or 0) if stat else 0,
                "direct_messages": int(stat.dms or 0) if stat else 0,
                "retention_3s": str(q2(Decimal(retention))) if retention is not None else None,
                "completion_rate": str(q2(Decimal(completion))) if completion is not None else None,
                "avg_watch_time_sec": str(q2(watch_ms / 1000)) if watch_ms is not None else None,
                "avg_view_pct": _avg_view_pct(watch_ms, item.duration_sec),
                "leads": len(deals_rows),
                "won": len(won),
                "revenue": str(q2(revenue)),
            }
        )
    return sorted(rows, key=lambda r: -Decimal(r["revenue"]))


def _avg_view_pct(watch_ms: Decimal | None, duration_sec: int | None) -> str | None:
    """O'rtacha ko'rilgan ulush (%) = o'rtacha ko'rish vaqti / davomiylik; qayta ko'rish sabab
    100% dan oshishi mumkin — 100 bilan cheklanadi. Davomiylik bo'lmasa — hisoblanmaydi."""
    if watch_ms is None or not duration_sec:
        return None
    return str(q2(min(Decimal(100), watch_ms / Decimal(duration_sec * 10))))


def weekly_rules(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Haftalik tahlil qoidalari (7.7): qaysi tur va ilmoq ishladi, muammo qayerda.

    - 3 soniya ushlab qolish past → ilmoqni almashtirish;
    - ko'rish ko'p, Direct kam → chaqiriq (CTA) zaif;
    - so'rov ko'p, sotuv kam → sotuv bo'limi bilan ishlash.
    """
    by_kind: dict[str, dict[str, Decimal]] = {}
    findings: list[dict[str, Any]] = []
    for row in rows:
        kind = by_kind.setdefault(
            row["kind"], {"views": ZERO, "leads": ZERO, "won": ZERO, "revenue": ZERO}
        )
        kind["views"] += row["views"]
        kind["leads"] += row["leads"]
        kind["won"] += row["won"]
        kind["revenue"] += Decimal(row["revenue"])
        retention = Decimal(row["retention_3s"]) if row["retention_3s"] else None
        if retention is not None and retention < 30 and row["views"] >= 500:
            findings.append(
                {
                    "code": "weak_hook",
                    "content_id": row["content_id"],
                    "retention_3s": row["retention_3s"],
                }
            )
        dm_rate = ratio(row["direct_messages"], row["views"]) if row["views"] else None
        if row["views"] >= 2000 and dm_rate is not None and dm_rate < Decimal("0.002"):
            findings.append(
                {"code": "weak_cta", "content_id": row["content_id"], "views": row["views"]}
            )
        if row["leads"] >= 5 and row["won"] == 0:
            findings.append(
                {"code": "sales_gap", "content_id": row["content_id"], "leads": row["leads"]}
            )
    best_kind = max(by_kind.items(), key=lambda kv: kv[1]["revenue"])[0] if by_kind else None
    return {
        "best_kind": best_kind,
        "by_kind": {k: {m: str(v) for m, v in vals.items()} for k, vals in by_kind.items()},
        "findings": findings,
    }


async def upsert_media(
    session: AsyncSession, tenant_id: UUID, account_ref: str, media: list[Any]
) -> int:
    """Ulagichdan kelgan postlar: yangisi kontent rejasiga tushadi, bugungi statistika yangilanadi."""
    today = await tenant_today_for(session, tenant_id)
    count = 0
    for item in media:
        content = await session.scalar(
            select(ContentItem).where(
                ContentItem.tenant_id == tenant_id,
                ContentItem.platform == "instagram",
                ContentItem.external_id == item.media_id,
                ContentItem.deleted_at.is_(None),
            )
        )
        if content is None:
            content = ContentItem(
                tenant_id=tenant_id,
                platform="instagram",
                account_ref=account_ref,
                external_id=item.media_id,
                caption=item.caption[:2000],
                hook_text=item.caption.split("\n", 1)[0][:300] or None,
                url=item.permalink or None,
                status="published",
                published_at=item.published_at,
            )
            session.add(content)
            await session.flush()
            await ensure_content_source(session, content)
        statement = insert(ContentStatsDaily).values(
            tenant_id=tenant_id,
            content_id=content.id,
            day=today,
            views=item.views,
            reach=item.reach,
            likes=item.likes,
            comments=item.comments,
            shares=item.shares,
            saves=item.saves,
            profile_visits=getattr(item, "profile_visits", 0),
            avg_watch_time_ms=getattr(item, "avg_watch_time_ms", None),
            total_watch_time_ms=getattr(item, "total_watch_time_ms", None),
            skip_rate=getattr(item, "skip_rate", None),
            retention_3s=getattr(item, "retention_3s", None),
        )
        excluded = statement.excluded
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=["tenant_id", "content_id", "day"],
                index_where=None,
                set_={
                    "views": excluded.views,
                    "reach": excluded.reach,
                    "likes": excluded.likes,
                    "comments": excluded.comments,
                    "shares": excluded.shares,
                    "saves": excluded.saves,
                    "profile_visits": func.greatest(
                        excluded.profile_visits, ContentStatsDaily.profile_visits
                    ),
                    # API qiymat bermasa, qo'lda kiritilgani saqlanib qoladi.
                    "avg_watch_time_ms": func.coalesce(
                        excluded.avg_watch_time_ms, ContentStatsDaily.avg_watch_time_ms
                    ),
                    "total_watch_time_ms": func.coalesce(
                        excluded.total_watch_time_ms, ContentStatsDaily.total_watch_time_ms
                    ),
                    "skip_rate": func.coalesce(excluded.skip_rate, ContentStatsDaily.skip_rate),
                    "retention_3s": func.coalesce(
                        excluded.retention_3s, ContentStatsDaily.retention_3s
                    ),
                },
            )
        )
        count += 1
    await session.flush()
    return count


# --- Shablon bo'limlari ---

from platform_core.services import template_data  # noqa: E402


class _ScriptRow(template_data.Row):
    title: str
    kind: str = "other"
    structure: dict[str, str]


class _AutoreplyRow(template_data.Row):
    keyword: str
    match: str = "contains"
    scope: str = "both"
    channels: list[str]
    reply_text: dict[str, str]
    questions: list[dict[str, Any]] = []  # noqa: RUF012
    task_minutes: int = 5


@template_data.section("content_scripts", _ScriptRow)
async def _seed_scripts(session: AsyncSession, tenant_id: UUID, rows: list[_ScriptRow]) -> int:
    return await template_data.insert_missing(
        session, ContentScript, tenant_id, [r.model_dump() for r in rows], key="title"
    )


@template_data.section("keyword_autoreplies", _AutoreplyRow)
async def _seed_autoreplies(
    session: AsyncSession, tenant_id: UUID, rows: list[_AutoreplyRow]
) -> int:
    return await template_data.insert_missing(
        session, KeywordAutoreply, tenant_id, [r.model_dump() for r in rows], key="keyword"
    )
