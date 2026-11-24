"""Telegram Mini App `initData` imzosini tekshirish (CLAUDE.md 4.2).

https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
"""

from __future__ import annotations

import hashlib
import hmac
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from urllib.parse import parse_qsl

from platform_core.errors import AuthError


@dataclass(frozen=True, slots=True)
class TelegramUser:
    id: int
    first_name: str
    last_name: str | None
    username: str | None
    language_code: str | None

    @property
    def full_name(self) -> str:
        return " ".join(part for part in (self.first_name, self.last_name) if part) or str(self.id)


def sign_init_data(fields: dict[str, str], bot_token: str) -> str:
    """Berilgan maydonlar uchun `hash` hisoblaydi (tekshirishda va testlarda ishlatiladi)."""
    check_string = "\n".join(f"{key}={fields[key]}" for key in sorted(fields))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    return hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()


def verify_init_data(
    init_data: str, bot_token: str, *, max_age_seconds: int, now: datetime | None = None
) -> TelegramUser:
    error = AuthError("auth.invalid_telegram_data")
    if not bot_token:
        raise AuthError("auth.telegram_not_configured")
    try:
        fields = dict(parse_qsl(init_data, keep_blank_values=True, strict_parsing=True))
    except ValueError as exc:
        raise error from exc

    received = fields.pop("hash", "")
    if not received or not hmac.compare_digest(sign_init_data(fields, bot_token), received):
        raise error

    try:
        auth_date = datetime.fromtimestamp(int(fields["auth_date"]), UTC)
        user = json.loads(fields["user"])
        telegram_user = TelegramUser(
            id=int(user["id"]),
            first_name=str(user.get("first_name") or ""),
            last_name=user.get("last_name") or None,
            username=user.get("username") or None,
            language_code=user.get("language_code") or None,
        )
    except (KeyError, ValueError, TypeError) as exc:
        raise error from exc

    age = ((now or datetime.now(UTC)) - auth_date).total_seconds()
    if age > max_age_seconds or age < -60:
        raise error
    return telegram_user
