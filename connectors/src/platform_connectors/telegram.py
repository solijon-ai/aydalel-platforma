"""Telegram Bot API: xabar yuborish, webhook, kiruvchi yangilanishni umumiy formatga aylantirish.

Webhook so'rovi `X-Telegram-Bot-Api-Secret-Token` sarlavhasi bilan tekshiriladi: qiymat
bot tokenidan HMAC bilan hosil qilinadi va hech qayerda saqlanmaydi.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

from platform_connectors import http
from platform_core.i18n import DEFAULT, SUPPORTED, translate
from platform_core.schemas.inbox import InboundMessage
from platform_core.services.staff_bot import STAFF_COMMANDS, BotButton, BotReply

logger = logging.getLogger(__name__)

API = "https://api.telegram.org"
PROVIDER = "telegram"
# Telegram cheklovlari: menyu tugmasi matni va buyruq tavsifi uzunligi.
MENU_TEXT_MAX = 64
COMMAND_DESCRIPTION_MAX = 256
DESCRIPTION_MAX = 512  # bot profili: Start bosilishidan oldin ko'rinadigan matn
SHORT_DESCRIPTION_MAX = 120  # bot profili: "About" qatori


def webhook_secret(bot_token: str, scope: str) -> str:
    """Webhook maxfiy tokeni (Telegram talabiga mos: [A-Za-z0-9_-], 1..256)."""
    return hmac.new(bot_token.encode(), f"webhook:{scope}".encode(), hashlib.sha256).hexdigest()


def verify_webhook(bot_token: str, scope: str, header: str | None) -> bool:
    return bool(header) and hmac.compare_digest(webhook_secret(bot_token, scope), header or "")


def _markup(buttons: list[list[BotButton]]) -> dict[str, Any] | None:
    if not buttons:
        return None
    rows = []
    for row in buttons:
        items = []
        for button in row:
            item: dict[str, Any] = {"text": button.text}
            if button.web_app_url:
                item["web_app"] = {"url": button.web_app_url}
            elif button.url:
                item["url"] = button.url
            else:
                item["callback_data"] = button.callback_data or "noop"
            items.append(item)
        rows.append(items)
    return {"inline_keyboard": rows}


class TelegramBot:
    def __init__(self, token: str) -> None:
        self._token = token

    async def call(self, method: str, payload: dict[str, Any]) -> Any:
        response = await http.request(
            PROVIDER, "POST", f"{API}/bot{self._token}/{method}", json=payload
        )
        body = http.ensure_ok(PROVIDER, response)
        if not body.get("ok"):
            raise http.ConnectorError(PROVIDER, str(body.get("error_code", "not_ok")))
        return body.get("result")

    async def send_message(
        self,
        chat_id: int | str,
        text: str,
        *,
        buttons: list[list[BotButton]] | None = None,
        html: bool = True,
        contact_button: str | None = None,
        remove_keyboard: bool = False,
    ) -> int:
        payload: dict[str, Any] = {"chat_id": chat_id, "text": text[:4096]}
        if html:
            payload["parse_mode"] = "HTML"
        markup = _markup(buttons or [])
        if contact_button:
            # Pastki klaviatura: Telegram foydalanuvchining o'z raqamini tasdiqlab yuboradi
            markup = {
                "keyboard": [[{"text": contact_button, "request_contact": True}]],
                "resize_keyboard": True,
                "one_time_keyboard": True,
            }
        elif remove_keyboard:
            markup = {"remove_keyboard": True}
        if markup:
            payload["reply_markup"] = markup
        result = await self.call("sendMessage", payload)
        return int(result.get("message_id", 0)) if isinstance(result, dict) else 0

    async def send_document(
        self, chat_id: int | str, filename: str, content: bytes, *, caption: str = ""
    ) -> int:
        """Fayl (masalan, oylik PDF hisobot) — multipart orqali, havola tashqariga chiqmaydi."""
        response = await http.request(
            PROVIDER,
            "POST",
            f"{API}/bot{self._token}/sendDocument",
            data={"chat_id": str(chat_id), "caption": caption[:1024]},
            files={"document": (filename, content, "application/pdf")},
            timeout=60.0,
        )
        body = http.ensure_ok(PROVIDER, response)
        if not body.get("ok"):
            raise http.ConnectorError(PROVIDER, str(body.get("error_code", "not_ok")))
        result = body.get("result")
        return int(result.get("message_id", 0)) if isinstance(result, dict) else 0

    async def deliver(self, reply: BotReply) -> None:
        """`staff_bot` javobini yuboradi (yangi xabar yoki tahrir + callback javobi)."""
        if reply.answer_callback_id:
            await self.call("answerCallbackQuery", {"callback_query_id": reply.answer_callback_id})
        if not reply.text:
            return
        if reply.edit_message_id:
            payload: dict[str, Any] = {
                "chat_id": reply.chat_id,
                "message_id": reply.edit_message_id,
                "text": reply.text,
                "parse_mode": "HTML",
            }
            await self.call("editMessageText", payload)
            return
        await self.send_message(
            reply.chat_id,
            reply.text,
            buttons=reply.buttons,
            contact_button=reply.contact_button,
            remove_keyboard=reply.remove_keyboard,
        )

    async def set_webhook(self, url: str, secret_token: str) -> None:
        await self.call(
            "setWebhook",
            {
                "url": url,
                "secret_token": secret_token,
                "allowed_updates": ["message", "callback_query"],
                "drop_pending_updates": False,
            },
        )

    async def get_me(self) -> dict[str, Any]:
        result = await self.call("getMe", {})
        return result if isinstance(result, dict) else {}

    async def set_chat_menu_button(self, text: str, web_app_url: str) -> None:
        """Bot menyusi tugmasi (barcha suhbatlar uchun standart) — Mini App'ni ochadi."""
        await self.call(
            "setChatMenuButton",
            {
                "menu_button": {
                    "type": "web_app",
                    "text": text[:MENU_TEXT_MAX],
                    "web_app": {"url": web_app_url},
                }
            },
        )

    async def set_chat_menu_default(self) -> None:
        """Menyu tugmasini standart holatga (buyruqlar ro'yxati) qaytarish."""
        await self.call("setChatMenuButton", {"menu_button": {"type": "commands"}})

    async def set_my_description(self, text: str, *, language_code: str | None = None) -> None:
        """Bo'sh chatda (Start bosilishidan oldin) ko'rinadigan tavsif."""
        payload: dict[str, Any] = {"description": text[:DESCRIPTION_MAX]}
        if language_code:
            payload["language_code"] = language_code
        await self.call("setMyDescription", payload)

    async def set_my_short_description(
        self, text: str, *, language_code: str | None = None
    ) -> None:
        """Bot profilidagi qisqa tavsif ("About") va ulashilgan havola ostidagi matn."""
        payload: dict[str, Any] = {"short_description": text[:SHORT_DESCRIPTION_MAX]}
        if language_code:
            payload["language_code"] = language_code
        await self.call("setMyShortDescription", payload)

    async def set_my_commands(
        self, commands: list[tuple[str, str]], *, language_code: str | None = None
    ) -> None:
        """Buyruqlar ro'yxati ("/" menyusi). `language_code` bo'lmasa — standart ro'yxat."""
        payload: dict[str, Any] = {
            "commands": [
                {"command": name, "description": description[:COMMAND_DESCRIPTION_MAX]}
                for name, description in commands
            ]
        }
        if language_code:
            payload["language_code"] = language_code
        await self.call("setMyCommands", payload)


SetupState = Literal["set", "skipped", "failed"]


@dataclass(frozen=True, slots=True)
class StaffBotSetup:
    """Xodimlar botini sozlash natijasi (har qadam alohida: biri ishlamasa boshqasi davom etadi)."""

    webhook: SetupState
    menu_button: SetupState
    commands: SetupState
    profile: SetupState  # tavsif: "xodimlar uchun, mijozlar uchun emas"


@dataclass(frozen=True, slots=True)
class ClientBotSetup:
    """Mijozlar botini sozlash natijasi (webhookdan keyingi qulayliklar; har biri alohida)."""

    menu_button: SetupState
    commands: SetupState
    profile: SetupState


def _https(url: str) -> bool:
    return url.startswith("https://") and len(url) > len("https://")


async def configure_staff_bot(
    bot: TelegramBot,
    *,
    webhook_url: str | None,
    secret_token: str,
    tma_url: str | None,
) -> StaffBotSetup:
    """Webhook + Mini App menyu tugmasi + buyruqlar ro'yxati.

    Webhook asosiy qadam; menyu tugmasi va buyruqlar — qulaylik: ular rad etilsa ham webhook
    holati o'zgarmaydi va xato tashqariga chiqmaydi (faqat logga, tokensiz). Mini App manzili
    HTTPS bo'lmasa (Telegram talabi) menyu tugmasi qo'yilmaydi.
    """
    webhook: SetupState = "skipped"
    if webhook_url:
        try:
            await bot.set_webhook(webhook_url, secret_token)
            webhook = "set"
        except http.ConnectorError as exc:
            logger.warning("xodimlar boti webhooki o'rnatilmadi", extra={"error": exc.code})
            webhook = "failed"

    menu: SetupState = "skipped"
    if tma_url and _https(tma_url):
        try:
            await bot.set_chat_menu_button(translate("bot.open_app", DEFAULT), tma_url)
            menu = "set"
        except http.ConnectorError as exc:
            logger.warning("xodimlar boti menyu tugmasi o'rnatilmadi", extra={"error": exc.code})
            menu = "failed"

    commands = await _set_commands(bot, STAFF_COMMANDS, "xodimlar")
    # Ikki bot chalkashmasin: profilda "bu bot xodimlar uchun" deb yoziladi (mijoz adashib kirsa
    # Start bosmasdanoq ko'radi). Bot umumiy (hamma kompaniyalar uchun) — kompaniya nomi yo'q.
    profile = await _set_profile(
        bot,
        lambda lang: (translate("bot.description", lang), translate("bot.short_description", lang)),
        "xodimlar",
    )
    return StaffBotSetup(webhook=webhook, menu_button=menu, commands=commands, profile=profile)


async def configure_client_bot(
    bot: TelegramBot,
    *,
    company: str,
    lang: str,
    commands: Sequence[tuple[str, str]],
    menu_url: str | None = None,
) -> ClientBotSetup:
    """Mijozlar boti: menyu tugmasi, buyruqlar va profil tavsifi (kompaniya nomi bilan).

    `menu_url` — «Mening hovlim» Mini App (HTTPS bo'lsa menyu tugmasi uni ochadi, bo'lmasa menyu
    standart buyruqlar ro'yxatiga qaytariladi). Har qadam ixtiyoriy: rad etilsa ham bot ishlaydi.
    """
    menu: SetupState = "set"
    try:
        if menu_url and _https(menu_url):
            await bot.set_chat_menu_button(translate("client_bot.menu_yard", lang), menu_url)
        else:
            await bot.set_chat_menu_default()
    except http.ConnectorError as exc:
        logger.warning("mijozlar boti menyu tugmasi o'rnatilmadi", extra={"error": exc.code})
        menu = "failed"
    yard = any(name == "project" for name, _key in commands)

    def texts(language: str) -> tuple[str, str]:
        description = translate("client_bot.description", language, {"company": company})
        if yard:
            description += "\n\n" + translate("client_bot.description_yard", language)
        short = translate("client_bot.short_description", language, {"company": company})
        return description, short

    return ClientBotSetup(
        menu_button=menu,
        commands=await _set_commands(bot, commands, "mijozlar"),
        profile=await _set_profile(bot, texts, "mijozlar"),
    )


async def _set_commands(
    bot: TelegramBot, commands: Sequence[tuple[str, str]], who: str
) -> SetupState:
    """Buyruqlar ro'yxati: standart (asosiy til) va har til uchun (Telegram ilovasi tiliga qarab)."""
    for language in (None, *SUPPORTED):
        lang = language or DEFAULT
        try:
            await bot.set_my_commands(
                [(name, translate(key, lang)) for name, key in commands],
                language_code=language,
            )
        except http.ConnectorError as exc:
            logger.warning("%s boti buyruqlari o'rnatilmadi", who, extra={"error": exc.code})
            return "failed"
    return "set"


async def _set_profile(
    bot: TelegramBot, texts: Callable[[str], tuple[str, str]], who: str
) -> SetupState:
    """Profil tavsifi (to'liq va qisqa) — standart va har til uchun."""
    for language in (None, *SUPPORTED):
        description, short = texts(language or DEFAULT)
        try:
            await bot.set_my_description(description, language_code=language)
            await bot.set_my_short_description(short, language_code=language)
        except http.ConnectorError as exc:
            logger.warning("%s boti profili o'rnatilmadi", who, extra={"error": exc.code})
            return "failed"
    return "set"


def parse_update(update: dict[str, Any]) -> InboundMessage | None:
    """Mijozlar botiga kelgan shaxsiy xabar → `InboundMessage`. Guruh xabarlari e'tiborsiz."""
    message = update.get("message") or update.get("edited_message")
    if not isinstance(message, dict):
        return None
    chat = message.get("chat") or {}
    sender = message.get("from") or {}
    if chat.get("type") != "private" or not sender.get("id") or sender.get("is_bot"):
        return None
    text = str(message.get("text") or message.get("caption") or "")
    referral: dict[str, Any] = {}
    if text.startswith("/start"):
        parts = text.split(maxsplit=1)
        if len(parts) == 2:
            referral["start"] = parts[1][:64]
    contact = message.get("contact") or {}
    attachments: list[dict[str, Any]] = []
    for kind in ("photo", "document", "voice", "video"):
        if message.get(kind):
            media = message[kind][-1] if isinstance(message[kind], list) else message[kind]
            attachments.append({"type": kind, "file_id": media.get("file_id")})
    name = " ".join(p for p in (sender.get("first_name"), sender.get("last_name")) if p)
    return InboundMessage(
        thread_id=str(chat["id"]),
        sender_id=str(sender["id"]),
        sender_name=name or sender.get("username"),
        phone=contact.get("phone_number") if contact.get("user_id") == sender.get("id") else None,
        text=text,
        language=None,
        attachments=attachments,
        external_id=str(message.get("message_id")),
        sent_at=datetime.fromtimestamp(int(message.get("date", 0)), UTC)
        if message.get("date")
        else None,
        referral=referral,
    )
