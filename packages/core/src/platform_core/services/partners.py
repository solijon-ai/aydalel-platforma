"""Hamkorlar va keshbek, ball tizimi (CLAUDE.md 7.12).

Usta o'z kodini mijozga beradi → mijoz va sotuv ustaga bog'lanadi. Bitim yutilganda: ball
(sotilgan m² yoki summa uchun, sozlamada) va keshbek (daraja foizi) jurnalga yoziladi —
takrorlanmaydi (bitim × hamkor × tur bo'yicha noyob). Darajalar (Silver/Gold) va yillik
o'yin tenant sozlamasida. Usta partner_bot'da balans va reytingini ko'radi.
"""

from __future__ import annotations

import secrets as pysecrets
from decimal import ROUND_FLOOR, Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.analytics.metrics import BaseConverter
from platform_core.errors import Conflict, NotFound, PermissionDenied, ValidationFailed
from platform_core.models import OutboxEvent, Tenant
from platform_core.models.crm import Contact, Deal
from platform_core.models.finance import Expense, ExpenseCategory
from platform_core.models.marketing import CashbackLedger, LoyaltyPoints, Partner, PartnerReferral
from platform_core.money import ZERO, q2
from platform_core.rbac import Principal
from platform_core.schemas.marketing import PartnerIn, ReferralIn
from platform_core.services import audit, deals, fx, outbox, settings
from platform_core.timeutil import local_date, tenant_today, tenant_today_for

_PREFIX = {
    "master": "U",
    "designer": "D",
    "builder": "Q",
    "blogger": "B",
    "neighbor": "H",
    "other": "P",
}


async def _partner_defaults(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Partner | None
) -> dict[str, Any]:
    if existing is None:
        tenant = await session.get(Tenant, principal.tenant_id)
        data["currency"] = data.get("currency") or (tenant.base_currency if tenant else "UZS")
        if not data.get("code"):
            data["code"] = f"{_PREFIX.get(data['kind'], 'P')}{pysecrets.randbelow(900000) + 100000}"
        levels = (await settings.get_settings_for(session, principal.tenant_id))["partner_levels"]
        data["level"] = levels[0]["code"] if levels else None
    return data


PARTNERS = resources.register(
    resources.ResourceSpec(
        key="partners",
        object_type="partner",
        model=Partner,
        fields=PartnerIn,
        read="partners.read",
        manage="partners.manage",
        tag="partners",
        reference=True,
        search=("code", "business"),
        filters=("kind", "level", "active", "contact_id"),
        readonly={
            "level": str,
            "points_balance": int,
            "points_year": int,
            "cashback_balance": Decimal,
        },
        immutable=("contact_id", "code"),
        before_save=_partner_defaults,
    )
)


class _LedgerFields(BaseModel):
    pass


CASHBACK_LEDGER = resources.register(
    resources.ResourceSpec(
        key="cashback-ledger",
        object_type="cashback_entry",
        model=CashbackLedger,
        fields=_LedgerFields,
        read="partners.read",
        manage="partners.payout",
        tag="partners",
        reference=True,
        filters=("partner_id", "deal_id", "kind"),
        ranges=("created_at",),
        readonly={
            "partner_id": UUID,
            "deal_id": UUID,
            "kind": str,
            "amount": Decimal,
            "currency": str,
            "note": str,
        },
        creatable=False,
        updatable=False,
        deletable=False,
    )
)
POINTS_LEDGER = resources.register(
    resources.ResourceSpec(
        key="loyalty-points",
        object_type="points_entry",
        model=LoyaltyPoints,
        fields=_LedgerFields,
        read="partners.read",
        manage="partners.manage",
        tag="partners",
        reference=True,
        filters=("partner_id", "deal_id"),
        ranges=("created_at",),
        readonly={"partner_id": UUID, "deal_id": UUID, "points": int, "reason": str},
        creatable=False,
        updatable=False,
        deletable=False,
    )
)
REFERRALS = resources.register(
    resources.ResourceSpec(
        key="partner-referrals",
        object_type="partner_referral",
        model=PartnerReferral,
        fields=ReferralIn,
        read="partners.read",
        manage="partners.manage",
        tag="partners",
        filters=("partner_id", "direction", "contact_id"),
    )
)


async def find_by_code(session: AsyncSession, tenant_id: UUID, code: str) -> Partner | None:
    partner: Partner | None = await session.scalar(
        select(Partner).where(
            Partner.tenant_id == tenant_id,
            Partner.code == code.strip().upper(),
            Partner.active.is_(True),
            Partner.deleted_at.is_(None),
        )
    )
    return partner


async def attach_code(session: AsyncSession, contact: Contact, code: str | None) -> Partner | None:
    """Mijoz hamkor kodi bilan keldi: mijoz (va ochiq bitimi) ustaga bog'lanadi."""
    if not code:
        return None
    partner = await find_by_code(session, contact.tenant_id, code)
    if partner is None or partner.contact_id == contact.id:
        return None
    if contact.partner_id is None:
        contact.partner_id = partner.id
        await session.execute(
            update(Deal)
            .where(
                Deal.tenant_id == contact.tenant_id,
                Deal.contact_id == contact.id,
                Deal.stage_kind == "open",
                Deal.partner_id.is_(None),
            )
            .values(partner_id=partner.id)
        )
        await session.flush()
    return partner


def level_for(points: int, levels: list[dict[str, Any]]) -> dict[str, Any] | None:
    eligible = [lvl for lvl in levels if points >= int(lvl.get("min_points", 0))]
    return max(eligible, key=lambda lvl: int(lvl.get("min_points", 0))) if eligible else None


async def _accrue(session: AsyncSession, deal: Deal) -> None:
    partner = await session.get(Partner, deal.partner_id) if deal.partner_id else None
    if partner is None or not partner.active:
        return
    tenant = await session.get(Tenant, deal.tenant_id)
    assert tenant is not None  # noqa: S101
    config = await settings.get_settings_for(session, deal.tenant_id)
    per_unit = Decimal(str(config["points_per_unit"]))
    day = local_date(deal.won_at or deal.created_at, tenant.timezone)
    if config["points_unit"] == "amount":
        amount_base = await BaseConverter(session, tenant)(deal.amount, deal.currency, day)
        points = int((amount_base * per_unit).to_integral_value(rounding=ROUND_FLOOR))
    else:
        points = int((deal.quantity_total * per_unit).to_integral_value(rounding=ROUND_FLOOR))
    levels = list(config["partner_levels"])
    level = level_for(partner.points_year, levels)
    pct = (
        partner.cashback_pct
        if partner.cashback_pct is not None
        else Decimal(str((level or {}).get("cashback_pct", 0)))
    )
    cashback_deal_currency = q2(deal.amount * pct / 100)
    cashback, _, _ = await fx.convert(
        session, deal.tenant_id, cashback_deal_currency, deal.currency, partner.currency, day
    )

    added_points = await session.execute(
        insert(LoyaltyPoints)
        .values(
            tenant_id=deal.tenant_id,
            partner_id=partner.id,
            deal_id=deal.id,
            points=points,
            reason="deal_won",
        )
        .on_conflict_do_nothing()
        .returning(LoyaltyPoints.id)
    )
    if added_points.scalar_one_or_none() is not None and points:
        partner.points_balance += points
        partner.points_year += points
    if cashback > 0:
        added_cashback = await session.execute(
            insert(CashbackLedger)
            .values(
                tenant_id=deal.tenant_id,
                partner_id=partner.id,
                deal_id=deal.id,
                kind="accrual",
                amount=cashback,
                currency=partner.currency,
                note=deal.title[:200],
            )
            .on_conflict_do_nothing()
            .returning(CashbackLedger.id)
        )
        if added_cashback.scalar_one_or_none() is not None:
            partner.cashback_balance = q2(partner.cashback_balance + cashback)
            deal.cashback_amount = cashback_deal_currency
            deal.profit_amount = deals.compute_profit(deal)
    new_level = level_for(partner.points_year, levels)
    if new_level is not None and new_level.get("code") != partner.level:
        partner.level = str(new_level["code"])
        await outbox.emit(
            session,
            tenant_id=deal.tenant_id,
            event_type="partner.level_up",
            payload={"partner_id": str(partner.id), "level": partner.level},
        )
    await session.flush()
    await outbox.emit(
        session,
        tenant_id=deal.tenant_id,
        event_type="partner.accrued",
        payload={
            "partner_id": str(partner.id),
            "deal_id": str(deal.id),
            "points": points,
            "cashback": str(cashback),
        },
    )


@outbox.on("deal.won")
async def on_deal_won(session: AsyncSession, event: OutboxEvent) -> None:
    deal = await session.get(Deal, UUID(event.payload["id"]))
    if deal is None or deal.tenant_id != event.tenant_id:
        return
    tenant = await session.get(Tenant, event.tenant_id)
    if tenant is None or "partners" not in tenant.enabled_modules:
        return
    if deal.partner_id is None and deal.contact_id is not None:
        contact = await session.get(Contact, deal.contact_id)
        deal.partner_id = contact.partner_id if contact else None
    await _accrue(session, deal)


async def payout(
    session: AsyncSession,
    principal: Principal,
    partner_id: UUID,
    *,
    amount: Decimal,
    note: str | None,
    method: str,
) -> Partner:
    """Keshbek to'lovi: balansdan ayiriladi, xarajat sifatida yoziladi (jalb qilish xarajati)."""
    if not principal.can("partners.payout"):
        raise PermissionDenied()
    partner = await session.scalar(
        select(Partner)
        .where(Partner.tenant_id == principal.tenant_id, Partner.id == partner_id)
        .with_for_update()
    )
    if partner is None:
        raise NotFound()
    if amount > partner.cashback_balance:
        raise Conflict(
            "partners.insufficient_balance", details={"balance": str(partner.cashback_balance)}
        )
    session.add(
        CashbackLedger(
            tenant_id=principal.tenant_id,
            partner_id=partner.id,
            kind="payout",
            amount=-q2(amount),
            currency=partner.currency,
            note=note,
            created_by=principal.membership_id,
        )
    )
    partner.cashback_balance = q2(partner.cashback_balance - amount)
    category = await session.scalar(
        select(ExpenseCategory.code).where(
            ExpenseCategory.tenant_id == principal.tenant_id,
            ExpenseCategory.code == "cashback",
            ExpenseCategory.deleted_at.is_(None),
        )
    )
    if category is not None:
        tenant = await session.get(Tenant, principal.tenant_id)
        assert tenant is not None  # noqa: S101
        today = tenant_today(tenant.timezone)
        base, rate, _ = await fx.convert(
            session, tenant.id, amount, partner.currency, tenant.base_currency, today
        )
        session.add(
            Expense(
                tenant_id=principal.tenant_id,
                category_code=category,
                amount=q2(amount),
                currency=partner.currency,
                fx_rate=rate,
                amount_base=base,
                spent_on=today,
                vendor=partner.code,
                method=method,
                note=note,
                created_by=principal.membership_id,
            )
        )
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="partner.payout",
        object_type="partner",
        object_id=partner.id,
        new={"amount": str(amount), "currency": partner.currency},
    )
    return partner


async def adjust_points(
    session: AsyncSession, principal: Principal, partner_id: UUID, *, points: int, reason: str
) -> Partner:
    if not principal.can("partners.manage"):
        raise PermissionDenied()
    partner = await session.scalar(
        select(Partner)
        .where(Partner.tenant_id == principal.tenant_id, Partner.id == partner_id)
        .with_for_update()
    )
    if partner is None:
        raise NotFound()
    if partner.points_balance + points < 0:
        raise ValidationFailed("partners.negative_points")
    session.add(
        LoyaltyPoints(
            tenant_id=principal.tenant_id,
            partner_id=partner.id,
            points=points,
            reason=reason[:200],
            created_by=principal.membership_id,
        )
    )
    partner.points_balance += points
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="partner.points_adjusted",
        object_type="partner",
        object_id=partner.id,
        new={"points": points, "reason": reason},
    )
    return partner


async def leaderboard(
    session: AsyncSession, tenant_id: UUID, limit: int = 20
) -> list[dict[str, Any]]:
    """Yillik o'yin reytingi (shu yil to'plangan ballar)."""
    rows = (
        await session.execute(
            select(Partner, Contact.full_name)
            .join(Contact, Contact.id == Partner.contact_id)
            .where(
                Partner.tenant_id == tenant_id,
                Partner.active.is_(True),
                Partner.deleted_at.is_(None),
            )
            .order_by(Partner.points_year.desc(), Partner.id)
            .limit(limit)
        )
    ).all()
    return [
        {
            "rank": index,
            "partner_id": str(partner.id),
            "name": name,
            "code": partner.code,
            "level": partner.level,
            "points_year": partner.points_year,
        }
        for index, (partner, name) in enumerate(rows, start=1)
    ]


async def referred_clients(session: AsyncSession, partner: Partner) -> list[dict[str, Any]]:
    rows = (
        await session.execute(
            select(
                Contact.full_name,
                func.count(Deal.id),
                func.coalesce(func.sum(Deal.quantity_total), 0),
            )
            .outerjoin(Deal, (Deal.contact_id == Contact.id) & (Deal.stage_kind == "won"))
            .where(Contact.tenant_id == partner.tenant_id, Contact.partner_id == partner.id)
            .group_by(Contact.id, Contact.full_name)
        )
    ).all()
    return [
        {"name": name, "orders": int(orders), "quantity": str(quantity)}
        for name, orders, quantity in rows
    ]


async def reset_year(session: AsyncSession, tenant_id: UUID) -> int:
    """Yangi yil: yillik o'yin ballari nolga (umumiy balans saqlanadi). Worker, 1-yanvar."""
    # 1-yanvar tenant zonasida (Toshkentda yil UTC'dan 5 soat oldin boshlanadi).
    if (await tenant_today_for(session, tenant_id)).strftime("%m-%d") != "01-01":
        return 0
    result = await session.execute(
        update(Partner)
        .where(Partner.tenant_id == tenant_id, Partner.points_year != 0)
        .values(points_year=0)
    )
    return int(getattr(result, "rowcount", 0) or 0)


def zero() -> Decimal:
    return ZERO
