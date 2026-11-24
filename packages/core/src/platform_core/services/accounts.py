"""Umumiy shaxslar (`accounts`). Tenantdan tashqari qidiruv faqat aniq kalit bilan."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.db.session import set_scope
from platform_core.errors import NotFound, ValidationFailed
from platform_core.models import Account
from platform_core.security.passwords import hash_password

_PHONE = re.compile(r"^\+[1-9][0-9]{6,14}$")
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
        if not _PHONE.match(value):
            raise ValidationFailed("validation.phone")
        return cls("phone", value)

    @classmethod
    def from_login(cls, login: str) -> AccountLookup:
        """Login maydoni: email yoki telefon."""
        return cls.email(login) if "@" in login else cls.phone(login)


async def find_account(session: AsyncSession, lookup: AccountLookup) -> Account | None:
    """Chaqiruvchi avval `app.login_lookup = lookup.key` o'rnatgan bo'lishi kerak."""
    if lookup.kind == "tg":
        condition = Account.telegram_id == int(lookup.value)
    elif lookup.kind == "email":
        condition = Account.email == lookup.value
    else:
        condition = Account.phone == lookup.value
    return (await session.execute(select(Account).where(condition))).scalar_one_or_none()


async def find_or_create_account(
    session: AsyncSession,
    lookup: AccountLookup,
    *,
    full_name: str,
    locale: str = "uz",
    password: str | None = None,
) -> tuple[Account, bool]:
    """Aniq kalit bo'yicha topadi yoki yaratadi. (shaxs, yangi_yaratildimi) qaytaradi."""
    await set_scope(session, login_lookup=lookup.key)
    try:
        account = await find_account(session, lookup)
        if account is not None:
            return account, False
        account = Account(
            telegram_id=int(lookup.value) if lookup.kind == "tg" else None,
            email=lookup.value if lookup.kind == "email" else None,
            phone=lookup.value if lookup.kind == "phone" else None,
            full_name=full_name,
            locale=locale,
            password_hash=hash_password(password) if password else None,
        )
        session.add(account)
        await session.flush()
        return account, True
    finally:
        await set_scope(session, login_lookup=None)


async def get_own_account(session: AsyncSession, account_id: UUID) -> Account:
    account = await session.get(Account, account_id)
    if account is None:
        raise NotFound()
    return account
