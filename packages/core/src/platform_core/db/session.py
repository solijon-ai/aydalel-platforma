"""Bazaga ulanish va tenant konteksti.

Har bir tranzaksiya boshida `app.tenant_id` / `app.account_id` o'rnatiladi; RLS policy'lar
shularga qaraydi. Qiymat `SET LOCAL` kabi faqat shu tranzaksiya ichida amal qiladi, shuning
uchun ulanishlar hovuzida boshqa so'rovga "oqib o'tmaydi".
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from functools import lru_cache
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from platform_core.config import get_settings

_GUCS = {
    "tenant_id": "app.tenant_id",
    "account_id": "app.account_id",
    "login_lookup": "app.login_lookup",
}


def create_engine(url: str, *, pooled: bool = True) -> AsyncEngine:
    if pooled:
        return create_async_engine(url, pool_size=10, max_overflow=10, pool_pre_ping=True)
    return create_async_engine(url, poolclass=NullPool)


@lru_cache
def default_engine() -> AsyncEngine:
    settings = get_settings()
    return create_engine(settings.database_url, pooled=settings.env != "test")


async def set_scope(session: AsyncSession, **values: UUID | str | None) -> None:
    """Joriy tranzaksiya uchun RLS kontekstini o'rnatadi (None — tozalaydi).

    Hammasi bitta so'rovda: har bir API so'rovi shu bilan boshlanadi, alohida so'rovlar esa bazaga
    ortiqcha borib-kelish (round trip) qo'shardi.
    """
    if not values:
        return
    calls = ", ".join(f"set_config(:n{i}, :v{i}, true)" for i in range(len(values)))
    params: dict[str, str] = {}
    for i, (key, value) in enumerate(values.items()):
        params[f"n{i}"] = _GUCS[key]
        params[f"v{i}"] = "" if value is None else str(value)
    # Qiymatlar faqat bog'langan parametrlar (:v0...), matnga qo'shilmaydi
    await session.execute(text(f"SELECT {calls}"), params)


@asynccontextmanager
async def db_context(
    *,
    tenant_id: UUID | None = None,
    account_id: UUID | None = None,
    login_lookup: str | None = None,
    engine: AsyncEngine | None = None,
) -> AsyncIterator[AsyncSession]:
    """Bitta tranzaksiya: muvaffaqiyatda commit, xatoda rollback."""
    async with (
        AsyncSession(engine or default_engine(), expire_on_commit=False) as session,
        session.begin(),
    ):
        await set_scope(
            session, tenant_id=tenant_id, account_id=account_id, login_lookup=login_lookup
        )
        yield session
