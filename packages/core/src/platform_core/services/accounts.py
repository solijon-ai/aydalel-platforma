"""Umumiy shaxslar (`accounts`). Tenantdan tashqari qidiruv faqat aniq kalit bilan."""

from __future__ import annotations

import hashlib
import hmac
import re
import time
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.config import get_settings
from platform_core.db.session import set_scope
from platform_core.errors import Conflict, NotFound, ValidationFailed
from platform_core.models import Account, Membership
from platform_core.security.passwords import hash_password

_PHONE = re.compile(r"^\+[1-9][0-9]{6,14}$")
# O'zbekiston raqami: +998 va aniq 9 raqam (ortiqcha yoki yetishmagan raqam — xato)
_PHONE_UZ = re.compile(r"^\+998[0-9]{9}$")
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@dataclass(frozen=True, slots=True)
class AccountLookup:
    """Shaxsni topish kaliti. `key` RLS policy'dagi `app.login_lookup` bilan solishtiriladi."""

    kind: Literal["tg", "email", "phone"]
    value: str

    @property
    def key(self) -> str:
        return f"{self.kind}:{self.value}"

    @classmethod
    def telegram(cls, telegram_id: int) -> AccountLookup:
        return cls("tg", str(int(telegram_id)))

    @classmethod
    def email(cls, email: str) -> AccountLookup:
        value = email.strip().lower()
        if not _EMAIL.match(value):
            raise ValidationFailed("validation.email")
        return cls("email", value)

    @classmethod
    def phone(cls, phone: str) -> AccountLookup:
        value = re.sub(r"[\s\-()]", "", phone)
        if not _PHONE.match(value) or (value.startswith("+998") and not _PHONE_UZ.match(value)):
            raise ValidationFailed("validation.phone")
        return cls("phone", value)

    @classmethod
    def from_login(cls, login: str) -> AccountLookup:
        """Login maydoni: email yoki telefon."""
        return cls.email(login) if "@" in login else cls.phone(login)


PASSWORD_PROVEN = "proven"  # noqa: S105 - parol emas, uning kelib chiqishi belgisi


def tenant_password_origin(tenant_id: UUID) -> str:
    """Kompaniya admini o'rnatgan (yoki shu kompaniya sessiyasida almashtirilgan) parol."""
    return f"tenant:{tenant_id}"


def password_allows_tenant(account: Account, tenant_id: UUID) -> bool:
    """Parol bilan shu kompaniyaga kirish mumkinmi (`Account.password_origin` izohiga qarang)."""
    origin = account.password_origin
    return origin in (None, PASSWORD_PROVEN) or origin == tenant_password_origin(tenant_id)


async def find_account(session: AsyncSession, lookup: AccountLookup) -> Account | None:
    """Chaqiruvchi avval `app.login_lookup = lookup.key` o'rnatgan bo'lishi kerak."""
    if lookup.kind == "tg":
        condition = Account.telegram_id == int(lookup.value)
    elif lookup.kind == "email":
        condition = Account.email == lookup.value
    else:
        condition = Account.phone == lookup.value
    return (await session.execute(select(Account).where(condition))).scalar_one_or_none()


def _is_verified(account: Account, lookup: AccountLookup) -> bool:
    if lookup.kind == "tg":
        return account.telegram_verified_at is not None
    if lookup.kind == "phone":
        return account.phone_verified_at is not None
    return False  # email tasdiqlanmaydi — faqat telefon yoki Telegram bilan birga


def mark_telegram_verified(account: Account) -> None:
    if account.telegram_verified_at is None:
        account.telegram_verified_at = datetime.now(UTC)


async def find_or_create_account(
    session: AsyncSession,
    lookup: AccountLookup | Sequence[AccountLookup],
    *,
    full_name: str,
    locale: str = "uz",
    password: str | None = None,
    password_origin: str | None = None,
    attach_to_tenant: UUID | None = None,
) -> tuple[Account, bool]:
    """Aniq kalit(lar) bo'yicha topadi yoki yaratadi. (shaxs, yangi_yaratildimi) qaytaradi.

    Bir nechta kalit (Telegram ID, email, telefon) berilsa — hammasi bitta shaxsniki bo'lishi shart:
    - hech biri topilmasa, yangi shaxs barcha kalitlar bilan yaratiladi;
    - topilgan shaxsda kiritilgan kalitlarning hammasi bo'lishi kerak. Mavjud shaxsga kalit
      qo'shilmaydi (u boshqa kompaniyada ham bo'lishi mumkin — Telegram'ni o'zi ulaydi);
    - kalitlar turli shaxslarga tegishli bo'lsa — rad etiladi;
    - `attach_to_tenant` berilsa va topilgan shaxs bu kompaniyada hali bo'lmagan bo'lsa — kalitlardan
      kamida bittasi (Telegram ID yoki telefon) shaxsning o'zi tomonidan tasdiqlangan bo'lishi shart.
    """
    lookups = list(dict.fromkeys([lookup] if isinstance(lookup, AccountLookup) else lookup))
    if not lookups:
        raise ValidationFailed("members.contact_required")
    found: list[Account | None] = []
    try:
        for item in lookups:
            await set_scope(session, login_lookup=item.key)
            found.append(await find_account(session, item))
        accounts = {account.id: account for account in found if account is not None}
        if len(accounts) > 1:
            raise Conflict("members.identity_conflict")
        if accounts:
            if None in found:
                raise Conflict("members.identity_mismatch")
            account = next(iter(accounts.values()))
            # Mavjud shaxs (boshqa kompaniya qo'shgan bo'lishi mumkin) faqat o'zi tasdiqlagan kalit
            # bo'yicha biriktiriladi. Aks holda bir kompaniya admini birovning raqami/emaili bilan
            # oldindan hisob ochib, keyin shu odamni qo'shgan boshqa kompaniyaga kirib olardi.
            if (
                attach_to_tenant is not None
                and not any(_is_verified(account, item) for item in lookups)
                and not await _is_member_of(session, account.id, attach_to_tenant)
            ):
                raise Conflict("members.identity_unverified")
            return account, False
        values = {item.kind: item.value for item in lookups}
        # RLS: yangi qator joriy kalitga mos (u ham shu qatorda) — WITH CHECK o'tadi
        account = Account(
            telegram_id=int(values["tg"]) if "tg" in values else None,
            email=values.get("email"),
            phone=values.get("phone"),
            full_name=full_name,
            locale=locale,
            password_hash=hash_password(password) if password else None,
            password_origin=(password_origin or PASSWORD_PROVEN) if password else None,
        )
        session.add(account)
        await session.flush()
        return account, True
    finally:
        await set_scope(session, login_lookup=None)


async def _is_member_of(session: AsyncSession, account_id: UUID, tenant_id: UUID) -> bool:
    """Shaxs shu kompaniyada (faol yoki avval o'chirilgan) xodim bo'lganmi."""
    found = await session.scalar(
        select(Membership.id)
        .where(Membership.tenant_id == tenant_id, Membership.account_id == account_id)
        .limit(1)
    )
    return found is not None


async def get_own_account(session: AsyncSession, account_id: UUID) -> Account:
    account = await session.get(Account, account_id)
    if account is None:
        raise NotFound()
    return account


# --- Telegram'ni mavjud shaxsga ulash ---
# Email/telefon bilan qo'shilgan xodim Mini App'ga kirishi uchun Telegram ID kerak. Uni admin
# qo'lda yozmaydi (shaxs bir nechta kompaniyada bo'lishi mumkin): foydalanuvchi o'zi panelda
# bir martalik havola oladi va xodimlar botida ochadi — bot yuboruvchining Telegram ID sini
# shu shaxsga bog'laydi. Havola imzolangan, 15 daqiqa amal qiladi, bazada saqlanmaydi.

TELEGRAM_LINK_TTL_SECONDS = 15 * 60
TELEGRAM_LINK_PREFIX = "link_"


def _link_signature(payload: str) -> str:
    secret = get_settings().jwt_secret.get_secret_value().encode()
    return hmac.new(secret, f"tglink:{payload}".encode(), hashlib.sha256).hexdigest()[:16]


def telegram_link_token(account_id: UUID, *, now: float | None = None) -> tuple[str, int]:
    """`/start` parametri (Telegram cheklovi: 64 belgi, [A-Za-z0-9_-]) va amal qilish muddati."""
    expires = int(now if now is not None else time.time()) + TELEGRAM_LINK_TTL_SECONDS
    payload = f"{account_id.hex}{expires:x}"
    return f"{TELEGRAM_LINK_PREFIX}{payload}{_link_signature(payload)}", expires


def parse_telegram_link_token(token: str, *, now: float | None = None) -> UUID | None:
    if not token.startswith(TELEGRAM_LINK_PREFIX):
        return None
    body = token[len(TELEGRAM_LINK_PREFIX) :]
    payload, signature = body[:-16], body[-16:]
    if len(payload) < 33 or not hmac.compare_digest(signature, _link_signature(payload)):
        return None
    try:
        account_id = UUID(hex=payload[:32])
        expires = int(payload[32:], 16)
    except ValueError:
        return None
    if expires < int(now if now is not None else time.time()):
        return None
    return account_id


async def link_telegram(
    session: AsyncSession, account_id: UUID, telegram_id: int
) -> Literal["linked", "already", "taken"]:
    """Sessiya `app.account_id = account_id` bilan ochilgan bo'lishi kerak (account_self policy)."""
    await set_scope(session, login_lookup=f"tg:{int(telegram_id)}")
    try:
        owner = await session.scalar(select(Account).where(Account.telegram_id == int(telegram_id)))
    finally:
        await set_scope(session, login_lookup=None)
    if owner is not None and owner.id != account_id:
        return "taken"
    account = await get_own_account(session, account_id)
    if owner is not None:
        # Admin yozib qo'ygan Telegram ID — endi egasining o'zi tasdiqladi
        account.telegram_verified_at = account.telegram_verified_at or datetime.now(UTC)
        await session.flush()
        return "already"
    account.telegram_id = int(telegram_id)
    # Bot yuboruvchining o'zi — Telegram shu shaxsniki
    account.telegram_verified_at = datetime.now(UTC)
    await session.flush()
    return "linked"
