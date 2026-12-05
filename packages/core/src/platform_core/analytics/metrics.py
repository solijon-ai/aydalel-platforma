"""Ko'rsatkichlar ta'riflari — bitta joyda (CLAUDE.md 7.6, 8).

| Ko'rsatkich      | Formula                                                              |
|------------------|----------------------------------------------------------------------|
| So'rovlar        | davr ichida yaratilgan bitimlar                                      |
| Konversiya       | davrda yaratilgan so'rovlardan yutilganlari / so'rovlar (kogorta)    |
| O'rtacha bitim   | sum(won.amount) / count(won) — davrda yopilgan (won) bitimlar        |
| CAC              | (reklama + jalb qilish xarajati) / yangi mijozlar                     |
| ROAS             | bitimlar foydasi / reklama xarajati                                  |
| Bitim foydasi    | sotuv − tannarx − chegirma − keshbek − yetkazish (deals.profit_amount) |
| Marja            | bitim foydasi / sotuv (gross)                                        |
| Sof foyda        | bitim foydasi − operatsion xarajatlar − reklama xarajati             |
| Sof pul oqimi    | kirim − qaytarilgan − xarajatlar (reklamasiz) − reklama xarajati     |
| Javob tezligi    | birinchi kiruvchi xabar → birinchi javob (ish vaqtida)                |
| Speed to lead    | so'rov yaratilishi → birinchi aloqa (daqiqa)                          |

Hammasi tenantning asosiy valyutasida; boshqa valyuta o'sha kundagi kurs bo'yicha o'giriladi.

Har bir xarajat bir marta ayiriladi:
- Reklama xarajatining yagona manbai — `ad_spend_daily` (sinxronlangan yoki qo'lda kiritilgan).
  `ads` turidagi xarajat yozuvlari shu summaning to'lovi hisoblanadi va sof foyda, CAC va pul
  oqimida qayta ayirilmaydi (ROAS ham faqat `ad_spend_daily`ga tayanadi). Platformadan tashqari
  reklama (banner, kanal posti) `ad-spend` orqali yoki `acquisition` turida kiritiladi.
- `cogs` turidagi xarajat (xomashyo) bitim tannarxida bor — sof foydadan qayta ayirilmaydi,
  pul oqimida esa (haqiqiy chiqim) hisoblanadi.
- Hamkor keshbeki (`cashback` kodli kategoriya, `partners.payout` yozadi) bitim foydasida
  allaqachon ayirilgan — sof foydadan qayta ayirilmaydi; pul oqimi va CAC'da hisoblanadi.
  Kod bo'yicha aniqlanadi: mavjud tenantlarda bu kategoriya turi `acquisition`.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.errors import ValidationFailed
from platform_core.models import Tenant
from platform_core.models.ads import AdCampaign, AdSpendDaily
from platform_core.models.crm import Contact, Deal, LeadSource, LostReason
from platform_core.models.finance import Expense, ExpenseCategory, Payment
from platform_core.models.inbox import Conversation
from platform_core.money import ZERO, q2, ratio
from platform_core.services import fx

# CAC'ga qo'shiladigan xarajat turlari. `ads` bu yerda yo'q: reklama `ad_spend` orqali kiradi.
ACQUISITION_KINDS = ("acquisition",)
# Bitim foydasida (tannarx) allaqachon bor — sof foydadan qayta ayirilmaydi.
COGS_KINDS = ("cogs",)
# `ad_spend` bilan bir xil pul — hech qayerda qayta ayirilmaydi.
ADS_KINDS = ("ads",)
# Hamkor keshbeki to'lovi (partners.payout) — bitim foydasidagi keshbek bilan bir xil pul.
CASHBACK_CATEGORY_CODE = "cashback"


@dataclass(frozen=True, slots=True)
class Period:
    start: datetime
    end: datetime
    label: str

    @property
    def days(self) -> int:
        return max(1, (self.end - self.start).days)

    def previous(self) -> Period:
        length = self.end - self.start
        return Period(self.start - length, self.start, f"prev:{self.label}")


def period_for(label: str, timezone: str, today: date | None = None) -> Period:
    """today | week | month | quarter | year — tenant vaqt zonasida, [boshlanish, oxir)."""
    tz = ZoneInfo(timezone)
    today = today or datetime.now(tz).date()
    if label == "today":
        start = today
    elif label == "week":
        start = today - timedelta(days=today.weekday())
    elif label == "month":
        start = today.replace(day=1)
    elif label == "quarter":
        start = today.replace(month=(today.month - 1) // 3 * 3 + 1, day=1)
    elif label == "year":
        start = today.replace(month=1, day=1)
    else:
        raise ValidationFailed("analytics.unknown_period")
    end = today + timedelta(days=1)
    return Period(datetime.combine(start, time(), tz), datetime.combine(end, time(), tz), label)


def custom_period(start: date, end: date, timezone: str) -> Period:
    tz = ZoneInfo(timezone)
    if end < start or (end - start).days > 731:
        raise ValidationFailed("analytics.bad_period")
    return Period(
        datetime.combine(start, time(), tz),
        datetime.combine(end + timedelta(days=1), time(), tz),
        "custom",
    )


class BaseConverter:
    """Summalarni asosiy valyutaga o'giradi (kurs keshlanadi; kurs yo'q bo'lsa — belgilanadi)."""

    def __init__(self, session: AsyncSession, tenant: Tenant) -> None:
        self.session = session
        self.tenant = tenant
        self.base = tenant.base_currency
        self.missing: set[str] = set()
        self._cache: dict[tuple[str, date], Decimal] = {}

    async def __call__(self, amount: Decimal, currency: str, day: date) -> Decimal:
        if currency == self.base or amount == 0:
            return amount
        key = (currency, day)
        if key not in self._cache:
            try:
                _, rate, _ = await fx.convert(
                    self.session, self.tenant.id, Decimal(1), currency, self.base, day
                )
            except ValidationFailed:
                self.missing.add(currency)
                rate = Decimal(0)
            self._cache[key] = rate
        return q2(amount * self._cache[key])


@dataclass
class Bucket:
    # Davrda yaratilgan so'rovlar (kogorta).
    leads: int = 0
    # Kogortadan hozir yutilgan holatdagilar — konversiya surati (≤ leads).
    leads_won: int = 0
    # Davrda yopilgan bitimlar (qaysi davrda yaratilganidan qat'i nazar) — tushum shulardan.
    won: int = 0
    lost: int = 0
    revenue: Decimal = ZERO
    gross: Decimal = ZERO
    profit: Decimal = ZERO
    spend: Decimal = ZERO
    quantity: Decimal = ZERO

    @property
    def conversion(self) -> Decimal | None:
        """won / leads bitta kogortada: 100% dan oshmaydi."""
        return ratio(self.leads_won, self.leads)

    def out(self, *, show_margin: bool) -> dict[str, Any]:
        data: dict[str, Any] = {
            "leads": self.leads,
            "won": self.won,
            "lost": self.lost,
            "leads_won": self.leads_won,
            "conversion": _s(self.conversion),
            "revenue": str(q2(self.revenue)),
            "avg_deal": _s(q2(self.revenue / self.won) if self.won else None),
            "spend": str(q2(self.spend)),
            "cpl": _s(q2(self.spend / self.leads) if self.leads and self.spend else None),
            "quantity": str(self.quantity),
        }
        if show_margin:
            data["profit"] = str(q2(self.profit))
            data["margin"] = _s(ratio(self.profit, self.gross) if self.gross else None)
            data["roas"] = _s(
                (self.profit / self.spend).quantize(Decimal("0.01")) if self.spend else None
            )
        return data


def _s(value: Decimal | None) -> str | None:
    return None if value is None else str(value)


@dataclass
class Report:
    period: Period
    currency: str
    totals: Bucket = field(default_factory=Bucket)
    by_source: dict[UUID | None, Bucket] = field(default_factory=dict)
    by_owner: dict[UUID | None, Bucket] = field(default_factory=dict)
    by_market: dict[str, Bucket] = field(default_factory=dict)
    cash_in: Decimal = ZERO
    refunds: Decimal = ZERO
    # Barcha yozilgan xarajatlar (ko'rsatish uchun); quyidagilar uning qismlari.
    expenses: Decimal = ZERO
    acquisition_expenses: Decimal = ZERO
    ads_expenses: Decimal = ZERO
    cogs_expenses: Decimal = ZERO
    cashback_expenses: Decimal = ZERO
    ad_spend: Decimal = ZERO
    new_customers: int = 0
    avg_first_response_seconds: int | None = None
    avg_speed_to_lead_minutes: int | None = None
    lost_by_category: dict[str, int] = field(default_factory=dict)
    fx_missing: set[str] = field(default_factory=set)

    @property
    def operating_expenses(self) -> Decimal:
        """Bitim foydasi va `ad_spend`da yo'q xarajatlar (oylik, ijara, jalb qilish...)."""
        return self.expenses - self.ads_expenses - self.cogs_expenses - self.cashback_expenses

    @property
    def cac(self) -> Decimal | None:
        """(reklama + jalb qilish xarajati) / yangi mijozlar; yangi mijoz yo'q bo'lsa None."""
        spend = self.ad_spend + self.acquisition_expenses
        return q2(spend / self.new_customers) if self.new_customers and spend else None

    @property
    def net_profit(self) -> Decimal:
        # Tannarx va keshbek bitim foydasida, reklama `ad_spend`da — ular qayta ayirilmaydi.
        return q2(self.totals.profit - self.operating_expenses - self.ad_spend)

    @property
    def net_cash(self) -> Decimal:
        """Sof pul oqimi: kirim − qaytarilgan − xarajatlar − reklama xarajati (foyda emas).

        Har bir haqiqiy chiqim bir marta: xomashyo va keshbek to'lovi shu yerda hisoblanadi,
        `ads` turidagi xarajat esa `ad_spend` bilan bir xil pul bo'lgani uchun olib tashlanadi.
        """
        return q2(self.cash_in - self.refunds - (self.expenses - self.ads_expenses) - self.ad_spend)


async def build(
    session: AsyncSession,
    tenant_id: UUID,
    period: Period,
    *,
    owner_filter: ColumnElement[bool] | None = None,
) -> Report:
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        raise ValidationFailed()
    to_base = BaseConverter(session, tenant)
    report = Report(period=period, currency=tenant.base_currency)

    def bucket(store: dict[Any, Bucket], key: Any) -> Bucket:
        return store.setdefault(key, Bucket())

    conditions: list[ColumnElement[bool]] = [Deal.tenant_id == tenant_id, Deal.deleted_at.is_(None)]
    if owner_filter is not None:
        conditions.append(owner_filter)

    created = (
        await session.scalars(
            select(Deal).where(
                *conditions, Deal.created_at >= period.start, Deal.created_at < period.end
            )
        )
    ).all()
    for deal in created:
        for target in (
            report.totals,
            bucket(report.by_source, deal.source_id),
            bucket(report.by_owner, deal.owner_id),
            bucket(report.by_market, deal.market),
        ):
            target.leads += 1
            # Konversiya kogortasi (sales_method.funnel kabi): shu davr so'rovlaridan yutilganlar.
            if deal.stage_kind == "won":
                target.leads_won += 1
    speeds = [
        (d.first_contact_at - d.created_at).total_seconds() / 60
        for d in created
        if d.first_contact_at is not None
    ]
    report.avg_speed_to_lead_minutes = int(sum(speeds) / len(speeds)) if speeds else None

    closed = (
        await session.scalars(
            select(Deal).where(
                *conditions,
                Deal.closed_at >= period.start,
                Deal.closed_at < period.end,
                Deal.stage_kind.in_(("won", "lost")),
            )
        )
    ).all()
    lost_reasons: dict[UUID, str] = dict(
        (
            await session.execute(
                select(LostReason.id, LostReason.category).where(LostReason.tenant_id == tenant_id)
            )
        ).all()
    )
    for deal in closed:
        targets = (
            report.totals,
            bucket(report.by_source, deal.source_id),
            bucket(report.by_owner, deal.owner_id),
            bucket(report.by_market, deal.market),
        )
        if deal.stage_kind == "lost":
            for target in targets:
                target.lost += 1
            category = (
                lost_reasons.get(deal.lost_reason_id, "other") if deal.lost_reason_id else "other"
            )
            report.lost_by_category[category] = report.lost_by_category.get(category, 0) + 1
            continue
        day = (deal.won_at or deal.closed_at or deal.created_at).date()
        revenue = await to_base(deal.amount, deal.currency, day)
        gross = await to_base(deal.gross_amount, deal.currency, day)
        profit = await to_base(deal.profit_amount, deal.currency, day)
        for target in targets:
            target.won += 1
            target.revenue += revenue
            target.gross += gross
            target.profit += profit
            target.quantity += deal.quantity_total

    spend_rows = (
        await session.execute(
            select(
                AdSpendDaily.day, AdSpendDaily.spend, AdSpendDaily.currency, AdCampaign.source_id
            )
            .join(AdCampaign, AdCampaign.id == AdSpendDaily.campaign_id)
            .where(
                AdSpendDaily.tenant_id == tenant_id,
                AdSpendDaily.day >= period.start.date(),
                AdSpendDaily.day < period.end.date(),
                AdSpendDaily.deleted_at.is_(None),
            )
        )
    ).all()
    for day, spend, currency, source_id in spend_rows:
        amount = await to_base(spend, currency, day)
        report.ad_spend += amount
        bucket(report.by_source, source_id).spend += amount
    report.totals.spend = report.ad_spend

    payments = (
        await session.execute(
            select(Payment.direction, func.coalesce(func.sum(Payment.amount_base), 0))
            .where(
                Payment.tenant_id == tenant_id,
                Payment.status.in_(("completed", "refunded")),
                Payment.received_at >= period.start,
                Payment.received_at < period.end,
                Payment.deleted_at.is_(None),
            )
            .group_by(Payment.direction)
        )
    ).all()
    for direction, total in payments:
        if direction == "in":
            report.cash_in = q2(Decimal(total))
        else:
            report.refunds = q2(Decimal(total))

    expense_rows = (
        await session.execute(
            select(
                ExpenseCategory.kind,
                Expense.category_code,
                func.coalesce(func.sum(Expense.amount_base), 0),
            )
            .join(
                ExpenseCategory,
                (ExpenseCategory.code == Expense.category_code)
                & (ExpenseCategory.tenant_id == Expense.tenant_id)
                & ExpenseCategory.deleted_at.is_(None),
                isouter=True,
            )
            .where(
                Expense.tenant_id == tenant_id,
                Expense.spent_on >= period.start.date(),
                Expense.spent_on < period.end.date(),
                Expense.deleted_at.is_(None),
            )
            .group_by(ExpenseCategory.kind, Expense.category_code)
        )
    ).all()
    for kind, code, total in expense_rows:
        amount = Decimal(total)
        report.expenses += amount
        # Har bir qator bitta guruhga tushadi: keshbek kodi turidan ustun (eski tenantlarda
        # uning turi `acquisition`), shuning uchun hech narsa ikki marta ayirilmaydi.
        if code == CASHBACK_CATEGORY_CODE:
            report.cashback_expenses += amount
        elif kind in ADS_KINDS:
            report.ads_expenses += amount
        elif kind in COGS_KINDS:
            report.cogs_expenses += amount
        if code == CASHBACK_CATEGORY_CODE or kind in ACQUISITION_KINDS:
            report.acquisition_expenses += amount

    # Yangi mijoz — birinchi xaridi shu davrga tushgan kontakt (yagona ta'rif, zaxira yo'q).
    report.new_customers = int(
        await session.scalar(
            select(func.count())
            .select_from(Contact)
            .where(
                Contact.tenant_id == tenant_id,
                Contact.first_purchase_at >= period.start,
                Contact.first_purchase_at < period.end,
                Contact.deleted_at.is_(None),
            )
        )
        or 0
    )

    response = await session.scalar(
        select(func.avg(Conversation.first_response_seconds)).where(
            Conversation.tenant_id == tenant_id,
            Conversation.created_at >= period.start,
            Conversation.created_at < period.end,
            Conversation.first_response_seconds.is_not(None),
        )
    )
    report.avg_first_response_seconds = int(response) if response is not None else None
    report.fx_missing = to_base.missing
    return report


async def source_names(session: AsyncSession, tenant_id: UUID) -> dict[UUID, dict[str, str]]:
    rows = await session.execute(
        select(LeadSource.id, LeadSource.name, LeadSource.channel, LeadSource.code).where(
            LeadSource.tenant_id == tenant_id
        )
    )
    return {r.id: {"name": r.name, "channel": r.channel, "code": r.code} for r in rows}


def report_out(
    report: Report, *, show_margin: bool, sources: dict[UUID, dict[str, str]]
) -> dict[str, Any]:
    totals = report.totals.out(show_margin=show_margin)
    data: dict[str, Any] = {
        "period": {
            "label": report.period.label,
            "start": report.period.start.isoformat(),
            "end": report.period.end.isoformat(),
        },
        "currency": report.currency,
        "totals": totals,
        "cash_in": str(report.cash_in),
        "refunds": str(report.refunds),
        "expenses": str(q2(report.expenses)),
        "ad_spend": str(q2(report.ad_spend)),
        "net_cash": str(report.net_cash),
        "new_customers": report.new_customers,
        "cac": _s(report.cac),
        "avg_first_response_seconds": report.avg_first_response_seconds,
        "avg_speed_to_lead_minutes": report.avg_speed_to_lead_minutes,
        "lost_by_category": report.lost_by_category,
        "by_source": [
            {
                "source_id": str(sid) if sid else None,
                **(
                    (sources.get(sid) if sid else None)
                    or {"name": "—", "channel": "unknown", "code": ""}
                ),
                **b.out(show_margin=show_margin),
            }
            for sid, b in sorted(report.by_source.items(), key=lambda kv: -kv[1].revenue)
        ],
        "by_owner": [
            {"owner_id": str(oid) if oid else None, **b.out(show_margin=show_margin)}
            for oid, b in sorted(report.by_owner.items(), key=lambda kv: -kv[1].revenue)
        ],
        "by_market": [
            {"market": market, **b.out(show_margin=show_margin)}
            for market, b in sorted(report.by_market.items())
        ],
        "fx_missing": sorted(report.fx_missing),
    }
    if show_margin:
        data["net_profit"] = str(report.net_profit)
    return data
