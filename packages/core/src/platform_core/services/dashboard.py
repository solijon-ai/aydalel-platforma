"""Direktor ekrani (CLAUDE.md 7.6): nima bo'lyapti → nega → nima qilish kerak.

Bitta so'rov: bugun / hafta / oy ko'rsatkichlari, oldingi davr bilan solishtirish, manbalar
(ROAS), menejerlar, qarzdorlik, kunlik trend (yig'ma jadvaldan) va tavsiyalar. Kunlik
Telegram hisobot ham shu ma'lumotdan.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.analytics import metrics
from platform_core.errors import NotFound
from platform_core.formatting import fmt_duration, fmt_number
from platform_core.i18n import translate
from platform_core.models import Membership, MembershipRole, Role, RolePermission, Tenant
from platform_core.models.crm import Deal
from platform_core.models.finance import AggDealsDaily, Payment
from platform_core.money import ZERO, q2
from platform_core.rbac import Principal
from platform_core.services import finance, notifications, settings
from platform_core.timeutil import tenant_today_for


def _delta(current: Decimal | int, previous: Decimal | int) -> str | None:
    if not previous:
        return None
    return str(
        ((Decimal(current) - Decimal(previous)) / Decimal(previous)).quantize(Decimal("0.0001"))
    )


TIPS_LIMIT = 8
# Hisobotlar ekranining voronka tavsiyalaridan direktorga har doim o'tadiganlari (jiddiyligidan
# qat'i nazar); qolganlaridan faqat `high` lari o'tadi. Takrorlanadigani (e'tiroz — o'zimizda
# `top_objection`) va "ma'lumot kam" eslatmasi o'tmaydi.
_FUNNEL_ALWAYS = {"funnel_slow_lead"}
_FUNNEL_SKIP = {"funnel_too_few", "funnel_top_objection"}


def recommendations(
    report: metrics.Report,
    previous: metrics.Report,
    *,
    sla_minutes: int,
    overdue_base: Decimal,
    sources: dict[UUID, dict[str, str]],
    funnel_items: list[dict[str, Any]] | None = None,
    unassigned_open: int = 0,
) -> list[dict[str, Any]]:
    """Qoidaga asoslangan tavsiyalar. Har biri: nima (what), nega (why), nima qilish (action).

    Direktor ekrani, haftalik xulosa (AI ishlamasa) va oylik hisobot shu ro'yxatni ishlatadi.
    `funnel_items` — hisobotlar ekranidagi qoidalar (`advice.funnel_advice`): javob tezligi va
    jiddiy muammolar ikkala ekranda bir xil qoida bilan chiqishi uchun.
    """
    tips: list[dict[str, Any]] = []
    for item in funnel_items or []:
        code = item["code"]
        if code in _FUNNEL_SKIP:
            continue
        if code in _FUNNEL_ALWAYS or item["severity"] == "high":
            tips.append(item)
    if unassigned_open > 0:
        tips.append(
            {"code": "deals_no_owner", "severity": "medium", "params": {"count": unassigned_open}}
        )
    conv_now = report.totals.conversion
    conv_prev = previous.totals.conversion
    if conv_now is not None and conv_prev is not None and conv_now < conv_prev * Decimal("0.8"):
        tips.append(
            {
                "code": "conversion_drop",
                "severity": "high",
                "params": {"now": str(conv_now), "prev": str(conv_prev)},
            }
        )
    for source_id, bucket in report.by_source.items():
        if bucket.spend <= 0:
            continue
        name = sources.get(source_id, {}).get("name", "—") if source_id else "—"
        roas = bucket.profit / bucket.spend
        if bucket.won == 0 and bucket.spend > 0:
            tips.append(
                {
                    "code": "ads_no_sales",
                    "severity": "high",
                    "params": {
                        "source": name,
                        "spend": str(q2(bucket.spend)),
                        "leads": bucket.leads,
                    },
                }
            )
        elif roas < 1:
            tips.append(
                {
                    "code": "ads_low_roas",
                    "severity": "medium",
                    "params": {"source": name, "roas": str(q2(roas))},
                }
            )
        elif roas >= 3:
            tips.append(
                {
                    "code": "ads_scale_up",
                    "severity": "low",
                    "params": {"source": name, "roas": str(q2(roas))},
                }
            )
    if report.avg_first_response_seconds and report.avg_first_response_seconds > sla_minutes * 60:
        tips.append(
            {
                "code": "slow_response",
                "severity": "high",
                "params": {"minutes": report.avg_first_response_seconds // 60, "sla": sla_minutes},
            }
        )
    if overdue_base > 0:
        tips.append(
            {"code": "overdue_debts", "severity": "medium", "params": {"amount": str(overdue_base)}}
        )
    if report.lost_by_category:
        category, count = max(report.lost_by_category.items(), key=lambda kv: kv[1])
        if count >= 3:
            tips.append(
                {
                    "code": "top_objection",
                    "severity": "medium",
                    "params": {"category": category, "count": count},
                }
            )
    if report.totals.leads and report.totals.won == 0 and report.totals.leads >= 10:
        tips.append(
            {"code": "no_sales", "severity": "high", "params": {"leads": report.totals.leads}}
        )
    order = {"high": 0, "medium": 1, "low": 2}
    return sorted(tips, key=lambda t: order[t["severity"]])[:TIPS_LIMIT]


async def collect_recommendations(
    session: AsyncSession,
    tenant_id: UUID,
    report: metrics.Report,
    previous: metrics.Report,
    *,
    show_margin: bool,
    overdue_base: Decimal,
    sources: dict[UUID, dict[str, str]],
) -> list[dict[str, Any]]:
    """`recommendations` + hisobotlar ekranining voronka qoidalari va mas'ulsiz bitimlar."""
    # Kechiktirilgan import: modul yuklanish tartibi (va resurslar ro'yxati) o'zgarmasin.
    from platform_core.services import advice, sales_method

    config = await settings.get_settings_for(session, tenant_id)
    funnel = await sales_method.funnel(session, tenant_id, report.period.start, report.period.end)
    funnel_items = advice.funnel_advice(
        funnel,
        report,
        show_margin=show_margin,
        speed_limit_minutes=int(config["speed_to_lead_warn_minutes"]),
        speed_escalate_minutes=int(config["speed_to_lead_escalate_minutes"]),
    )
    unassigned = int(
        await session.scalar(
            select(func.count())
            .select_from(Deal)
            .where(
                Deal.tenant_id == tenant_id,
                Deal.stage_kind == "open",
                Deal.owner_id.is_(None),
                Deal.deleted_at.is_(None),
            )
        )
        or 0
    )
    return recommendations(
        report,
        previous,
        sla_minutes=int(config["sla_minutes"]),
        overdue_base=overdue_base,
        sources=sources,
        funnel_items=funnel_items,
        unassigned_open=unassigned,
    )


_RATIO_PARAMS = {"now", "prev", "rate", "share", "progress"}
_AMOUNT_PARAMS = {"amount", "spend"}
_DURATION_PARAMS = {"minutes", "sla", "limit"}


def format_tip_params(params: dict[str, Any], lang: str) -> dict[str, str]:
    """Tavsiya parametrlari matn uchun: ulush → %, summa → son, daqiqa → «8 kun 12 soat»."""
    out: dict[str, str] = {}
    for key, value in params.items():
        if value is None:
            out[key] = "—"
        elif key in _RATIO_PARAMS:
            out[key] = fmt_number(Decimal(str(value)) * 100, lang, 1) + "%"
        elif key in _AMOUNT_PARAMS:
            out[key] = fmt_number(value, lang)
        elif key in _DURATION_PARAMS:
            out[key] = fmt_duration(value, lang)
        elif key == "roas":
            out[key] = fmt_number(value, lang)
        elif key == "category":
            out[key] = translate(f"lost_category.{value}", lang)
        else:
            out[key] = str(value)
    return out


def tip_text(tip: dict[str, Any], lang: str, part: str) -> str:
    """Tavsiya matni (`monthly.rec.<kod>.what|why|action`) berilgan tilda."""
    return translate(
        f"monthly.rec.{tip['code']}.{part}", lang, format_tip_params(tip["params"], lang)
    )


def _previous_out(previous: metrics.Report, *, show_margin: bool) -> dict[str, Any]:
    data: dict[str, Any] = {
        "start": previous.period.start.isoformat(),
        "end": previous.period.end.isoformat(),
        "leads": previous.totals.leads,
        "won": previous.totals.won,
        "revenue": str(q2(previous.totals.revenue)),
        "cash_in": str(q2(previous.cash_in)),
    }
    if show_margin:
        data["profit"] = str(q2(previous.totals.profit))
    return data


async def director(
    session: AsyncSession, principal: Principal, period_label: str = "month"
) -> dict[str, Any]:
    tenant = await session.get(Tenant, principal.tenant_id)
    if tenant is None:
        raise NotFound()
    show_margin = resources.can_view_margin(principal)
    period = metrics.period_for(period_label, tenant.timezone)
    report = await metrics.build(session, tenant.id, period)
    previous = await metrics.build(session, tenant.id, period.previous())
    sources = await metrics.source_names(session, tenant.id)
    debt_rows = await finance.debtors(session, tenant.id)
    overdue = q2(sum((r.overdue_base for r in debt_rows), ZERO))
    config = await settings.get_settings_for(session, tenant.id)
    names = dict(
        (
            await session.execute(
                select(Membership.id, Membership.display_name).where(
                    Membership.tenant_id == tenant.id
                )
            )
        ).all()
    )
    data = metrics.report_out(report, show_margin=show_margin, sources=sources)
    for row in data["by_owner"]:
        row["name"] = names.get(UUID(row["owner_id"])) if row["owner_id"] else "—"
    data["compare"] = {
        "leads": _delta(report.totals.leads, previous.totals.leads),
        "won": _delta(report.totals.won, previous.totals.won),
        "revenue": _delta(report.totals.revenue, previous.totals.revenue),
        "cash_in": _delta(report.cash_in, previous.cash_in),
    }
    if show_margin:
        data["compare"]["profit"] = _delta(report.totals.profit, previous.totals.profit)
    data["compare"]["previous"] = _previous_out(previous, show_margin=show_margin)
    data["speed_norm"] = {
        "warn": int(config["speed_to_lead_warn_minutes"]),
        "escalate": int(config["speed_to_lead_escalate_minutes"]),
    }
    data["debts"] = {
        "aging": finance.aging(debt_rows),
        "overdue_total": str(overdue),
        "top": [
            {
                "contact_id": str(r.contact_id),
                "name": r.contact_name,
                "overdue": str(r.overdue_base),
                "outstanding": str(r.outstanding_base),
                "days": r.max_days_overdue,
            }
            for r in debt_rows[:10]
        ],
    }
    data["recommendations"] = await collect_recommendations(
        session,
        tenant.id,
        report,
        previous,
        show_margin=show_margin,
        overdue_base=overdue,
        sources=sources,
    )
    data["open_pipeline"] = await _open_pipeline(session, tenant)
    data["sales_team"] = await _sales_team(session, tenant.id)
    return data


async def _sales_team(session: AsyncSession, tenant_id: UUID) -> int:
    """Bitim yuritadigan faol xodimlar soni (rolida `deals.manage` aniq berilgan; egasining `*`
    ruxsati hisobga olinmaydi) — "jamoa reytingi" bo'sh bo'lsa, sababini aytish uchun."""
    return int(
        await session.scalar(
            select(func.count(func.distinct(Membership.id)))
            .join(MembershipRole, MembershipRole.membership_id == Membership.id)
            .join(Role, Role.id == MembershipRole.role_id)
            .join(RolePermission, RolePermission.role_id == Role.id)
            .where(
                Membership.tenant_id == tenant_id,
                Membership.status == "active",
                Membership.deleted_at.is_(None),
                Role.deleted_at.is_(None),
                RolePermission.permission == "deals.manage",
            )
        )
        or 0
    )


async def _open_pipeline(session: AsyncSession, tenant: Tenant) -> dict[str, Any]:
    row = (
        await session.execute(
            select(func.count(), func.coalesce(func.sum(Deal.amount), 0)).where(
                Deal.tenant_id == tenant.id, Deal.stage_kind == "open", Deal.deleted_at.is_(None)
            )
        )
    ).one()
    return {"count": int(row[0]), "amount": str(q2(Decimal(row[1])))}


async def refresh_aggregates(session: AsyncSession, tenant_id: UUID, *, days: int = 3) -> int:
    """`agg_deals_daily` ni oxirgi N kun uchun qayta hisoblaydi (worker, har soat)."""
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        return 0
    tz = ZoneInfo(tenant.timezone)
    today = datetime.now(tz).date()
    start_day = today - timedelta(days=days - 1)
    await session.execute(
        delete(AggDealsDaily).where(
            AggDealsDaily.tenant_id == tenant_id, AggDealsDaily.day >= start_day
        )
    )
    to_base = metrics.BaseConverter(session, tenant)
    cells: dict[tuple[date, UUID | None, UUID | None, str], dict[str, Any]] = {}

    def cell(day: date, deal: Deal) -> dict[str, Any]:
        return cells.setdefault(
            (day, deal.source_id, deal.owner_id, deal.market),
            {"leads": 0, "won": 0, "lost": 0, "revenue": ZERO, "profit": ZERO, "cash": ZERO},
        )

    start = datetime.combine(start_day, datetime.min.time(), tz)
    created = (
        await session.scalars(
            select(Deal).where(
                Deal.tenant_id == tenant_id, Deal.created_at >= start, Deal.deleted_at.is_(None)
            )
        )
    ).all()
    for deal in created:
        cell(deal.created_at.astimezone(tz).date(), deal)["leads"] += 1
    closed = (
        await session.scalars(
            select(Deal).where(
                Deal.tenant_id == tenant_id, Deal.closed_at >= start, Deal.deleted_at.is_(None)
            )
        )
    ).all()
    for deal in closed:
        assert deal.closed_at is not None  # noqa: S101
        day = deal.closed_at.astimezone(tz).date()
        target = cell(day, deal)
        if deal.stage_kind == "won":
            target["won"] += 1
            target["revenue"] += await to_base(deal.amount, deal.currency, day)
            target["profit"] += await to_base(deal.profit_amount, deal.currency, day)
        elif deal.stage_kind == "lost":
            target["lost"] += 1
    payments = (
        await session.execute(
            select(Payment, Deal)
            .join(Deal, Deal.id == Payment.deal_id, isouter=True)
            .where(
                Payment.tenant_id == tenant_id,
                Payment.received_at >= start,
                Payment.direction == "in",
            )
        )
    ).all()
    for payment, deal in payments:
        key = (
            payment.received_at.astimezone(tz).date(),
            deal.source_id if deal else None,
            deal.owner_id if deal else None,
            deal.market if deal else "domestic",
        )
        cells.setdefault(
            key, {"leads": 0, "won": 0, "lost": 0, "revenue": ZERO, "profit": ZERO, "cash": ZERO}
        )["cash"] += payment.amount_base
    for (day, source_id, owner_id, market), values in cells.items():
        session.add(
            AggDealsDaily(
                tenant_id=tenant_id,
                day=day,
                source_id=source_id,
                owner_id=owner_id,
                market=market,
                leads=values["leads"],
                won=values["won"],
                lost=values["lost"],
                revenue_base=q2(values["revenue"]),
                profit_base=q2(values["profit"]),
                cash_base=q2(values["cash"]),
            )
        )
    await session.flush()
    return len(cells)


TREND_GROUPS = ("day", "week", "month")


def bucket_start(day: date, group: str) -> date:
    """Guruh boshi: kun o'zi, hafta — dushanba, oy — 1-kuni."""
    if group == "week":
        return day - timedelta(days=day.weekday())
    if group == "month":
        return day.replace(day=1)
    return day


def _next_bucket(day: date, group: str) -> date:
    if group == "week":
        return day + timedelta(days=7)
    if group == "month":
        return (day.replace(day=28) + timedelta(days=4)).replace(day=1)
    return day + timedelta(days=1)


async def trend(
    session: AsyncSession, principal: Principal, days: int = 30, group: str = "day"
) -> list[dict[str, Any]]:
    """Grafik qatori (yig'ma jadvaldan): kun, hafta yoki oy bo'yicha.

    Oraliqdagi har bir kun/hafta/oy qaytariladi — ma'lumoti yo'qlari nol bilan (aks holda grafik
    faqat ma'lumotli kunlarni tutashtirib, bo'sh kunlarni yashiradi). Birinchi guruh to'liq
    bo'lishi uchun boshlanish guruh boshiga suriladi.
    """
    if group not in TREND_GROUPS:
        group = "day"
    today = await tenant_today_for(session, principal.tenant_id)
    start = bucket_start(today - timedelta(days=days - 1), group)
    rows = await session.execute(
        select(
            AggDealsDaily.day,
            func.sum(AggDealsDaily.leads),
            func.sum(AggDealsDaily.won),
            func.sum(AggDealsDaily.revenue_base),
            func.sum(AggDealsDaily.profit_base),
            func.sum(AggDealsDaily.cash_base),
        )
        .where(AggDealsDaily.tenant_id == principal.tenant_id, AggDealsDaily.day >= start)
        .group_by(AggDealsDaily.day)
        .order_by(AggDealsDaily.day)
    )
    show_margin = resources.can_view_margin(principal)
    buckets: dict[date, list[Any]] = {}
    cursor = start
    while cursor <= today:
        buckets[cursor] = [0, 0, ZERO, ZERO, ZERO]
        cursor = _next_bucket(cursor, group)
    for day, leads, won, revenue, profit, cash in rows:
        cell = buckets.get(bucket_start(day, group))
        if cell is None:  # kelajakdagi sana (vaqt zonasi chegarasi) — o'tkazib yuboriladi
            continue
        cell[0] += int(leads or 0)
        cell[1] += int(won or 0)
        cell[2] += Decimal(revenue or 0)
        cell[3] += Decimal(profit or 0)
        cell[4] += Decimal(cash or 0)
    result = []
    for day, (leads, won, revenue, profit, cash) in buckets.items():
        item: dict[str, Any] = {
            "day": day.isoformat(),
            "leads": leads,
            "won": won,
            "revenue": str(q2(revenue)),
            "cash": str(q2(cash)),
        }
        if show_margin:
            item["profit"] = str(q2(profit))
        result.append(item)
    return result


async def daily_report(session: AsyncSession, tenant_id: UUID, *, force: bool = False) -> int:
    """Egaga kunlik Telegram hisobot (sozlamadagi soatda, kuniga bir marta)."""
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        return 0
    tz = ZoneInfo(tenant.timezone)
    now = datetime.now(tz)
    config = await settings.get_settings_for(session, tenant_id)
    stamp = now.date().isoformat()
    if not force and (
        now.hour != int(config["daily_report_hour"]) or config.get("_daily_report_sent") == stamp
    ):
        return 0
    report = await metrics.build(session, tenant_id, metrics.period_for("today", tenant.timezone))
    debt_rows = await finance.debtors(session, tenant_id)
    overdue = q2(sum((r.overdue_base for r in debt_rows), ZERO))
    owners = await notifications.members_with_role(session, tenant_id, "owner")
    await notifications.notify(
        session,
        tenant_id=tenant_id,
        membership_ids=owners,
        kind="report.daily",
        title_key="report.daily",
        # Xom qiymatlar: matnga o'qiyotgan xodim tilida formatlanadi (`notifications.render`).
        params={
            "date": now.date().isoformat(),
            "leads": report.totals.leads,
            "won": report.totals.won,
            "revenue": str(q2(report.totals.revenue)),
            "profit": str(q2(report.totals.profit)),
            "cash": str(q2(report.cash_in)),
            "overdue": str(overdue),
            "currency": report.currency,
        },
        link="/dashboard",
    )
    tenant.settings = {**(tenant.settings or {}), "_daily_report_sent": stamp}
    await session.flush()
    return 1


def utc_now() -> datetime:
    return datetime.now(UTC)
