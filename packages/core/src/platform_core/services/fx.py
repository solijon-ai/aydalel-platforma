"""Valyuta kurslari (CLAUDE.md 6, 7.5): CBU har kuni, kerak bo'lsa qo'lda.

Kurs = 1 birlik necha so'm. Har qanday ikki valyuta orasidagi o'girish so'm orqali.
Hisobotlarda o'girish shu kundagi kurs bo'yicha, kurs sanasi saqlanadi.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict, ValidationFailed
from platform_core.models.finance import FxRate
from platform_core.money import q2
from platform_core.rbac import Principal
from platform_core.schemas.finance import FxRateIn

LOCAL = "UZS"
# Qo'lda kiritilmagan (rasmiy, avtomatik) kurs manbalari: panel/API orqali o'zgartirilmaydi.
OFFICIAL_SOURCES = frozenset({"cbu"})


async def _manual_only(
    session: AsyncSession, principal: Principal, data: dict[str, Any], obj: FxRate | None
) -> dict[str, Any]:
    """Foydalanuvchi faqat qo'lda kurs kiritadi/tahrirlaydi. CBU kursi sinxronlashdan keladi:
    uni tahrirlash rad etiladi, yangi yozuv esa doim "qo'lda" deb belgilanadi."""
    if obj is not None and obj.source in OFFICIAL_SOURCES:
        raise Conflict("finance.fx_rate_official", details={"source": obj.source})
    data = dict(data)
    if obj is None:
        data["source"] = "manual"
    else:
        data.pop("source", None)
    return data


async def _no_official_delete(session: AsyncSession, principal: Principal, obj: FxRate) -> None:
    if obj.source in OFFICIAL_SOURCES:
        raise Conflict("finance.fx_rate_official", details={"source": obj.source})


FX_RATES = resources.register(
    resources.ResourceSpec(
        key="fx-rates",
        reference=True,
        object_type="fx_rate",
        model=FxRate,
        fields=FxRateIn,
        read="finance.read",
        manage="finance.manage",
        tag="finance",
        filters=("currency", "source"),
        ranges=("day",),
        immutable=("currency", "day"),
        before_save=_manual_only,
        before_delete=_no_official_delete,
        description="Valyuta kurslari. CBU kurslari avtomatik keladi va o'zgartirilmaydi.",
    )
)


async def rate_on(
    session: AsyncSession, tenant_id: UUID, currency: str, day: date
) -> tuple[Decimal, date]:
    """`day` kuni yoki undan oldingi eng yaqin kurs. So'm uchun — 1."""
    if currency == LOCAL:
        return Decimal(1), day
    row = (
        await session.execute(
            select(FxRate.rate, FxRate.day)
            .where(
                FxRate.tenant_id == tenant_id,
                FxRate.currency == currency,
                FxRate.day <= day,
                FxRate.deleted_at.is_(None),
            )
            .order_by(FxRate.day.desc())
            .limit(1)
        )
    ).one_or_none()
    if row is None:
        raise ValidationFailed(
            "finance.no_fx_rate", details={"currency": currency, "day": str(day)}
        )
    return Decimal(row.rate), row.day


async def convert(
    session: AsyncSession, tenant_id: UUID, amount: Decimal, source: str, target: str, day: date
) -> tuple[Decimal, Decimal, date]:
    """→ (summa, kurs [source→target], kurs sanasi)."""
    if source == target:
        return q2(amount), Decimal(1), day
    source_rate, source_day = await rate_on(session, tenant_id, source, day)
    target_rate, target_day = await rate_on(session, tenant_id, target, day)
    rate = (source_rate / target_rate).quantize(Decimal("0.000001"))
    return q2(amount * source_rate / target_rate), rate, min(source_day, target_day)


async def store_rates(
    session: AsyncSession, tenant_id: UUID, rates: Iterable[tuple[str, date, Decimal]], source: str
) -> int:
    count = 0
    for currency, day, rate in rates:
        statement = insert(FxRate).values(
            tenant_id=tenant_id, currency=currency, day=day, rate=rate, source=source
        )
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=["tenant_id", "currency", "day"],
                index_where=FxRate.deleted_at.is_(None),
                set_={"rate": statement.excluded.rate, "source": statement.excluded.source},
                where=FxRate.source != "manual",
            )
        )
        count += 1
    await session.flush()
    return count
