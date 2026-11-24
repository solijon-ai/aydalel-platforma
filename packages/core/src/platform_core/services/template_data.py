"""Shablon ma'lumotini tenantga qo'llash: bosqichlar, birliklar, narx turlari, qoidalar...

Shablonda (`template.yaml`) `seed:` bo'limi bor, har bir kalit — modul ro'yxatga olgan bo'lim:

    seed:
      units: [{code: m2, name: {uz: m², ru: м², en: m²}, kind: area}]
      pipelines: [...]

Qo'llash idempotent: kodi bor yozuv qayta yaratilmaydi, tenant o'zgartirgani saqlanadi.
Yangi modul o'z bo'limini `@section("nomi", RowModel)` bilan qo'shadi.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.models import Tenant

Applier = Callable[[AsyncSession, UUID, list[Any]], Awaitable[int]]
_SECTIONS: dict[str, tuple[type[BaseModel], Applier]] = {}


class Row(BaseModel):
    model_config = ConfigDict(extra="forbid")


def section(name: str, row_model: type[BaseModel]) -> Callable[[Applier], Applier]:
    def register(fn: Applier) -> Applier:
        if name in _SECTIONS:
            raise ValueError(f"shablon bo'limi takrorlandi: {name}")
        _SECTIONS[name] = (row_model, fn)
        return fn

    return register


def known_sections() -> set[str]:
    _load_modules()
    return set(_SECTIONS)


def validate_seed(seed: dict[str, list[dict[str, Any]]]) -> None:
    """Shablon bo'limlarini tekshiradi (CI'da har bir shablon uchun)."""
    _load_modules()
    for name, rows in seed.items():
        if name not in _SECTIONS:
            raise ValueError(f"noma'lum shablon bo'limi: {name}")
        model, _ = _SECTIONS[name]
        for row in rows:
            model.model_validate(row)


def _load_modules() -> None:
    import platform_core.domain  # noqa: F401 - barcha modullar bo'limlarini ro'yxatga oladi


async def insert_missing(
    session: AsyncSession,
    model: type[Any],
    tenant_id: UUID,
    rows: Iterable[dict[str, Any]],
    *,
    key: str = "code",
    scope: dict[str, Any] | None = None,
) -> int:
    """Kalit (`code`) bo'yicha yo'q yozuvlarni qo'shadi. Qo'shilganlar soni."""
    conditions = [model.tenant_id == tenant_id, model.deleted_at.is_(None)]
    for column, value in (scope or {}).items():
        conditions.append(getattr(model, column) == value)
    existing = set((await session.scalars(select(getattr(model, key)).where(*conditions))).all())
    added = 0
    for row in rows:
        if row[key] in existing:
            continue
        session.add(model(tenant_id=tenant_id, **(scope or {}), **row))
        existing.add(row[key])
        added += 1
    await session.flush()
    return added


async def apply(
    session: AsyncSession,
    tenant_id: UUID,
    *,
    settings: dict[str, Any],
    seed: dict[str, list[dict[str, Any]]],
) -> dict[str, int]:
    _load_modules()
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        raise LookupError(tenant_id)
    tenant.settings = {**settings, **(tenant.settings or {})}
    counts: dict[str, int] = {}
    for name, rows in seed.items():
        if name not in _SECTIONS:
            raise ValueError(f"noma'lum shablon bo'limi: {name}")
        model, fn = _SECTIONS[name]
        counts[name] = await fn(session, tenant_id, [model.model_validate(r) for r in rows])
    await session.flush()
    return counts
