"""Xodimlar boti (bitta umumiy bot, tenant a'zolikdan aniqlanadi — CLAUDE.md 11).

Bu modul faqat mantiq: Telegram yangilanishi → javoblar ro'yxati (`BotReply`). Yuborish
ulagich orqali (connectors/telegram). Imkoniyatlar:

- /start — Mini App tugmasi va kompaniyalar ro'yxati; ulanmagan odamga "Raqamni yuborish" tugmasi:
  Telegram tasdiqlagan o'z raqami xodimga yozilgan raqamga mos kelsa, Telegram hisobga ulanadi;
- /app — faqat Mini App tugmasi (bot menyusidagi tugma ham shu ilovani ochadi);
- /tasks — bugungi va muddati o'tgan vazifalar (har bir kompaniya bo'yicha);
- xabarnomalar (vazifa, SLA, tasdiq so'rovi) — tasdiq uchun "Tasdiqlash / Rad etish" tugmalari.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from platform_core.db.session import db_context
from platform_core.errors import AppError, ValidationFailed
from platform_core.i18n import SUPPORTED, translate
from platform_core.models import Account, Membership, Tenant
from platform_core.models.crm import Approval, Notification, Task
from platform_core.rbac import Principal, load_principal
from platform_core.services import approvals, notifications
from platform_core.services.accounts import (
    TELEGRAM_LINK_PREFIX,
    AccountLookup,
    find_account,
    get_own_account,
    link_telegram,
    parse_telegram_link_token,
)

# Bot menyusidagi buyruqlar (Telegram `setMyCommands`): buyruq → tavsif kaliti (i18n).
STAFF_COMMANDS: tuple[tuple[str, str], ...] = (
    ("start", "bot.cmd_start"),
    ("app", "bot.cmd_app"),
    ("tasks", "bot.cmd_tasks"),
)


@dataclass(frozen=True, slots=True)
class BotButton:
    text: str
    callback_data: str | None = None
    url: str | None = None
    web_app_url: str | None = None


@dataclass(slots=True)
class BotReply:
    chat_id: int
    text: str
    buttons: list[list[BotButton]] = field(default_factory=list)
    edit_message_id: int | None = None
    answer_callback_id: str | None = None
    # Pastki klaviatura: "o'z raqamini yuborish" tugmasi (Telegram raqamni o'zi tasdiqlaydi)
    contact_button: str | None = None
    remove_keyboard: bool = False


async def _account(telegram_id: int, engine: AsyncEngine | None) -> Account | None:
    async with db_context(login_lookup=f"tg:{telegram_id}", engine=engine) as session:
        account: Account | None = await session.scalar(
            select(Account).where(Account.telegram_id == telegram_id, Account.status == "active")
        )
        return account


async def _memberships(
    account: Account, engine: AsyncEngine | None
) -> list[tuple[Membership, Tenant]]:
    async with db_context(account_id=account.id, engine=engine) as session:
        rows = await session.execute(
            select(Membership, Tenant)
            .join(Tenant, Tenant.id == Membership.tenant_id)
            .where(
                Membership.account_id == account.id,
                Membership.status == "active",
                Membership.deleted_at.is_(None),
                Tenant.status == "active",
            )
            .order_by(Tenant.name)
        )
        return [(m, t) for m, t in rows]


def _lang(account: Account) -> str:
    return account.locale or "uz"


def _sender_lang(sender: dict[str, Any]) -> str:
    code = str(sender.get("language_code") or "")[:2]
    return code if code in SUPPORTED else "uz"


def _welcome(
    chat_id: int,
    account: Account,
    memberships: list[tuple[Membership, Tenant]],
    tma_url: str | None,
) -> BotReply:
    lang = _lang(account)
    buttons = [[BotButton(translate("bot.open_app", lang), web_app_url=tma_url)]] if tma_url else []
    companies = "\n".join(f"• {t.name} — {m.display_name}" for m, t in memberships) or "—"
    return BotReply(
        chat_id,
        translate("bot.welcome", lang, {"name": account.full_name, "companies": companies}),
        buttons,
    )


async def handle_update(
    update: dict[str, Any], *, tma_url: str | None = None, engine: AsyncEngine | None = None
) -> list[BotReply]:
    if "callback_query" in update:
        return await _handle_callback(update["callback_query"], engine)
    message = update.get("message") or {}
    sender = message.get("from") or {}
    chat = message.get("chat") or {}
    text = str(message.get("text") or "").strip()
    if not sender.get("id") or chat.get("type") != "private":
        return []
    chat_id = int(chat["id"])
    if message.get("contact"):
        return await _link_by_phone(chat_id, message["contact"], sender, tma_url, engine)
    parts = text.split()
    if len(parts) == 2 and parts[0] == "/start" and parts[1].startswith(TELEGRAM_LINK_PREFIX):
        notice = await _link(parts[1], int(sender["id"]), sender.get("language_code"), engine)
        if notice is not None:
            return [BotReply(chat_id, notice)]
    account = await _account(int(sender["id"]), engine)
    if account is None:
        lang = _sender_lang(sender)
        return [
            BotReply(
                chat_id,
                translate("bot.not_registered", lang),
                contact_button=translate("bot.share_phone", lang),
            )
        ]
    lang = _lang(account)
    memberships = await _memberships(account, engine)
    command = text.split()[0].split("@")[0].lower() if text else ""
    if command == "/tasks":
        return [await _tasks_reply(chat_id, account, memberships, lang, engine)]
    if command == "/app" and tma_url:
        button = BotButton(translate("bot.open_app", lang), web_app_url=tma_url)
        return [BotReply(chat_id, translate("bot.app_hint", lang), [[button]])]
    return [_welcome(chat_id, account, memberships, tma_url)]


async def _link_by_phone(
    chat_id: int,
    contact: dict[str, Any],
    sender: dict[str, Any],
    tma_url: str | None,
    engine: AsyncEngine | None,
) -> list[BotReply]:
    """Xodim "Raqamni yuborish" tugmasini bosdi: raqam xodimga yozilgan bo'lsa — Telegram ulanadi.

    Faqat o'z raqami qabul qilinadi: tugma orqali yuborilgan kontaktda `user_id` yuboruvchiniki
    (boshqa odamning kontaktini ulashib birovning hisobiga kirib bo'lmaydi). Hisobga boshqa
    Telegram ulangan bo'lsa almashtirilmaydi — buni faqat panel orqali o'zi qila oladi.
    """
    lang = _sender_lang(sender)
    telegram_id = int(sender["id"])
    share = translate("bot.share_phone", lang)
    if int(contact.get("user_id") or 0) != telegram_id:
        return [BotReply(chat_id, translate("bot.phone_not_own", lang), contact_button=share)]
    raw = str(contact.get("phone_number") or "").strip()
    try:
        lookup = AccountLookup.phone(raw if raw.startswith("+") else f"+{raw}")
    except ValidationFailed:
        return [BotReply(chat_id, translate("bot.phone_unknown", lang), remove_keyboard=True)]
    async with db_context(login_lookup=lookup.key, engine=engine) as session:
        account = await find_account(session, lookup)
    memberships = await _memberships(account, engine) if account else []
    if account is None or account.status != "active" or not memberships:
        return [BotReply(chat_id, translate("bot.phone_unknown", lang), remove_keyboard=True)]
    if account.telegram_id is not None and account.telegram_id != telegram_id:
        return [
            BotReply(chat_id, translate("bot.phone_other_telegram", lang), remove_keyboard=True)
        ]
    async with db_context(account_id=account.id, engine=engine) as session:
        result = await link_telegram(session, account.id, telegram_id)
        if result == "taken":
            return [BotReply(chat_id, translate("bot.link_taken", lang), remove_keyboard=True)]
        if result == "linked":
            await _record_link_event(session, account.id)
        # Telegram kontaktdagi raqam yuboruvchiniki ekanini kafolatlaydi: raqam ham tasdiqlandi
        own = await get_own_account(session, account.id)
        now = datetime.now(UTC)
        own.phone_verified_at = own.phone_verified_at or now
        own.telegram_verified_at = own.telegram_verified_at or now
    return [
        BotReply(chat_id, translate("bot.phone_linked", _lang(account)), remove_keyboard=True),
        _welcome(chat_id, account, memberships, tma_url),
    ]


async def _link(
    token: str, telegram_id: int, language: str | None, engine: AsyncEngine | None
) -> str | None:
    """Panelda olingan havola. None — muvaffaqiyatli (keyin odatdagi salom ko'rsatiladi)."""
    lang = language if language in SUPPORTED else "uz"
    account_id = parse_telegram_link_token(token)
    if account_id is None:
        return translate("bot.link_invalid", lang)
    async with db_context(account_id=account_id, engine=engine) as session:
        result = await link_telegram(session, account_id, telegram_id)
        if result == "taken":
            return translate("bot.link_taken", lang)
        if result == "linked":
            await _record_link_event(session, account_id)
    return None


async def _record_link_event(session: AsyncSession, account_id: UUID) -> None:
    from platform_core.services.auth import record_event

    await record_event(session, f"account:{account_id}", "telegram_linked", account_id)


async def _tasks_reply(
    chat_id: int,
    account: Account,
    memberships: list[tuple[Membership, Tenant]],
    lang: str,
    engine: AsyncEngine | None,
) -> BotReply:
    lines: list[str] = []
    for membership, tenant in memberships:
        tz = ZoneInfo(tenant.timezone)
        end_of_day = datetime.combine(datetime.now(tz).date(), time(23, 59), tz)
        async with db_context(tenant_id=tenant.id, account_id=account.id, engine=engine) as session:
            tasks = (
                await session.scalars(
                    select(Task)
                    .where(
                        Task.tenant_id == tenant.id,
                        Task.assignee_id == membership.id,
                        Task.status == "open",
                        Task.deleted_at.is_(None),
                        Task.due_at <= end_of_day,
                    )
                    .order_by(Task.due_at)
                    .limit(15)
                )
            ).all()
        if not tasks:
            continue
        lines.append(f"<b>{_escape(tenant.name)}</b>")
        now = datetime.now(UTC)
        for task in tasks:
            mark = "⏰" if task.due_at and task.due_at < now else "•"
            when = task.due_at.astimezone(tz).strftime("%H:%M") if task.due_at else ""
            lines.append(f"{mark} {when} {_escape(task.title)}")
    text = "\n".join(lines) if lines else translate("bot.no_tasks", lang)
    return BotReply(chat_id, translate("bot.tasks_header", lang) + "\n" + text)


def _escape(value: str) -> str:
    return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


# Tugma ishlovchilari: prefiks → (sessiya, xodim, obyekt ID, "y"/"n") → natija kaliti yoki None
# (obyekt shu kompaniyada yo'q). Modullar o'zinikini qo'shadi (radar: "td").
CallbackHandler = Callable[[AsyncSession, Principal, UUID, str], Awaitable[str | None]]
CALLBACKS: dict[str, CallbackHandler] = {}
# Xabarnoma turi → tugmalar: (prefiks, "ha" kaliti, "yo'q" kaliti).
BUTTONS: dict[str, tuple[str, str, str]] = {
    "approval.requested": ("ap", "bot.approve", "bot.reject"),
}


async def _approval_callback(
    session: AsyncSession, principal: Principal, object_id: UUID, verdict: str
) -> str | None:
    exists = await session.scalar(
        select(Approval.id).where(
            Approval.tenant_id == principal.tenant_id, Approval.id == object_id
        )
    )
    if exists is None:
        return None
    await approvals.decide(session, principal, object_id, approve=verdict == "y", note="Telegram")
    return "bot.approval_done_yes" if verdict == "y" else "bot.approval_done_no"


CALLBACKS["ap"] = _approval_callback


async def _handle_callback(callback: dict[str, Any], engine: AsyncEngine | None) -> list[BotReply]:
    data = str(callback.get("data") or "")
    sender = callback.get("from") or {}
    message = callback.get("message") or {}
    chat_id = int((message.get("chat") or {}).get("id") or sender.get("id") or 0)
    callback_id = str(callback.get("id") or "")
    prefix, raw_id, verdict = [*data.split(":"), "", ""][:3]
    handler = CALLBACKS.get(prefix)
    if handler is None or not sender.get("id"):
        return [BotReply(chat_id, "", answer_callback_id=callback_id)]
    try:
        object_id = UUID(raw_id)
    except ValueError:
        return [BotReply(chat_id, "", answer_callback_id=callback_id)]
    account = await _account(int(sender["id"]), engine)
    if account is None:
        return [BotReply(chat_id, "", answer_callback_id=callback_id)]
    lang = _lang(account)
    for membership, tenant in await _memberships(account, engine):
        key: str | None = None
        async with db_context(tenant_id=tenant.id, account_id=account.id, engine=engine) as session:
            principal = await load_principal(
                session,
                tenant_id=tenant.id,
                account_id=account.id,
                membership_id=membership.id,
                session_id=None,
            )
            try:
                key = await handler(session, principal, object_id, verdict)
            except AppError as exc:
                key = exc.code
        if key is None:
            continue
        return [
            BotReply(
                chat_id,
                translate(key, lang),
                edit_message_id=message.get("message_id"),
                answer_callback_id=callback_id,
            )
        ]
    return [BotReply(chat_id, translate("error.not_found", lang), answer_callback_id=callback_id)]


async def notification_reply(
    session: Any, notification: Notification, *, tma_url: str | None = None
) -> BotReply | None:
    """Xabarnomani Telegram xabariga aylantiradi (xodimning Telegram ID'si bo'lsa)."""
    row = (
        await session.execute(
            select(Account.telegram_id, Account.locale)
            .join(Membership, Membership.account_id == Account.id)
            .where(
                Membership.id == notification.membership_id,
                Membership.tenant_id == notification.tenant_id,
                Membership.status == "active",
            )
        )
    ).one_or_none()
    if row is None or row.telegram_id is None:
        return None
    lang = row.locale or "uz"
    text = notifications.render(notification, lang)
    buttons: list[list[BotButton]] = []
    if notification.kind in BUTTONS and notification.link:
        prefix, yes_key, no_key = BUTTONS[notification.kind]
        object_id = notification.link.rsplit("/", 1)[-1]
        buttons.append(
            [
                BotButton(translate(yes_key, lang), callback_data=f"{prefix}:{object_id}:y"),
                BotButton(translate(no_key, lang), callback_data=f"{prefix}:{object_id}:n"),
            ]
        )
    if tma_url and notification.link:
        buttons.append(
            [BotButton(translate("bot.open", lang), web_app_url=f"{tma_url}#{notification.link}")]
        )
    return BotReply(int(row.telegram_id), _escape(text), buttons)


def due_soon(hours: int = 1) -> datetime:
    return datetime.now(UTC) + timedelta(hours=hours)
