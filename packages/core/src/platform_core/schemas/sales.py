"""Sotuv metodikasi, KPI, telefoniya va dala savdosi sxemalari."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from platform_core.money import Currency, PositiveMoney
from platform_core.schemas.common import Code, In, Localized, LongText, Name, ShortText


class PlaybookStep(BaseModel):
    code: Code
    title: Localized
    hint: dict[str, str] = Field(default_factory=dict)


class PlaybookIn(In):
    code: Code
    name: Localized
    client_kinds: list[Code] = Field(default_factory=list, max_length=20)
    steps: list[PlaybookStep] = Field(min_length=1, max_length=20)
    is_default: bool = False
    active: bool = True


class ObjectionIn(In):
    code: Code
    category: Literal["time", "money", "fit", "authority", "other"]
    title: Localized
    responses: dict[str, list[str]] = Field(default_factory=dict, max_length=5)
    position: int = Field(default=0, ge=0, le=1000)
    active: bool = True


class OfferIn(In):
    code: Code
    kind: Literal["guarantee", "free_service", "bundle", "discount", "other"]
    title: Localized
    description: dict[str, str] = Field(default_factory=dict, max_length=5)
    active: bool = True


class AppointmentIn(In):
    deal_id: UUID | None = None
    contact_id: UUID | None = None
    owner_id: UUID | None = None
    kind: Literal["meeting", "showroom", "visit", "measurement", "trial", "call", "other"] = (
        "meeting"
    )
    scheduled_at: datetime
    status: Literal["scheduled", "held", "no_show", "canceled"] = "scheduled"
    result: LongText | None = None


class ScriptStepIn(In):
    step_code: Code
    done: bool
    note: LongText | None = None


class ScriptStepOut(BaseModel):
    code: str
    title: str
    hint: str
    done: bool
    note: str | None = None


class ScriptOut(BaseModel):
    playbook_code: str | None
    steps: list[ScriptStepOut]


class KpiPlanIn(In):
    period: date
    membership_id: UUID | None = None
    channel: Code | None = None
    metric: Literal["leads", "contracts", "quantity", "revenue", "profit", "visits", "calls"]
    target: Decimal = Field(ge=0, max_digits=18, decimal_places=3)


class CompensationIn(In):
    membership_id: UUID
    hired_on: date
    base_salary: PositiveMoney = Decimal(0)
    currency: Currency
    scheme: dict[str, Any] = Field(default_factory=dict, max_length=20)


class BonusIn(In):
    status: Literal["calculated", "approved", "paid"]


class KpiMeOut(BaseModel):
    period: str
    plan: dict[str, str | None]
    fact: dict[str, str]
    progress: dict[str, str | None]
    forecast: dict[str, str]
    rank: int | None
    bonus: dict[str, Any]


class CallScoreIn(In):
    call_id: UUID | None = None
    conversation_id: UUID | None = None
    membership_id: UUID | None = None
    score: int = Field(ge=0, le=100)
    steps: dict[str, bool] = Field(default_factory=dict, max_length=20)
    advice: LongText | None = None


class SiteObjectIn(In):
    name: Name
    lat: Decimal = Field(ge=-90, le=90, max_digits=9, decimal_places=6)
    lng: Decimal = Field(ge=-180, le=180, max_digits=9, decimal_places=6)
    address: ShortText | None = None
    status: Literal["new", "visited", "offer", "contract"] = "new"
    contact_id: UUID | None = None
    deal_id: UUID | None = None
    owner_id: UUID | None = None
    notes: LongText | None = None


class VisitIn(In):
    client_ref: UUID
    deal_id: UUID | None = None
    contact_id: UUID | None = None
    site_object_id: UUID | None = None
    # GPS bo'lmasa (yopiq bino, ruxsat berilmagan): `object` — koordinata tanlangan obyektdan
    # serverda olinadi; `none` — joylashuvsiz. Berilmasa: lat/lng bor → gps, aks holda obyekt/none.
    location_source: Literal["gps", "object", "none"] | None = None
    lat: Decimal | None = Field(default=None, ge=-90, le=90, max_digits=9, decimal_places=6)
    lng: Decimal | None = Field(default=None, ge=-180, le=180, max_digits=9, decimal_places=6)
    accuracy_m: int | None = Field(default=None, ge=0, le=100000)
    result: Literal["met", "not_met", "offer", "contract", "other"]
    notes: LongText | None = None
    next_step: ShortText | None = None
    next_step_at: datetime | None = None
    photo_keys: list[str] = Field(default_factory=list, max_length=20)
    visited_at: datetime


class TelephonyEvent(BaseModel):
    """Provayderga bog'liq bo'lmagan qo'ng'iroq hodisasi (ulagich shunga aylantiradi)."""

    event: Literal["call.started", "call.ended"] = "call.ended"
    call_id: str = Field(min_length=1, max_length=200)
    direction: Literal["in", "out"]
    from_phone: str | None = Field(default=None, alias="from", max_length=40)
    to_phone: str | None = Field(default=None, alias="to", max_length=40)
    status: Literal["answered", "missed", "busy", "failed", "ringing"]
    started_at: datetime
    duration: int = Field(default=0, ge=0)
    recording_url: str | None = Field(default=None, max_length=2000)
    extension: str | None = Field(default=None, max_length=40)

    model_config = {"populate_by_name": True}


class KpiTeamRowOut(BaseModel):
    """Reyting qatori. `fact`/`plan` kalitlari — ko'rsatkich kodlari; `profit` faqat
    `finance.view_margin` bilan."""

    membership_id: UUID
    name: str
    fact: dict[str, Decimal]
    plan: dict[str, Decimal]
    forecast: dict[str, Decimal] = {}


class RouteStopOut(BaseModel):
    site_object_id: UUID
    name: str
    lat: float
    lng: float
    status: str
    task_id: UUID | None
    distance_km: float
