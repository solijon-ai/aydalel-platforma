"""Ekranlar uchun "raqam + sabab + tavsiya" (CLAUDE.md, 4-tamoyil): qoidaga asoslangan, LLM'siz.

Har bir ekran (KPI, hisobotlar/voronka, reklama kampaniyalari, qarzdorlar) o'z ma'lumotidan
tavsiyalar ro'yxatini oladi. Har bir tavsiya: `{code, severity, params}` — matn (nima bo'lyapti →
nega → nima qilish) veb-panelda `advice.<code>.what|why|action` kalitlari bilan tarjima qilinadi.

Qoidalar sof funksiyalarda (`*_advice`) — test qilish oson; async qobiqlar ma'lumotni mavjud
servislardan (ruxsat doirasi bilan) oladi. Marjaga tayangan tavsiyalar (ROAS, foyda, marja) faqat
`finance.view_margin` ruxsati bilan chiqadi: aks holda bu raqamlar umuman hisoblanmaydi.

Shu yerda panel uchun shablon ma'lumoti ham bor: mijoz turlari (`contact_kinds`) — Aydalel
ro'yxati kodga yozilmaydi, tenant sozlamasi/shablon va bazadagi qiymatlardan olinadi.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.analytics import metrics
from platform_core.errors import NotFound, PermissionDenied
from platform_core.models import Tenant
from platform_core.models.ads import AdCampaign
from platform_core.models.crm import Company, Contact
from platform_core.models.sales import Playbook
from platform_core.money import ZERO, q2, ratio
from platform_core.rbac import Principal
from platform_core.services import finance, kpi, sales_method, settings
from platform_core.services.finance import DebtRow
from platform_core.timeutil import tenant_today

Advice = dict[str, Any]

_ORDER = {"high": 0, "medium": 1, "low": 2}
_LIMIT = 8

# KPI: prognoz / reja shu ulushdan past bo'lsa — ogohlantirish; 0.7 dan past — jiddiy.
KPI_WARN = Decimal("0.9")
KPI_HIGH = Decimal("0.7")
# Kampaniya: so'rov narxi o'rtachadan 1,5 baravar qimmat — qimmat; 0,7 baravar — arzon.
CPL_HIGH = Decimal("1.5")
CPL_LOW = Decimal("0.7")
ROAS_SCALE = Decimal("3")
# Voronka: bosqich o'tish ulushi.
FUNNEL_HIGH = Decimal("0.3")
FUNNEL_MEDIUM = Decimal("0.6")
# "Tor joy" xulosasi uchun eng kam so'rov — voronka bilan bir xil qoida.
FUNNEL_MIN_LEADS = sales_method.FUNNEL_MIN_LEADS
CASH_LOW = Decimal("0.5")
MARGIN_LOW = Decimal("0.1")
# Qarz: bitta mijoz muddati o'tgan qarzning shu ulushidan ko'pini tashkil qilsa — xavf.
DEBT_CONCENTRATION = Decimal("0.3")

_SALES_METRICS = ("revenue", "profit", "contracts", "quantity")
_ACTIVITY_METRICS = ("visits", "calls")


def _item(code: str, severity: str, **params: Any) -> Advice:
    return {
        "code": code,
        "severity": severity,
        "params": {k: (str(v) if isinstance(v, Decimal) else v) for k, v in params.items()},
    }


def _sorted(items: Iterable[Advice], limit: int = _LIMIT) -> list[Advice]:
    return sorted(items, key=lambda a: _ORDER[a["severity"]])[:limit]


def _dec(value: Any) -> Decimal | None:
    if value is None:
        return None
    try:
        return Decimal(str(value))
    except ArithmeticError:
        return None


# --- KPI ----------------------------------------------------------------------------------------


def kpi_advice(rows: Sequence[dict[str, Any]]) -> list[Advice]:
    """`kpi.team` qatorlaridan: kim, qaysi ko'rsatkichda rejadan orqada (prognoz bo'yicha).

    `profit` qatorlarda faqat marja ruxsati bilan keladi — shuning uchun foydaga oid tavsiya ham
    faqat shunda chiqadi.
    """
    if not rows:
        return []
    items: list[Advice] = []
    planned = [r for r in rows if any((_dec(v) or ZERO) > 0 for v in r.get("plan", {}).values())]
    if not planned:
        return [_item("kpi_no_plan", "medium", members=len(rows))]
    leader: tuple[Decimal, str] | None = None
    for row in planned:
        plan = row.get("plan", {})
        forecast = row.get("forecast", {})
        fact = row.get("fact", {})
        progress: dict[str, Decimal] = {}
        for metric, target in plan.items():
            p = _dec(target)
            f = _dec(forecast.get(metric))
            if p is None or p <= 0 or f is None:
                continue
            progress[metric] = (f / p).quantize(Decimal("0.0001"))
        if not progress:
            continue
        rev = progress.get("revenue")
        if rev is not None and rev >= 1 and (leader is None or rev > leader[0]):
            leader = (rev, row.get("name", "—"))
        metric, worst = min(progress.items(), key=lambda kv: kv[1])
        if worst >= KPI_WARN:
            continue
        severity = "high" if worst < KPI_HIGH else "medium"
        if metric in _SALES_METRICS:
            leads_ok = progress.get("leads")
            code = (
                "kpi_low_conversion"
                if leads_ok is not None and leads_ok >= KPI_WARN
                else "kpi_behind_sales"
            )
        elif metric in _ACTIVITY_METRICS:
            code = "kpi_behind_activity"
        else:
            code = "kpi_behind_leads"
        items.append(
            _item(
                code,
                severity,
                name=row.get("name", "—"),
                metric=metric,
                fact=fact.get(metric),
                plan=plan.get(metric),
                forecast=forecast.get(metric),
                progress=worst,
            )
        )
    plan_total = sum(((_dec(r["plan"].get("revenue")) or ZERO) for r in planned), ZERO)
    forecast_total = sum(
        (
            (_dec(r.get("forecast", {}).get("revenue")) or ZERO)
            for r in planned
            if "revenue" in r["plan"]
        ),
        ZERO,
    )
    if plan_total > 0:
        team_progress = (forecast_total / plan_total).quantize(Decimal("0.0001"))
        if team_progress < KPI_WARN:
            items.append(
                _item(
                    "kpi_team_behind",
                    "high" if team_progress < KPI_HIGH else "medium",
                    plan=q2(plan_total),
                    forecast=q2(forecast_total),
                    gap=q2(plan_total - forecast_total),
                    progress=team_progress,
                )
            )
        else:
            items.append(_item("kpi_team_on_track", "low", progress=team_progress))
    if leader is not None and len(planned) > 1:
        items.append(_item("kpi_leader", "low", name=leader[1], progress=leader[0]))
    return _sorted(items)


# --- Hisobotlar: voronka ------------------------------------------------------------------------


def speed_to_lead_severity(
    minutes: int | None, warn: int, escalate: int | None = None
) -> str | None:
    """So'rovga javob tezligi qoidasi — direktor ekrani va hisobotlar uchun bitta.

    `warn` (menejerga ogohlantirish) dan oshsa — `medium`, `escalate` (rahbarga) dan oshsa —
    `high`. `escalate` berilmasa — `warn` ning 3 barobari. Me'yorda yoki ma'lumot yo'q — None.
    """
    if minutes is None or minutes <= warn:
        return None
    limit = escalate if escalate is not None else warn * 3
    return "high" if minutes > limit else "medium"


def funnel_advice(
    funnel: dict[str, Any],
    report: metrics.Report,
    *,
    show_margin: bool,
    speed_limit_minutes: int,
    speed_escalate_minutes: int | None = None,
) -> list[Advice]:
    """Voronkaning tor joyi (show/offer/close), yig'ilgan pul, javob tezligi, to'siqlar, marja."""
    items: list[Advice] = []
    stages = {s["code"]: s for s in funnel.get("stages", [])}
    leads = int(stages.get("leads", {}).get("count") or 0)
    if leads < FUNNEL_MIN_LEADS:
        items.append(_item("funnel_too_few", "low", leads=leads, min=FUNNEL_MIN_LEADS))
    else:
        bottleneck = funnel.get("bottleneck")
        if bottleneck in ("scheduled", "held", "offered", "won"):
            codes = ["leads", "scheduled", "held", "offered", "won"]
            previous = codes[codes.index(bottleneck) - 1]
            rate = _dec(stages[bottleneck].get("rate")) or ZERO
            severity = "high" if rate < FUNNEL_HIGH else "medium" if rate < FUNNEL_MEDIUM else "low"
            items.append(
                _item(
                    f"funnel_{bottleneck}",
                    severity,
                    rate=rate,
                    passed=stages[bottleneck].get("count", 0),
                    entered=stages[previous].get("count", 0),
                )
            )
    cash = _dec(funnel.get("cash_collected"))
    if cash is not None and cash < CASH_LOW:
        items.append(_item("funnel_low_cash", "medium", rate=cash))
    speed = report.avg_speed_to_lead_minutes
    speed_level = speed_to_lead_severity(speed, speed_limit_minutes, speed_escalate_minutes)
    if speed_level is not None:
        items.append(
            _item("funnel_slow_lead", speed_level, minutes=speed, limit=speed_limit_minutes)
        )
    if report.lost_by_category:
        category, count = max(report.lost_by_category.items(), key=lambda kv: kv[1])
        if count >= 3:
            items.append(_item("funnel_top_objection", "medium", category=category, count=count))
    if show_margin and report.totals.gross > 0:
        margin = ratio(report.totals.profit, report.totals.gross)
        if margin is not None and margin < MARGIN_LOW:
            items.append(
                _item("funnel_low_margin", "high" if margin < 0 else "medium", rate=margin)
            )
    return _sorted(items)


# --- Reklama kampaniyalari ----------------------------------------------------------------------


def campaign_advice(
    report: metrics.Report,
    *,
    names: dict[UUID, str],
    show_margin: bool,
) -> list[Advice]:
    """Har bir xarajatli manba (kampaniya) — tenant o'rtachasi bilan solishtiriladi.

    So'rov narxi (CPL) marjasiz; ROAS (foyda / xarajat) — faqat marja ruxsati bilan.
    """
    spent = [(sid, b) for sid, b in report.by_source.items() if b.spend > 0]
    if not spent:
        return [_item("campaign_no_spend", "low")]
    total_spend = sum((b.spend for _, b in spent), ZERO)
    total_leads = sum(b.leads for _, b in spent)
    avg_cpl = q2(total_spend / total_leads) if total_leads else None
    avg_roas = (
        (sum((b.profit for _, b in spent), ZERO) / total_spend).quantize(Decimal("0.01"))
        if show_margin
        else None
    )
    items: list[Advice] = []
    for sid, b in sorted(spent, key=lambda kv: -kv[1].spend):
        name = names.get(sid, "—") if sid else "—"
        if b.leads == 0:
            items.append(_item("campaign_no_leads", "high", name=name, spend=q2(b.spend)))
            continue
        cpl = q2(b.spend / b.leads)
        if show_margin and avg_roas is not None:
            roas = (b.profit / b.spend).quantize(Decimal("0.01"))
            if roas < 1:
                items.append(
                    _item(
                        "campaign_low_roas",
                        "high",
                        name=name,
                        roas=roas,
                        avg_roas=avg_roas,
                        spend=q2(b.spend),
                    )
                )
                continue
            if roas >= ROAS_SCALE or (roas >= 1 and avg_roas > 0 and roas >= avg_roas * CPL_HIGH):
                items.append(
                    _item("campaign_scale", "low", name=name, roas=roas, avg_roas=avg_roas)
                )
                continue
        if avg_cpl is not None and cpl > avg_cpl * CPL_HIGH:
            items.append(_item("campaign_high_cpl", "medium", name=name, cpl=cpl, avg_cpl=avg_cpl))
        elif not show_margin and avg_cpl is not None and cpl <= avg_cpl * CPL_LOW and b.won > 0:
            items.append(_item("campaign_cheap_leads", "low", name=name, cpl=cpl, avg_cpl=avg_cpl))
    return _sorted(items)


# --- Qarzdorlar ---------------------------------------------------------------------------------


def debts_advice(rows: Sequence[DebtRow]) -> list[Advice]:
    """Muddat guruhlari (0–30, 31–60, 60+) va eng katta qarzdorlar bo'yicha amallar."""
    if not rows:
        return []
    items: list[Advice] = []
    overdue = [r for r in rows if r.bucket != "current" and r.overdue_base > 0]
    total_overdue = sum((r.overdue_base for r in overdue), ZERO)
    for bucket, code, severity in (
        ("60_plus", "debts_60_plus", "high"),
        ("31_60", "debts_31_60", "medium"),
        ("0_30", "debts_0_30", "low"),
    ):
        group = [r for r in overdue if r.bucket == bucket]
        if group:
            items.append(
                _item(
                    code,
                    severity,
                    amount=q2(sum((r.overdue_base for r in group), ZERO)),
                    count=len(group),
                )
            )
    if overdue:
        top = sorted(overdue, key=lambda r: -r.overdue_base)
        biggest = top[0]
        share = ratio(biggest.overdue_base, total_overdue) or ZERO
        if len(overdue) > 1 and share >= DEBT_CONCENTRATION:
            items.append(
                _item(
                    "debts_concentration",
                    "medium",
                    name=biggest.contact_name,
                    amount=q2(biggest.overdue_base),
                    share=share,
                    days=biggest.max_days_overdue,
                )
            )
        items.append(
            _item(
                "debts_call_list",
                "low",
                names=", ".join(r.contact_name for r in top[:3]),
                count=min(3, len(top)),
                amount=q2(sum((r.overdue_base for r in top[:3]), ZERO)),
            )
        )
    else:
        items.append(
            _item(
                "debts_all_current",
                "low",
                amount=q2(sum((r.outstanding_base for r in rows), ZERO)),
                count=len(rows),
            )
        )
    return _sorted(items)


# --- Async qobiqlar (ruxsat endpointda + servis darajasida) -------------------------------------


async def _tenant(session: AsyncSession, principal: Principal) -> Tenant:
    tenant = await session.get(Tenant, principal.tenant_id)
    if tenant is None:
        raise NotFound()
    return tenant


def _out(tenant: Tenant, screen: str, items: list[Advice]) -> dict[str, Any]:
    return {"screen": screen, "currency": tenant.base_currency, "items": items}


async def for_kpi(
    session: AsyncSession, principal: Principal, period: date | None = None
) -> dict[str, Any]:
    # `kpi.team` doirani (own/team/all) va marjani (profit) o'zi kesadi.
    tenant = await _tenant(session, principal)
    rows = await kpi.team(session, principal, period)
    return _out(tenant, "kpi", kpi_advice(rows))


async def for_reports(
    session: AsyncSession, principal: Principal, start: date, end: date
) -> dict[str, Any]:
    if not principal.can("analytics.read"):
        raise PermissionDenied()
    tenant = await _tenant(session, principal)
    period = metrics.custom_period(start, end, tenant.timezone)
    report = await metrics.build(session, tenant.id, period)
    funnel = await sales_method.funnel(session, tenant.id, period.start, period.end)
    config = await settings.get_settings_for(session, tenant.id)
    items = funnel_advice(
        funnel,
        report,
        show_margin=resources.can_view_margin(principal),
        speed_limit_minutes=int(config["speed_to_lead_warn_minutes"]),
        speed_escalate_minutes=int(config["speed_to_lead_escalate_minutes"]),
    )
    return _out(tenant, "reports", items)


async def for_campaigns(
    session: AsyncSession, principal: Principal, start: date, end: date
) -> dict[str, Any]:
    if not principal.can("analytics.read"):
        raise PermissionDenied()
    tenant = await _tenant(session, principal)
    period = metrics.custom_period(start, end, tenant.timezone)
    report = await metrics.build(session, tenant.id, period)
    names = {sid: s["name"] for sid, s in (await metrics.source_names(session, tenant.id)).items()}
    if principal.can("ads.read"):
        # Manbaga bitta kampaniya bog'langan bo'lsa — kampaniya nomi (ekrandagi bilan bir xil).
        by_source: dict[UUID, list[str]] = {}
        for source_id, name in (
            await session.execute(
                select(AdCampaign.source_id, AdCampaign.name).where(
                    AdCampaign.tenant_id == tenant.id,
                    AdCampaign.deleted_at.is_(None),
                    AdCampaign.source_id.is_not(None),
                )
            )
        ).all():
            if source_id is not None:
                by_source.setdefault(source_id, []).append(name)
        for sid, campaign_names in by_source.items():
            if len(campaign_names) == 1:
                names[sid] = campaign_names[0]
    items = campaign_advice(report, names=names, show_margin=resources.can_view_margin(principal))
    return _out(tenant, "campaigns", items)


async def for_debts(session: AsyncSession, principal: Principal) -> dict[str, Any]:
    if not principal.can("credit.read"):
        raise PermissionDenied()
    tenant = await _tenant(session, principal)
    rows = await finance.debtors(session, tenant.id, today=tenant_today(tenant.timezone))
    return _out(tenant, "debts", debts_advice(rows))


# --- Panel uchun shablon ma'lumoti: mijoz turlari -----------------------------------------------

# Sotuv yo'llarida (`playbooks.client_kinds`) mijoz turi emas, yo'nalish belgisi bo'lib keladigan
# kod (`sales_method.pick_playbook` uni eksport bitimi uchun ishlatadi).
_PLAYBOOK_MARKERS = {"export"}


def merge_kinds(
    configured: Any, playbook_kinds: Iterable[Iterable[str]], used: Iterable[str | None]
) -> list[dict[str, Any]]:
    """Mijoz turlari: avval sozlama (`contact_kinds`: kodlar ro'yxati yoki `kod → {uz, ru, en}`),
    keyin shablondan kelgan sotuv yo'llaridagi turlar, keyin bazada ishlatilganlari."""
    result: dict[str, dict[str, Any]] = {}
    if isinstance(configured, dict):
        for code, name in configured.items():
            if isinstance(code, str) and code:
                result[code] = {"code": code, "name": name if isinstance(name, dict) else None}
    elif isinstance(configured, list):
        for entry in configured:
            if isinstance(entry, str) and entry:
                result.setdefault(entry, {"code": entry, "name": None})
            elif isinstance(entry, dict) and isinstance(entry.get("code"), str):
                name = entry.get("name")
                result.setdefault(
                    entry["code"],
                    {"code": entry["code"], "name": name if isinstance(name, dict) else None},
                )
    for kinds in playbook_kinds:
        for code in kinds or []:
            if code and code not in _PLAYBOOK_MARKERS:
                result.setdefault(code, {"code": code, "name": None})
    for code in used:
        if code:
            result.setdefault(code, {"code": code, "name": None})
    return list(result.values())


async def contact_kinds(session: AsyncSession, principal: Principal) -> list[dict[str, Any]]:
    """Shu kompaniyaning mijoz turlari (kod + ixtiyoriy tarjima). Faqat kodlar — maxfiy emas."""
    if not principal.can("crm.read"):
        raise PermissionDenied()
    tenant = await _tenant(session, principal)
    playbook_kinds = (
        await session.scalars(
            select(Playbook.client_kinds).where(
                Playbook.tenant_id == tenant.id, Playbook.deleted_at.is_(None)
            )
        )
    ).all()
    used: list[str | None] = []
    for model in (Contact, Company):
        used.extend(
            (
                await session.scalars(
                    select(model.kind)
                    .where(model.tenant_id == tenant.id, model.deleted_at.is_(None))
                    .distinct()
                    .order_by(model.kind)
                    .limit(50)
                )
            ).all()
        )
    configured = (tenant.settings or {}).get("contact_kinds")
    return merge_kinds(configured, playbook_kinds, used)
