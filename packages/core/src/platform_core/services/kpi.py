"""Xodimlar va KPI (CLAUDE.md 7.4): oylik reja, avtomatik fakt, reyting, oy oxiri prognozi,
rejadan orqada qolsa ogohlantirish, mukofot formulasi (tenant sozlamasida).

Fakt manbalari: bitimlar (so'rovlar, shartnomalar, m², summa, foyda), tashriflar, qo'ng'iroqlar.
Prognoz = fakt / o'tgan kunlar × oydagi kunlar (joriy sur'at bo'yicha).
"""

from __future__ import annotations

import calendar
from datetime import UTC, date, datetime, time
from decimal import Decimal
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.analytics.metrics import BaseConverter
from platform_core.errors import NotFound, PermissionDenied, ValidationFailed
from platform_core.models import Membership, Tenant
from platform_core.models.crm import Deal
from platform_core.models.sales import Bonus, Call, Compensation, KpiPlan, Visit
from platform_core.money import ZERO, q2
from platform_core.rbac import Principal, Scope
from platform_core.schemas.sales import BonusIn, CompensationIn, KpiMeOut, KpiPlanIn
from platform_core.services import notifications, settings
from platform_core.timeutil import local_date, tenant_today

METRICS = ("leads", "contracts", "quantity", "revenue", "profit", "visits", "calls")
_VISIBLE_TO_STAFF = ("leads", "contracts", "quantity", "revenue", "visits", "calls")


async def _plan_period(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    if "period" in data:
        data["period"] = data["period"].replace(day=1)
    return data


PLANS = resources.register(
    resources.ResourceSpec(
        key="kpi-plans",
        object_type="kpi_plan",
        model=KpiPlan,
        fields=KpiPlanIn,
        read="kpi.read",
        manage="kpi.manage",
        tag="kpi",
        owner_field=None,
        filters=("period", "membership_id", "metric", "channel"),
        before_save=_plan_period,
    )
)
COMPENSATIONS = resources.register(
    resources.ResourceSpec(
        key="compensations",
        object_type="compensation",
        model=Compensation,
        fields=CompensationIn,
        read="bonus.manage",
        manage="bonus.manage",
        tag="kpi",
        filters=("membership_id",),
        immutable=("membership_id",),
    )
)


class _BonusFields(BonusIn):
    pass


BONUSES = resources.register(
    resources.ResourceSpec(
        key="bonuses",
        object_type="bonus",
        model=Bonus,
        fields=_BonusFields,
        read="bonus.read",
        manage="bonus.manage",
        tag="kpi",
        owner_field="membership_id",
        filters=("membership_id", "period", "status"),
        readonly={
            "membership_id": UUID,
            "period": date,
            "amount": Decimal,
            "currency": str,
            "details": dict[str, Any],
        },
        creatable=False,
        deletable=False,
    )
)


def month_bounds(period: date, timezone: str) -> tuple[datetime, datetime, int]:
    tz = ZoneInfo(timezone)
    first = period.replace(day=1)
    days = calendar.monthrange(first.year, first.month)[1]
    last = first.replace(day=days)
    start = datetime.combine(first, time(), tz)
    end = datetime.combine(last, time(23, 59, 59, 999999), tz)
    return start, end, days


async def facts(
    session: AsyncSession, tenant: Tenant, period: date, member_ids: list[UUID] | None
) -> dict[UUID | None, dict[str, Decimal]]:
    """Fakt: har bir xodim (va None — kompaniya jami) bo'yicha."""
    start, end, _ = month_bounds(period, tenant.timezone)
    to_base = BaseConverter(session, tenant)
    result: dict[UUID | None, dict[str, Decimal]] = {}

    def row(key: UUID | None) -> dict[str, Decimal]:
        return result.setdefault(key, {m: ZERO for m in METRICS})

    owner_cond = [Deal.owner_id.in_(member_ids)] if member_ids is not None else []
    created = await session.execute(
        select(Deal.owner_id, func.count())
        .where(
            Deal.tenant_id == tenant.id,
            Deal.deleted_at.is_(None),
            Deal.created_at.between(start, end),
            *owner_cond,
        )
        .group_by(Deal.owner_id)
    )
    for owner, count in created:
        row(owner)["leads"] += count
        row(None)["leads"] += count
    won = (
        await session.scalars(
            select(Deal).where(
                Deal.tenant_id == tenant.id,
                Deal.deleted_at.is_(None),
                Deal.stage_kind == "won",
                Deal.won_at.between(start, end),
                *owner_cond,
            )
        )
    ).all()
    for deal in won:
        day = local_date(deal.won_at or deal.created_at, tenant.timezone)
        revenue = await to_base(deal.amount, deal.currency, day)
        profit = await to_base(deal.profit_amount, deal.currency, day)
        for key in (deal.owner_id, None):
            target = row(key)
            target["contracts"] += 1
            target["quantity"] += deal.quantity_total
            target["revenue"] += revenue
            target["profit"] += profit
    for model, column, metric in (
        (Visit, Visit.visited_at, "visits"),
        (Call, Call.started_at, "calls"),
    ):
        member_cond = [model.membership_id.in_(member_ids)] if member_ids is not None else []
        rows = await session.execute(
            select(model.membership_id, func.count())
            .where(
                model.tenant_id == tenant.id,
                column.between(start, end),
                model.deleted_at.is_(None),
                *member_cond,
            )
            .group_by(model.membership_id)
        )
        for member, count in rows:
            row(member)[metric] += count
            row(None)[metric] += count
    return result


async def plans_for(
    session: AsyncSession, tenant_id: UUID, period: date, membership_id: UUID | None
) -> dict[str, Decimal]:
    rows = await session.execute(
        select(KpiPlan.metric, KpiPlan.target).where(
            KpiPlan.tenant_id == tenant_id,
            KpiPlan.period == period.replace(day=1),
            KpiPlan.channel.is_(None),
            KpiPlan.deleted_at.is_(None),
            KpiPlan.membership_id.is_(None)
            if membership_id is None
            else KpiPlan.membership_id == membership_id,
        )
    )
    return {metric: Decimal(target) for metric, target in rows}


def _forecast(value: Decimal, elapsed_days: int, days_in_month: int) -> Decimal:
    if elapsed_days <= 0:
        return value
    return q2(value / Decimal(elapsed_days) * Decimal(days_in_month))


async def _bonus_for(
    session: AsyncSession,
    tenant: Tenant,
    membership_id: UUID,
    period: date,
    fact: dict[str, Decimal],
) -> dict[str, Any]:
    """Mukofot formulasi: `fixed_months` oy faqat oklad, keyin `base` (profit | revenue) dan %."""
    config = await settings.get_settings_for(session, tenant.id)
    scheme: dict[str, Any] = dict(config.get("bonus_scheme") or {})
    compensation = await session.scalar(
        select(Compensation).where(
            Compensation.tenant_id == tenant.id,
            Compensation.membership_id == membership_id,
            Compensation.deleted_at.is_(None),
        )
    )
    hired_on = None
    if compensation is not None:
        scheme.update(compensation.scheme or {})
        hired_on = compensation.hired_on
    base_kind = str(scheme.get("base", "profit"))
    percent = Decimal(str(scheme.get("percent", 0)))
    fixed_months = int(scheme.get("fixed_months", 0))
    months_worked = None
    if hired_on is not None:
        months_worked = (period.year - hired_on.year) * 12 + (period.month - hired_on.month)
    in_fixed = months_worked is not None and months_worked < fixed_months
    base_value = fact.get(base_kind if base_kind in ("profit", "revenue") else "profit", ZERO)
    amount = ZERO if in_fixed else q2(base_value * percent / 100)
    return {
        "amount": str(max(amount, ZERO)),
        "currency": tenant.base_currency,
        "details": {
            "base": base_kind,
            "percent": str(percent),
            "fixed_period": in_fixed,
            "contracts": int(fact.get("contracts", ZERO)),
            "salary": str(compensation.base_salary) if compensation else None,
        },
    }


async def my_kpi(
    session: AsyncSession, principal: Principal, period: date | None = None
) -> KpiMeOut:
    """Menejer o'z rejasi, fakti, prognozi va mukofotini ko'radi (Mini App)."""
    if not principal.can("kpi.read"):
        raise PermissionDenied()
    tenant = await session.get(Tenant, principal.tenant_id)
    if tenant is None:
        raise NotFound()
    tz = ZoneInfo(tenant.timezone)
    today = datetime.now(tz).date()
    period = (period or today).replace(day=1)
    _, _, days = month_bounds(period, tenant.timezone)
    elapsed = days if (period.year, period.month) < (today.year, today.month) else today.day
    all_facts = await facts(session, tenant, period, None)
    mine = all_facts.get(principal.membership_id, {m: ZERO for m in METRICS})
    plan = await plans_for(session, tenant.id, period, principal.membership_id)
    ranking = sorted(
        (k for k in all_facts if k is not None), key=lambda k: -all_facts[k]["revenue"]
    )
    rank = (
        ranking.index(principal.membership_id) + 1 if principal.membership_id in ranking else None
    )
    show = METRICS if resources.can_view_margin(principal) else _VISIBLE_TO_STAFF
    bonus: dict[str, Any] = {"amount": "0", "currency": tenant.base_currency, "details": {}}
    if principal.can("bonus.read"):
        bonus = await _bonus_for(session, tenant, principal.membership_id, period, mine)
    return KpiMeOut(
        period=period.strftime("%Y-%m"),
        plan={m: str(plan[m]) if m in plan else None for m in show},
        fact={m: str(mine[m]) for m in show},
        progress={
            m: str((mine[m] / plan[m]).quantize(Decimal("0.0001"))) if plan.get(m) else None
            for m in show
        },
        forecast={m: str(_forecast(mine[m], elapsed, days)) for m in show},
        rank=rank,
        bonus=bonus,
    )


async def team(
    session: AsyncSession, principal: Principal, period: date | None = None
) -> list[dict[str, Any]]:
    """Reyting: doira bo'yicha (rahbar — jamoasi, egasi — hammasi)."""
    scope = principal.scope_of("kpi.read")
    if scope is None:
        raise PermissionDenied()
    tenant = await session.get(Tenant, principal.tenant_id)
    if tenant is None:
        raise NotFound()
    today = datetime.now(ZoneInfo(tenant.timezone)).date()
    period = (period or today).replace(day=1)
    _, _, days = month_bounds(period, tenant.timezone)
    elapsed = days if (period.year, period.month) < (today.year, today.month) else today.day
    members: list[UUID] | None = None
    if scope is Scope.OWN:
        members = [principal.membership_id]
    elif scope is Scope.TEAM:
        members = await resources.team_ids(session, principal)
    all_facts = await facts(session, tenant, period, members)
    names = dict(
        (
            await session.execute(
                select(Membership.id, Membership.display_name).where(
                    Membership.tenant_id == tenant.id
                )
            )
        ).all()
    )
    show = METRICS if resources.can_view_margin(principal) else _VISIBLE_TO_STAFF
    result = []
    for member_id, values in all_facts.items():
        if member_id is None or (members is not None and member_id not in members):
            continue
        plan = await plans_for(session, tenant.id, period, member_id)
        result.append(
            {
                "membership_id": str(member_id),
                "name": names.get(member_id, "—"),
                "fact": {m: str(values[m]) for m in show},
                "plan": {m: str(plan[m]) for m in show if m in plan},
                # Oy oxiri prognozi joriy sur'at bo'yicha (8-bo'lim: reja bajarilishi).
                "forecast": {m: str(_forecast(values[m], elapsed, days)) for m in show},
            }
        )
    return sorted(result, key=lambda r: -Decimal(r["fact"]["revenue"]))


async def calculate_bonuses(session: AsyncSession, principal: Principal, period: date) -> int:
    """Oy uchun mukofotlarni hisoblaydi (holati `calculated`; tasdiqlangan/to'langanini o'zgartirmaydi)."""
    if not principal.can("bonus.manage"):
        raise PermissionDenied()
    tenant = await session.get(Tenant, principal.tenant_id)
    if tenant is None:
        raise NotFound()
    period = period.replace(day=1)
    if period > tenant_today(tenant.timezone):
        raise ValidationFailed("kpi.future_period")
    all_facts = await facts(session, tenant, period, None)
    count = 0
    for member_id, values in all_facts.items():
        if member_id is None:
            continue
        bonus = await _bonus_for(session, tenant, member_id, period, values)
        statement = insert(Bonus).values(
            tenant_id=tenant.id,
            membership_id=member_id,
            period=period,
            amount=Decimal(bonus["amount"]),
            currency=bonus["currency"],
            details=bonus["details"],
            created_by=principal.membership_id,
        )
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=["tenant_id", "membership_id", "period"],
                index_where=Bonus.deleted_at.is_(None),
                set_={"amount": statement.excluded.amount, "details": statement.excluded.details},
                where=Bonus.status == "calculated",
            )
        )
        count += 1
    await session.flush()
    return count


async def behind_plan_alerts(session: AsyncSession, tenant_id: UUID) -> int:
    """Oy o'rtasidan keyin prognoz rejaning 80% idan past bo'lsa — xodim va rahbarga (haftada bir)."""
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        return 0
    tz = ZoneInfo(tenant.timezone)
    today = datetime.now(tz).date()
    if (
        today.day < int(await settings.get_value(session, tenant_id, "kpi_alert_day"))
        or today.weekday() != 0
    ):
        return 0
    period = today.replace(day=1)
    _, _, days = month_bounds(period, tenant.timezone)
    all_facts = await facts(session, tenant, period, None)
    alerted = 0
    for member_id, values in all_facts.items():
        if member_id is None:
            continue
        plan = await plans_for(session, tenant_id, period, member_id)
        target = plan.get("revenue")
        if not target:
            continue
        forecast = _forecast(values["revenue"], today.day, days)
        if forecast >= target * Decimal("0.8"):
            continue
        manager = await notifications.manager_of(session, tenant_id, member_id)
        await notifications.notify(
            session,
            tenant_id=tenant_id,
            membership_ids=[member_id, manager],
            kind="kpi.behind_plan",
            title_key="notify.kpi_behind_plan",
            params={
                "forecast": str(forecast),
                "plan": str(target),
                "currency": tenant.base_currency,
            },
            link="/kpi",
        )
        alerted += 1
    return alerted


def now() -> datetime:
    return datetime.now(UTC)
