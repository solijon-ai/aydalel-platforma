"""Telegram Bot API: xabar yuborish, webhook, kiruvchi yangilanishni umumiy formatga aylantirish.

Webhook so'rovi `X-Telegram-Bot-Api-Secret-Token` sarlavhasi bilan tekshiriladi: qiymat
bot tokenidan HMAC bilan hosil qilinadi va hech qayerda saqlanmaydi.
"""

from __future__ import annotations

import hashlib
import hmac
from datetime import UTC, datetime
from typing import Any

from platform_connectors import http
from platform_core.schemas.inbox import InboundMessage
from platform_core.services.staff_bot import BotButton, BotReply

API = "https://api.telegram.org"
PROVIDER = "telegram"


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
    ) -> int:
        payload: dict[str, Any] = {"chat_id": chat_id, "text": text[:4096]}
        if html:
            payload["parse_mode"] = "HTML"
        markup = _markup(buttons or [])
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
        await self.send_message(reply.chat_id, reply.text, buttons=reply.buttons)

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
