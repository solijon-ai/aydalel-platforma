"""Platforma sozlamalari (super admin): umumiy AI kaliti va xodimlar boti.

Avval bu qiymatlar faqat `.env`da turardi — almashtirish uchun serverga kirish kerak edi.
Endi platforma admini ularni panel orqali kiritadi:

- sir bazada envelope encryption bilan saqlanadi (CLAUDE.md 4.3); qiymat API javobiga,
  logga va auditga chiqmaydi — faqat "kiritilgan/kiritilmagan" holati ko'rinadi;
- bazada bo'lmasa `.env`dagi qiymat ishlatiladi (eski o'rnatishlar buzilmaydi);
- shifrni ochib bo'lmasa (master kalit almashgan, qator buzilgan) qiymat BO'SH hisoblanadi —
  `.env`ga qaytmaydi: yopiq holatda ishdan chiqadi.

Platforma admini faqat serverda tayinlanadi (`cli platform-admin`), 2FA majburiy.
"""

from __future__ import annotations

import logging
import re
import time
from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.config import get_settings
from platform_core.db.session import db_context
from platform_core.errors import PermissionDenied, ValidationFailed
from platform_core.models import Account
from platform_core.models.platform import PlatformAdmin, PlatformSetting
from platform_core.rbac import Principal
from platform_core.security import crypto
from platform_core.services import audit

logger = logging.getLogger(__name__)

Key = Literal["llm_api_key", "staff_bot_token", "staff_bot_username"]
Source = Literal["panel", "env", "none"]

# Panel orqali kiritiladigan sirlar va ularning ko'rinishi (qiymat serverga yetmasdan oldin
# ham tekshiriladi: chalkash qiymat — masalan parol yoki havola — saqlanib qolmasin).
SECRET_KEYS: dict[str, re.Pattern[str]] = {
    "llm_api_key": re.compile(r"^[A-Za-z0-9_\-]{20,300}$"),
    "staff_bot_token": re.compile(r"^\d{5,15}:[A-Za-z0-9_\-]{30,60}$"),
}
# Sir bo'lmagan, tizim o'zi to'ldiradigan qiymatlar (bot nomi Telegram'dan olinadi).
PLAIN_KEYS = frozenset({"staff_bot_username"})

_TTL_SECONDS = 30.0
_cache: dict[str, tuple[float, str]] = {}


def invalidate() -> None:
    """Keshni tozalaydi (yozishdan keyin; testlarda)."""
    _cache.clear()


def _env_value(key: str) -> str:
    settings = get_settings()
    if key == "llm_api_key":
        return settings.llm_api_key.get_secret_value()
    if key == "staff_bot_token":
        return settings.staff_bot_token.get_secret_value()
    return settings.staff_bot_username


def staff_webhook_url() -> str | None:
    """Xodimlar boti webhooki manzili (`PUBLIC_API_URL` sozlanmagan bo'lsa — None)."""
    base = get_settings().public_api_url.rstrip("/")
    return f"{base}/api/v1/webhooks/staff-bot" if base else None


def _context(key: str) -> str:
    return f"platform:{key}"


def _decode(row: PlatformSetting) -> str:
    if row.ciphertext is None:
        return row.value or ""
    try:
        return crypto.decrypt(row.ciphertext, context=_context(row.key))
    except crypto.DecryptionError:
        logger.error("platforma sozlamasi ochilmadi", extra={"key": row.key})
        return ""


async def _load(session: AsyncSession, key: str) -> str:
    row = await session.get(PlatformSetting, key)
    return _decode(row) if row is not None else _env_value(key)


async def get(key: Key, *, session: AsyncSession | None = None) -> str:
    """Joriy qiymat: panel → `.env` → bo'sh. Qisqa muddat keshlanadi (har so'rovda bazaga bormaydi).

    Fon vazifasida `session` beriladi (worker har vazifa uchun o'z ulanishini ochadi).
    """
    now = time.monotonic()
    hit = _cache.get(key)
    if hit is not None and now - hit[0] < _TTL_SECONDS:
        return hit[1]
    if session is not None:
        value = await _load(session, key)
    else:
        async with db_context() as own:
            value = await _load(own, key)
    _cache[key] = (now, value)
    return value


async def is_admin(session: AsyncSession, account_id: UUID) -> bool:
    """Sessiya `app.account_id = account_id` bilan ochilgan bo'lishi kerak (o'z qatori ko'rinadi)."""
    found = await session.scalar(
        select(PlatformAdmin.account_id).where(PlatformAdmin.account_id == account_id)
    )
    return found is not None


async def require_admin(session: AsyncSession, principal: Principal) -> None:
    """Platforma admini + yoqilgan 2FA. Aks holda 403 (urinish auditga yoziladi)."""
    account = await session.get(Account, principal.account_id)
    if (
        account is None
        or account.totp_enabled_at is None
        or not await is_admin(session, principal.account_id)
    ):
        raise PermissionDenied("platform.admin_required")


@dataclass(frozen=True)
class SettingStatus:
    key: str
    source: Source
    is_set: bool
    updated_at: datetime | None
    # Faqat sir bo'lmagan qiymat qaytariladi (bot nomi); sirlar uchun doim None.
    value: str | None


async def statuses(session: AsyncSession) -> list[SettingStatus]:
    rows = {r.key: r for r in (await session.scalars(select(PlatformSetting))).all()}
    out: list[SettingStatus] = []
    for key in (*SECRET_KEYS, *sorted(PLAIN_KEYS)):
        row = rows.get(key)
        current = _decode(row) if row is not None else _env_value(key)
        source: Source = "none" if not current else ("panel" if row is not None else "env")
        out.append(
            SettingStatus(
                key=key,
                source=source,
                is_set=bool(current),
                updated_at=row.updated_at if row is not None and current else None,
                value=current if key in PLAIN_KEYS and current else None,
            )
        )
    return out


async def _upsert(
    session: AsyncSession, key: str, *, value: str | None, ciphertext: str | None, by: UUID
) -> None:
    row = await session.get(PlatformSetting, key)
    if row is None:
        session.add(PlatformSetting(key=key, value=value, ciphertext=ciphertext, updated_by=by))
    else:
        row.value, row.ciphertext, row.updated_by = value, ciphertext, by
    await session.flush()


def check_secret(key: str, value: str) -> str:
    """Qiymat ko'rinishini tekshiradi va tozalangan qiymatni qaytaradi (saqlamaydi)."""
    pattern = SECRET_KEYS.get(key)
    if pattern is None:
        raise ValidationFailed("platform.unknown_key")
    value = value.strip()
    if not pattern.fullmatch(value):
        raise ValidationFailed(f"platform.bad_{key}")
    return value


async def put_secret(session: AsyncSession, principal: Principal, key: str, value: str) -> None:
    """Sirni saqlaydi (almashtiradi). Auditga faqat kalit nomi tushadi, qiymat emas."""
    await require_admin(session, principal)
    value = check_secret(key, value)
    await _upsert(
        session,
        key,
        value=None,
        ciphertext=crypto.encrypt(value, context=_context(key)),
        by=principal.account_id,
    )
    await _audit(session, principal, "platform.setting_updated", key)
    invalidate()


async def put_plain(session: AsyncSession, principal: Principal, key: str, value: str) -> None:
    """Tizim to'ldiradigan ochiq qiymat (bot nomi) — foydalanuvchi kiritmasidan emas."""
    await require_admin(session, principal)
    if key not in PLAIN_KEYS:
        raise ValidationFailed("platform.unknown_key")
    await _upsert(session, key, value=value, ciphertext=None, by=principal.account_id)
    invalidate()


async def clear(session: AsyncSession, principal: Principal, key: str) -> None:
    """Paneldagi qiymatni olib tashlaydi — `.env`dagisi (bo'lsa) qayta ishlay boshlaydi."""
    await require_admin(session, principal)
    if key not in SECRET_KEYS:
        raise ValidationFailed("platform.unknown_key")
    keys = [key, "staff_bot_username"] if key == "staff_bot_token" else [key]
    await session.execute(delete(PlatformSetting).where(PlatformSetting.key.in_(keys)))
    await session.flush()
    await _audit(session, principal, "platform.setting_cleared", key)
    invalidate()


async def _audit(session: AsyncSession, principal: Principal, action: str, key: str) -> None:
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action=action,
        object_type="platform_setting",
        object_id=key,
        new={"key": key},
    )
