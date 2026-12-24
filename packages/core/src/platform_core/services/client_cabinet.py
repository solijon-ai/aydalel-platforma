"""Mijoz kabineti mijozlar botida (client_bot, CLAUDE.md 7.18, rol: `client`).

Buyruqlar va tugmalar:
- /orders — buyurtmalar: bitim bosqichi va yetkazish holati;
- /docs — hujjatlar: narx taklifi va invoys PDF (vaqtli imzolangan havola);
- /debt — qarz qoldig'i va to'lov muddatlari;
- /repeat — oxirgi buyurtmani takrorlash: tasdiqdan keyin menejerga xuddi shu pozitsiyalar bilan
  yangi bitim va vazifa;
- /manager — menejer bilan bog'lanish: menejerga vazifa (takrorlanmaydi).

Mijoz Telegram ID'si bo'yicha aniqlanadi (`contact_identities`, shu bot kanali turi). Qat'iy
doira: mijoz faqat o'z kartasi va o'z kompaniyasi bitimlari/hujjatlarini ko'radi — har bir so'rov
(tugmadagi ID ham) shu doira sharti bilan bajariladi, soxta ID boshqa mijozni ochmaydi.
Mijoz matni — ma'lumot, buyruq emas: faqat aniq buyruq/tugma kodlari taniladi, qolgan matn
odatdagidek yagona xabarlar oynasiga tushadi. Matn HTML'da ekranlanadi.
"""

from __future__ import annotations

import hashlib
import html
import secrets as pysecrets
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.formatting import doc_lang, fmt_date, fmt_number
from platform_core.i18n import localized, translate
from platform_core.models import Membership, Tenant
from platform_core.models.ai import StoredFile
from platform_core.models.crm import Contact, ContactIdentity, Deal, DealItem, PipelineStage
from platform_core.models.finance import Delivery, Invoice, Quote
from platform_core.models.inbox import Channel
from platform_core.services import (
    attribution,
    audit,
    deals,
    documents,
    files,
    finance,
    settings,
    tasks,
)
from platform_core.services.staff_bot import BotButton, BotReply

PREFIX = "cc:"
COMMANDS = {
    "/menu": "menu",
    "/cabinet": "menu",
    "/orders": "orders",
    "/docs": "docs",
    "/debt": "debt",
    "/repeat": "repeat",
    "/manager": "manager",
    # "Mening hovlim" (loyiha va smeta) — Mini App tugmasi; bazada yo'q mijozga ham ochiq.
    "/project": "yard",
}
# Bot "/" menyusi (Telegram `setMyCommands`): buyruq → tavsif kaliti (i18n). /start — salom.
MENU_COMMANDS: tuple[tuple[str, str], ...] = (
    ("start", "client_bot.cmd_start"),
    ("menu", "client_bot.cmd_menu"),
    ("orders", "client_bot.cmd_orders"),
    ("docs", "client_bot.cmd_docs"),
    ("debt", "client_bot.cmd_debt"),
    ("manager", "client_bot.cmd_manager"),
)
YARD_COMMAND = ("project", "client_bot.cmd_project")
DOC_PURPOSE = "client_document"
_DOC_TTL = 3600
_REPEAT_TAG = "repeat_order"
_LANGS = ("uz", "ru", "en")


def _e(value: Any) -> str:
    return html.escape(str(value), quote=False)


def _command(update: dict[str, Any]) -> str | None:
    """Kabinet amali yoki None (oddiy xabar — yagona oynaga). Faqat aniq kodlar."""
    callback = update.get("callback_query")
    if isinstance(callback, dict):
        data = str(callback.get("data") or "")
        return data if data.startswith(PREFIX) else None
    message = update.get("message")
    if not isinstance(message, dict):
        return None
    text = str(message.get("text") or "").strip()
    if not text.startswith("/"):
        return None
    word = text.split()[0].split("@")[0].lower()
    return word if word in COMMANDS else None


def is_cabinet_update(update: dict[str, Any]) -> bool:
    return _command(update) is not None


async def identify(
    session: AsyncSession, tenant_id: UUID, channel_kind: str, telegram_id: str
) -> Contact | None:
    """Bot foydalanuvchisi → mijoz kartasi (faqat shu tenantda, o'chirilmagan/birlashtirilmagan)."""
    contact: Contact | None = await session.scalar(
        select(Contact)
        .join(ContactIdentity, ContactIdentity.contact_id == Contact.id)
        .where(
            ContactIdentity.tenant_id == tenant_id,
            Contact.tenant_id == tenant_id,
            ContactIdentity.channel == channel_kind,
            ContactIdentity.external_id == telegram_id,
            ContactIdentity.deleted_at.is_(None),
            Contact.deleted_at.is_(None),
            Contact.merged_into_id.is_(None),
        )
    )
    return contact


def deal_scope(contact: Contact) -> ColumnElement[bool]:
    """Mijozning o'z bitimlari: o'zi yoki u ishlaydigan kompaniya bitimlari."""
    own = Deal.contact_id == contact.id
    condition = or_(own, Deal.company_id == contact.company_id) if contact.company_id else own
    return and_(Deal.tenant_id == contact.tenant_id, Deal.deleted_at.is_(None), condition)


def _scoped_deal_ids(contact: Contact) -> Any:
    return select(Deal.id).where(deal_scope(contact))


def quote_scope(contact: Contact) -> ColumnElement[bool]:
    return and_(
        Quote.tenant_id == contact.tenant_id,
        Quote.deleted_at.is_(None),
        Quote.status != "draft",
        or_(Quote.contact_id == contact.id, Quote.deal_id.in_(_scoped_deal_ids(contact))),
    )


def invoice_scope(contact: Contact) -> ColumnElement[bool]:
    owners = [Invoice.contact_id == contact.id, Invoice.deal_id.in_(_scoped_deal_ids(contact))]
    if contact.company_id:
        owners.append(Invoice.company_id == contact.company_id)
    return and_(
        Invoice.tenant_id == contact.tenant_id,
        Invoice.deleted_at.is_(None),
        Invoice.status.not_in(("draft", "canceled")),
        or_(*owners),
    )


def _yard_row(lang: str, yard_url: str | None) -> list[list[BotButton]]:
    if not yard_url:
        return []
    return [[BotButton(translate("client_bot.btn_yard", lang), web_app_url=yard_url)]]


def _menu(lang: str, yard_url: str | None = None) -> list[list[BotButton]]:
    def b(action: str) -> BotButton:
        return BotButton(translate(f"client_bot.btn_{action}", lang), callback_data=PREFIX + action)

    return [
        *_yard_row(lang, yard_url),
        [b("orders"), b("docs")],
        [b("debt"), b("repeat")],
        [b("manager")],
    ]


async def _yard_url(
    session: AsyncSession,
    tenant_id: UUID,
    channel: Channel,
    lang: str,
    site: attribution.SiteStart | None = None,
) -> str | None:
    """«Mening hovlim» Mini App manzili — modul yoqilgan va sayt manzili sozlangan bo'lsa."""
    from platform_core.services import yard

    if not await yard.is_enabled(session, tenant_id):
        return None
    if site is not None:  # botga saytdan kelgan: so'rov manbasi — sayt (qaysi sahifa)
        return yard.app_url(
            lang, channel.id, source="site", medium="telegram_bot", campaign=site.page
        )
    return yard.app_url(lang, channel.id)


def start_payload(update: dict[str, Any]) -> str | None:
    """Shaxsiy chatdagi `/start [parametr]` → parametr ("" — parametrsiz); boshqa xabar → None."""
    message = update.get("message")
    if not isinstance(message, dict) or (message.get("chat") or {}).get("type") != "private":
        return None
    parts = str(message.get("text") or "").strip().split(maxsplit=1)
    if not parts or parts[0].split("@")[0].lower() != "/start":
        return None
    return parts[1][:64] if len(parts) == 2 else ""


async def start_reply(
    session: AsyncSession, tenant_id: UUID, channel: Channel, update: dict[str, Any]
) -> list[BotReply]:
    """`/start` ga darhol javob: salom va «Mening hovlim» tugmasi (xabar yagona oynaga ham tushadi).

    Xaridi bor mijozga — kabinet menyusi. Saytdan kelgan bo'lsa (`site-<sahifa>`), loyiha manbasi
    "sayt" bo'lib yoziladi.
    """
    payload = start_payload(update)
    message = update.get("message") or {}
    sender = message.get("from") or {}
    if payload is None or not sender.get("id") or sender.get("is_bot"):
        return []
    chat_id = int((message.get("chat") or {}).get("id") or sender["id"])
    tenant = await session.get(Tenant, tenant_id)
    contact = await identify(session, tenant_id, channel.kind, str(sender["id"]))
    lang = _lang_for(contact, sender, tenant)
    yard_url = await _yard_url(
        session, tenant_id, channel, lang, attribution.parse_site_start(payload)
    )
    text = translate("client_bot.welcome", lang, {"company": _e(tenant.name if tenant else "")})
    # Xaridi bor mijoz (yutilgan bitim) — kabinet menyusi; yangi so'rov (ochiq bitim) — loyiha tugmasi.
    bought = (
        select(Deal.id).where(deal_scope(contact), Deal.stage_kind == "won").limit(1)
        if contact is not None
        else None
    )
    customer = bought is not None and (await session.scalar(bought)) is not None
    if customer:
        return [BotReply(chat_id, text, _menu(lang, yard_url))]
    return [BotReply(chat_id, text, _yard_row(lang, yard_url))]


def _lang_for(contact: Contact | None, sender: dict[str, Any], tenant: Tenant | None) -> str:
    for candidate in (
        contact.language if contact else None,
        str(sender.get("language_code") or "")[:2],
        tenant.default_language if tenant else None,
    ):
        if candidate in _LANGS:
            return candidate
    return "uz"


async def handle_update(
    session: AsyncSession, tenant_id: UUID, channel: Channel, update: dict[str, Any]
) -> list[BotReply]:
    command = _command(update)
    if command is None:
        return []
    callback = update.get("callback_query") or None
    message = update.get("message") or (callback or {}).get("message") or {}
    sender = (callback or {}).get("from") or message.get("from") or {}
    chat = message.get("chat") or {}
    if not sender.get("id") or sender.get("is_bot") or chat.get("type", "private") != "private":
        return []
    chat_id = int(chat.get("id") or sender["id"])
    answer = str(callback["id"]) if callback and callback.get("id") else None
    tenant = await session.get(Tenant, tenant_id)
    contact = await identify(session, tenant_id, channel.kind, str(sender["id"]))
    lang = _lang_for(contact, sender, tenant)
    action = COMMANDS.get(command) or command.removeprefix(PREFIX)
    name, _, arg = action.partition(":")
    yard_url = await _yard_url(session, tenant_id, channel, lang)
    if name == "yard":
        if yard_url is None:
            return [
                BotReply(chat_id, translate("client_bot.yard_off", lang), answer_callback_id=answer)
            ]
        return [
            BotReply(
                chat_id,
                translate("client_bot.yard_intro", lang),
                _yard_row(lang, yard_url),
                answer_callback_id=answer,
            )
        ]
    if contact is None or tenant is None:
        return [
            BotReply(
                chat_id,
                translate("client_bot.unknown", lang),
                _yard_row(lang, yard_url),
                answer_callback_id=answer,
            )
        ]
    if name == "orders":
        text = await _orders(session, contact, lang)
    elif name == "docs":
        return [await _docs(session, contact, lang, chat_id, answer)]
    elif name == "doc":
        return [await _document(session, tenant, contact, lang, chat_id, answer, arg)]
    elif name == "debt":
        text = await _debt(session, tenant, contact, lang)
    elif name == "repeat":
        return [await _repeat_preview(session, contact, lang, chat_id, answer)]
    elif name == "rp":
        text = await _repeat(session, tenant, contact, lang, arg)
    elif name == "manager":
        text = await _call_manager(session, contact, lang)
    else:
        text = translate("client_bot.menu", lang, {"name": _e(contact.full_name)})
    return [BotReply(chat_id, text, _menu(lang, yard_url), answer_callback_id=answer)]


# --- Buyurtmalar ---


async def _orders(session: AsyncSession, contact: Contact, lang: str) -> str:
    rows = (
        await session.execute(
            select(Deal, PipelineStage.name)
            .join(PipelineStage, PipelineStage.id == Deal.stage_id)
            .where(deal_scope(contact), Deal.stage_kind != "lost")
            .order_by(Deal.id.desc())
            .limit(10)
        )
    ).all()
    if not rows:
        return translate("client_bot.no_orders", lang)
    ids = [deal.id for deal, _ in rows]
    latest: dict[UUID, Delivery] = {}
    for shipment in await session.scalars(
        select(Delivery)
        .where(
            Delivery.tenant_id == contact.tenant_id,
            Delivery.deal_id.in_(ids),
            Delivery.deleted_at.is_(None),
        )
        .order_by(Delivery.id)
    ):
        latest[shipment.deal_id] = shipment
    lines = [f"<b>{_e(translate('client_bot.orders_title', lang))}</b>"]
    for deal, stage_name in rows:
        line = (
            f"• {_e(deal.title)} — {_e(localized(stage_name, lang))}\n"
            f"  {fmt_number(deal.amount, lang)} {deal.currency}"
        )
        if deal.paid_amount:
            paid = translate(
                "client_bot.paid", lang, {"amount": fmt_number(deal.paid_amount, lang)}
            )
            line += f" ({_e(paid)})"
        delivery = latest.get(deal.id)
        if delivery is not None:
            status = translate(f"client_bot.delivery.{delivery.status}", lang)
            when = fmt_date(delivery.scheduled_on) if delivery.scheduled_on else ""
            line += "\n  🚚 " + _e(f"{status} {when}".strip())
        lines.append(line)
    return "\n".join(lines)


# --- Hujjatlar ---


async def _docs(
    session: AsyncSession, contact: Contact, lang: str, chat_id: int, answer: str | None
) -> BotReply:
    quotes = (
        await session.scalars(
            select(Quote).where(quote_scope(contact)).order_by(Quote.id.desc()).limit(5)
        )
    ).all()
    invoices = (
        await session.scalars(
            select(Invoice).where(invoice_scope(contact)).order_by(Invoice.id.desc()).limit(5)
        )
    ).all()
    if not quotes and not invoices:
        return BotReply(
            chat_id, translate("client_bot.no_docs", lang), _menu(lang), answer_callback_id=answer
        )
    buttons = [
        [
            BotButton(
                translate("client_bot.quote_button", lang, {"number": q.number}),
                callback_data=f"{PREFIX}doc:q:{q.id}",
            )
        ]
        for q in quotes
    ] + [
        [
            BotButton(
                translate("client_bot.invoice_button", lang, {"number": i.number}),
                callback_data=f"{PREFIX}doc:i:{i.id}",
            )
        ]
        for i in invoices
    ]
    return BotReply(
        chat_id, translate("client_bot.docs_title", lang), buttons, answer_callback_id=answer
    )


def _parse_doc(arg: str) -> tuple[str, UUID] | None:
    kind, _, raw = arg.partition(":")
    if kind not in {"q", "i"}:
        return None
    try:
        return kind, UUID(raw)
    except ValueError:
        return None


async def _document(
    session: AsyncSession,
    tenant: Tenant,
    contact: Contact,
    lang: str,
    chat_id: int,
    answer: str | None,
    arg: str,
) -> BotReply:
    parsed = _parse_doc(arg)
    pdf_doc: documents.QuoteDoc | None = None
    updated_at: datetime | None = None
    filename = ""
    if parsed is not None and parsed[0] == "q":
        quote = await session.scalar(
            select(Quote).where(quote_scope(contact), Quote.id == parsed[1])
        )
        if quote is not None:
            pdf_doc, updated_at = await documents.build_quote_doc(session, quote), quote.updated_at
            filename = f"quote-{quote.number}.pdf"
    elif parsed is not None:
        invoice = await session.scalar(
            select(Invoice).where(invoice_scope(contact), Invoice.id == parsed[1])
        )
        if invoice is not None:
            pdf_doc = await _invoice_doc(session, tenant, contact, invoice)
            updated_at = invoice.updated_at
            filename = f"invoice-{invoice.number}.pdf"
    if pdf_doc is None or updated_at is None:
        # Boshqa mijozning hujjati yoki yo'q ID — farqi oshkor qilinmaydi.
        return BotReply(
            chat_id,
            translate("client_bot.doc_missing", lang),
            _menu(lang),
            answer_callback_id=answer,
        )
    safe = "".join(ch if ch.isalnum() or ch in "-_." else "-" for ch in filename)
    try:
        stored = await _stored_pdf(session, tenant.id, safe, pdf_doc, updated_at)
    except Exception:
        return BotReply(
            chat_id,
            translate("client_bot.doc_failed", lang),
            _menu(lang),
            answer_callback_id=answer,
        )
    await audit.record(
        session,
        tenant_id=tenant.id,
        action="client_bot.document_link",
        object_type="contact",
        object_id=contact.id,
        new={"file": safe},
    )
    url = files.signed_url(stored, ttl_seconds=_DOC_TTL)
    return BotReply(
        chat_id,
        translate("client_bot.doc_ready", lang),
        [[BotButton(translate("client_bot.download", lang), url=url)]],
        answer_callback_id=answer,
    )


async def _stored_pdf(
    session: AsyncSession,
    tenant_id: UUID,
    filename: str,
    doc: documents.QuoteDoc,
    updated_at: datetime,
) -> StoredFile:
    """Hujjat o'zgarmagan bo'lsa oldingi PDF qayta ishlatiladi (tugma bosilaverib ombor to'lmasin)."""
    existing: StoredFile | None = await session.scalar(
        select(StoredFile)
        .where(
            StoredFile.tenant_id == tenant_id,
            StoredFile.purpose == DOC_PURPOSE,
            StoredFile.filename == filename,
            StoredFile.created_at >= updated_at,
            StoredFile.deleted_at.is_(None),
        )
        .order_by(StoredFile.id.desc())
    )
    if existing is not None:
        return existing
    from platform_core import pdf

    content = pdf.quote_pdf(doc)
    key = f"tenants/{tenant_id}/client_docs/{pysecrets.token_hex(16)}.pdf"
    await files.storage().put(key, content, "application/pdf")
    stored = StoredFile(
        tenant_id=tenant_id,
        key=key,
        filename=filename,
        mime="application/pdf",
        size=len(content),
        sha256=hashlib.sha256(content).hexdigest(),
        purpose=DOC_PURPOSE,
        public=False,
    )
    session.add(stored)
    await session.flush()
    return stored


async def _invoice_doc(
    session: AsyncSession, tenant: Tenant, contact: Contact, invoice: Invoice
) -> documents.QuoteDoc:
    """Invoys — narx taklifi bilan bir xil PDF shakli (sarlavha va muddat yorlig'i boshqa)."""
    lang = doc_lang(contact.language or tenant.default_language)
    deal = await session.get(Deal, invoice.deal_id) if invoice.deal_id else None
    manager = await session.get(Membership, deal.owner_id) if deal and deal.owner_id else None
    site = (await settings.get_settings_for(session, tenant.id)).get("site") or {}

    def money(value: Any) -> str:
        return fmt_number(value, lang)

    lines = [
        documents.QuoteLine(
            n=n,
            description=str(i.get("description") or ""),
            quantity=f"{fmt_number(i.get('quantity'), lang, None)} {i.get('unit') or ''}".strip(),
            price=money(i.get("unit_price")),
            discount=money(0),
            total=money(i.get("total")),
        )
        for n, i in enumerate(invoice.items or [], start=1)
    ]
    labels = {key: translate(f"doc.{key}", lang) for key in documents._DOC_LABELS}
    labels["quote"] = translate("client_bot.invoice_title", lang)
    labels["valid_until"] = translate("client_bot.due_date", lang)
    return documents.QuoteDoc(
        lang=lang,
        number=invoice.number,
        company=tenant.name,
        contacts=documents._site_contacts(site, lang),
        client=contact.full_name,
        client_lines=[v for v in (contact.phone,) if v],
        manager=manager.display_name if manager else "—",
        date=fmt_date(invoice.issue_date),
        valid_until=fmt_date(invoice.due_date),
        currency=invoice.currency,
        lines=lines,
        subtotal=money(invoice.amount),
        discount=None,
        total=money(invoice.amount),
        offers=[],
        note=invoice.note or "",
        validity="",
        labels=labels,
    )


# --- Qarz ---


async def _debt(session: AsyncSession, tenant: Tenant, contact: Contact, lang: str) -> str:
    rows = await finance.debtors(session, tenant.id, contact_id=contact.id)
    invoices = (
        await session.scalars(
            select(Invoice)
            .where(invoice_scope(contact), Invoice.status.in_(("issued", "partially_paid")))
            .order_by(Invoice.due_date.asc().nulls_last())
            .limit(10)
        )
    ).all()
    if not rows and not invoices:
        return translate("client_bot.no_debt", lang)
    lines = [f"<b>{_e(translate('client_bot.debt_title', lang))}</b>"]
    for row in rows:
        lines.append(
            _e(
                translate(
                    "client_bot.debt_total",
                    lang,
                    {
                        "outstanding": fmt_number(row.outstanding_base, lang),
                        "overdue": fmt_number(row.overdue_base, lang),
                        "currency": tenant.base_currency,
                    },
                )
            )
        )
    for invoice in invoices:
        left = finance_remaining(invoice)
        lines.append(
            "• "
            + _e(
                translate(
                    "client_bot.debt_invoice",
                    lang,
                    {
                        "number": invoice.number,
                        "amount": fmt_number(left, lang),
                        "currency": invoice.currency,
                        "due": fmt_date(invoice.due_date) or "—",
                    },
                )
            )
        )
    return "\n".join(lines)


def finance_remaining(invoice: Invoice) -> Decimal:
    return documents.remaining(invoice)


# --- Takroriy buyurtma ---


async def _last_order(session: AsyncSession, contact: Contact) -> Deal | None:
    deal: Deal | None = (
        await session.scalars(
            select(Deal)
            .where(deal_scope(contact), Deal.stage_kind == "won")
            .order_by(Deal.won_at.desc().nulls_last(), Deal.id.desc())
            .limit(1)
        )
    ).first()
    return deal


async def _items(session: AsyncSession, deal: Deal) -> list[DealItem]:
    return list(
        (
            await session.scalars(
                select(DealItem)
                .where(
                    DealItem.tenant_id == deal.tenant_id,
                    DealItem.deal_id == deal.id,
                    DealItem.deleted_at.is_(None),
                )
                .order_by(DealItem.position, DealItem.id)
            )
        ).all()
    )


def _item_line(item: DealItem, lang: str) -> str:
    return f"• {_e(item.description or '—')} — {fmt_number(item.quantity, lang, None)} {_e(item.unit_code)}"


async def _repeat_preview(
    session: AsyncSession, contact: Contact, lang: str, chat_id: int, answer: str | None
) -> BotReply:
    deal = await _last_order(session, contact)
    items = await _items(session, deal) if deal else []
    if deal is None or not items:
        return BotReply(
            chat_id,
            translate("client_bot.no_last_order", lang),
            _menu(lang),
            answer_callback_id=answer,
        )
    text = "\n".join(
        [f"<b>{_e(translate('client_bot.repeat_preview', lang))}</b>"]
        + [_item_line(i, lang) for i in items]
    )
    return BotReply(
        chat_id,
        text,
        [
            [
                BotButton(
                    translate("client_bot.repeat_confirm", lang),
                    callback_data=f"{PREFIX}rp:{deal.id}",
                )
            ],
            [BotButton(translate("client_bot.btn_menu", lang), callback_data=f"{PREFIX}menu")],
        ],
        answer_callback_id=answer,
    )


async def _repeat(
    session: AsyncSession, tenant: Tenant, contact: Contact, lang: str, arg: str
) -> str:
    try:
        original_id = UUID(arg)
    except ValueError:
        return translate("client_bot.no_last_order", lang)
    original = await session.scalar(
        select(Deal).where(deal_scope(contact), Deal.id == original_id, Deal.stage_kind == "won")
    )
    if original is None:
        return translate("client_bot.no_last_order", lang)
    since = datetime.now(UTC) - timedelta(hours=24)
    recent = await session.scalar(
        select(Deal.id).where(
            deal_scope(contact),
            Deal.stage_kind == "open",
            Deal.tags.contains([_REPEAT_TAG]),
            Deal.created_at >= since,
        )
    )
    if recent is not None:
        return translate("client_bot.repeat_exists", lang)
    owner_id = original.owner_id or contact.owner_id
    deal = await deals.create_system_deal(
        session,
        tenant_id=tenant.id,
        title=translate(
            "client_bot.repeat_title", tenant.default_language, {"name": contact.full_name}
        ),
        contact=contact,
        source_id=original.source_id,
        owner_id=owner_id,
        market=original.market,
        extra={"tags": [_REPEAT_TAG]},
    )
    skipped: list[str] = []
    for item in await _items(session, original):
        added = (
            await deals.add_system_item(session, deal, item.product_id, item.quantity)
            if item.product_id
            else None
        )
        if added is None:
            skipped.append(f"{item.description or '—'} — {item.quantity} {item.unit_code}")
    description = translate(
        "client_bot.repeat_task_body", tenant.default_language, {"deal": original.title}
    )
    if skipped:
        description += "\n" + "\n".join(skipped)
    await tasks.create_auto_task(
        session,
        tenant_id=tenant.id,
        title=translate(
            "client_bot.repeat_task", tenant.default_language, {"name": contact.full_name}
        ),
        assignee_id=owner_id,
        due_at=datetime.now(UTC) + timedelta(minutes=30),
        priority="high",
        contact_id=contact.id,
        deal_id=deal.id,
        source="auto",
        rule_code="client_bot",
        dedupe_key=f"client_repeat:{deal.id}",
        description=description[:4000],
    )
    await audit.record(
        session,
        tenant_id=tenant.id,
        action="client_bot.repeat_order",
        object_type="deal",
        object_id=deal.id,
        new={"from_deal": str(original.id), "skipped": len(skipped)},
    )
    return translate("client_bot.repeat_done", lang)


# --- Menejer bilan bog'lanish ---


async def _call_manager(session: AsyncSession, contact: Contact, lang: str) -> str:
    deal = (
        await session.scalars(
            select(Deal)
            .where(deal_scope(contact), Deal.owner_id.is_not(None))
            .order_by(Deal.id.desc())
            .limit(1)
        )
    ).first()
    owner_id = contact.owner_id or (deal.owner_id if deal else None)
    manager = await session.get(Membership, owner_id) if owner_id else None
    tenant_lang = (await session.get(Tenant, contact.tenant_id)).default_language  # type: ignore[union-attr]
    # Ochiq vazifa bo'lsa yangisi yaratilmaydi (tugmani ko'p bosish menejerni ko'mib tashlamaydi).
    await tasks.create_auto_task(
        session,
        tenant_id=contact.tenant_id,
        title=translate("client_bot.callback_task", tenant_lang, {"name": contact.full_name}),
        assignee_id=owner_id,
        due_at=datetime.now(UTC) + timedelta(minutes=15),
        kind="call",
        priority="high",
        contact_id=contact.id,
        deal_id=deal.id if deal else None,
        source="auto",
        rule_code="client_bot",
        dedupe_key=f"client_callback:{contact.id}",
    )
    if manager is None:
        return translate("client_bot.manager_soon", lang)
    return translate("client_bot.manager", lang, {"name": _e(manager.display_name)})
