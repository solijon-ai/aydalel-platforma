"""Analitika javob sxemalari: direktor ekrani, hisobot, trend, sotuv voronkasi.

Servislar lug'at qaytaradi; bu sxemalar uning aniq shaklini OpenAPI'ga chiqaradi. Summalar va
ulushlar — `Decimal` (JSON'da satr). Maxfiy maydonlar (`profit`, `margin`, `roas`,
`net_profit`) ruxsatsiz rolga umuman qaytarilmaydi: endpointlar `response_model_exclude_unset`
bilan ishlaydi, shuning uchun bu maydonlar standart qiymat bilan qayta qo'shilmaydi.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class BucketOut(BaseModel):
    leads: int
    won: int
    lost: int
    conversion: Decimal | None
    revenue: Decimal
    avg_deal: Decimal | None
    spend: Decimal
    cpl: Decimal | None
    quantity: Decimal
    # `finance.view_margin` bo'lsagina:
    profit: Decimal | None = None
    margin: Decimal | None = None
    roas: Decimal | None = None


# Kalit maydonlar qatorning boshida turadi (servis lug'atidagi tartib): `Class(BucketOut, _Key)`.
class _SourceKey(BaseModel):
    source_id: UUID | None
    name: str
    channel: str
    code: str


class _OwnerKey(BaseModel):
    owner_id: UUID | None


class _MarketKey(BaseModel):
    market: str


class SourceBucketOut(BucketOut, _SourceKey):
    pass


class OwnerBucketOut(BucketOut, _OwnerKey):
    pass


class MarketBucketOut(BucketOut, _MarketKey):
    pass


class ReportPeriodOut(BaseModel):
    label: str
    start: str
    end: str


class ReportOut(BaseModel):
    period: ReportPeriodOut
    currency: str
    totals: BucketOut
    cash_in: Decimal
    refunds: Decimal
    expenses: Decimal
    ad_spend: Decimal
    # Sof pul oqimi: kirim − qaytarilgan − xarajatlar − reklama
    net_cash: Decimal = Decimal(0)
    new_customers: int
    cac: Decimal | None
    avg_first_response_seconds: int | None
    avg_speed_to_lead_minutes: int | None
    lost_by_category: dict[str, int]
    by_source: list[SourceBucketOut]
    by_owner: list[OwnerBucketOut]
    by_market: list[MarketBucketOut]
    fx_missing: list[str]
    # `finance.view_margin` bo'lsagina:
    net_profit: Decimal | None = None


class DirectorOwnerOut(OwnerBucketOut):
    name: str | None


class DirectorPreviousOut(BaseModel):
    """Oldingi (taqqoslanadigan) davr qiymatlari — o'zgarish foizi yonida ko'rsatish uchun."""

    start: str
    end: str
    leads: int
    won: int
    revenue: Decimal
    cash_in: Decimal
    # `finance.view_margin` bo'lsagina:
    profit: Decimal | None = None


class DirectorCompareOut(BaseModel):
    """Oldingi davrga nisbatan o'zgarish (ulush); oldingi davr nol bo'lsa — null."""

    leads: Decimal | None
    won: Decimal | None
    revenue: Decimal | None
    cash_in: Decimal | None
    # `finance.view_margin` bo'lsagina:
    profit: Decimal | None = None
    # Oldingi davrning o'zi (qiymatlar va sanalar)
    previous: DirectorPreviousOut | None = None


class SpeedNormOut(BaseModel):
    """So'rovga javob me'yori (daqiqa): `warn` dan oshsa — ogohlantirish, `escalate` dan — jiddiy."""

    warn: int
    escalate: int


class DirectorDebtOut(BaseModel):
    contact_id: UUID
    name: str
    overdue: Decimal
    outstanding: Decimal
    days: int


class DirectorDebtsOut(BaseModel):
    aging: dict[str, Decimal]
    overdue_total: Decimal
    top: list[DirectorDebtOut]


class RecommendationOut(BaseModel):
    code: str
    severity: Literal["high", "medium", "low"]
    params: dict[str, str | int]


class OpenStageOut(BaseModel):
    stage_id: UUID
    name: dict[str, str]
    count: int
    amount: Decimal


class OpenPipelineOut(BaseModel):
    count: int
    amount: Decimal
    stages: list[OpenStageOut] = []


class CompanyPlanOut(BaseModel):
    """Joriy oy sotuv rejasi (kompaniya bo'yicha)."""

    period: str
    target: Decimal
    fact: Decimal
    forecast: Decimal


class FunnelStageOut(BaseModel):
    code: Literal["leads", "scheduled", "held", "offered", "won"]
    count: int
    rate: Decimal | None


class FunnelOut(BaseModel):
    stages: list[FunnelStageOut]
    show_rate: Decimal | None
    offer_rate: Decimal | None
    close_rate: Decimal | None
    cash_collected: Decimal | None
    # So'rovlar `min_leads` dan kam bo'lsa "tor joy" xulosasi chiqarilmaydi (null).
    bottleneck: Literal["scheduled", "held", "offered", "won"] | None
    min_leads: int = 20


class RadarLotOut(BaseModel):
    id: UUID
    title: str
    region: str | None
    # Asosiy valyutada; e'lon qilinmagan yoki kursi yo'q bo'lsa — null
    amount: Decimal | None
    days_left: int
    # Mos kelish bahosi, 0–10
    score: int
    participating: bool


class DirectorRadarOut(BaseModel):
    """Muddati o'tmagan ochiq tenderlar: jami soni va summasi, eng mos lotlar."""

    count: int
    amount: Decimal
    lots: list[RadarLotOut]


class DirectorOut(ReportOut):
    by_owner: list[DirectorOwnerOut]  # type: ignore[assignment]
    compare: DirectorCompareOut
    debts: DirectorDebtsOut
    recommendations: list[RecommendationOut]
    open_pipeline: OpenPipelineOut
    speed_norm: SpeedNormOut | None = None
    # Bitim yuritadigan faol xodimlar soni (rolida `deals.manage`)
    sales_team: int | None = None
    # Joriy oyning kompaniya sotuv rejasi; belgilanmagan bo'lsa — null
    plan: CompanyPlanOut | None = None
    # Davrda kelgan so'rovlar voronkasi: so'rov → uchrashuv → taklif → sotuv
    funnel: FunnelOut | None = None
    # `radar.read` bo'lsagina:
    radar: DirectorRadarOut | None = None


class TrendPointOut(BaseModel):
    # Guruh boshi: kun, hafta (dushanba) yoki oy (1-kuni)
    day: date
    leads: int
    won: int
    revenue: Decimal
    cash: Decimal
    # Chiqim: xarajatlar + reklama + mijozlarga qaytarilgan pul
    outflow: Decimal = Decimal(0)
    # `finance.view_margin` bo'lsagina:
    profit: Decimal | None = None
