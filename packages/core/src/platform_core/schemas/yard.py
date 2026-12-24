"""«Mening hovlim» — mijoz loyihasi (zona → o'lcham → mahsulot → taxminiy smeta)."""

from __future__ import annotations

from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from platform_core.schemas.ads import Attribution, Consent
from platform_core.schemas.common import Code, In, Name, RawPhone, ShortText

YardLang = Literal["uz", "ru", "en", "tr", "zh"]
ZoneKind = Literal["area", "length", "steps"]


# --- Sozlama (shablon ma'lumoti: `settings.yard_planner`) ----------------------------------------


class YardZoneSetting(BaseModel):
    """Zona: nomi (tarjimalar), o'lchov turi va qaysi kategoriyadagi mahsulotlar mos keladi."""

    code: Code
    kind: ZoneKind = "area"
    name: dict[str, str] = Field(default_factory=dict)
    categories: list[str] = Field(default_factory=list, max_length=20)


class YardSettings(BaseModel):
    zones: list[YardZoneSetting] = Field(default_factory=list, max_length=20)
    # Kesish va sinish uchun zaxira foizi — texnolog tasdiqlagan qiymat (0 — qo'shilmaydi).
    waste_pct: Decimal = Field(default=Decimal("0"), ge=0, le=50)
    # Mahsulot qalinligi qaysi atributda (sm) — og'irlik shundan hisoblanadi.
    thickness_attribute: str = "thickness_cm"
    # "Bepul o'lchab berish" tugmasi ko'rsatiladimi.
    measure_visit: bool = True


# --- So'rovlar ------------------------------------------------------------------------------------


class YardZoneIn(In):
    """Bitta zona: tanlangan mahsulot va o'lchami (turiga qarab maydonlar)."""

    code: Code
    sku: str | None = Field(default=None, max_length=80)
    area_m2: Decimal | None = Field(default=None, gt=0, le=100_000)
    length_m: Decimal | None = Field(default=None, gt=0, le=10_000)
    width_m: Decimal | None = Field(default=None, gt=0, le=1_000)
    count: int | None = Field(default=None, ge=1, le=1_000)
    depth_m: Decimal | None = Field(default=None, gt=0, le=5)


class YardEstimateIn(In):
    lang: YardLang = "uz"
    zones: list[YardZoneIn] = Field(min_length=1, max_length=12)


class YardTelegramIn(In):
    """Mini App bot ichida ochilganda: imzo shu kanal (mijozlar boti) tokeni bilan tekshiriladi."""

    init_data: str = Field(min_length=1, max_length=8192)
    channel_id: UUID


class YardSubmitIn(YardEstimateIn):
    name: Name
    phone: RawPhone
    city: ShortText | None = None
    message: str | None = Field(default=None, max_length=2000)
    measure_visit: bool = False
    attribution: Attribution = Field(default_factory=Attribution)
    consent: Consent = Field(default_factory=Consent)
    telegram: YardTelegramIn | None = None
    # Bot tuzog'i: odam ko'rmaydigan maydon.
    website: str | None = Field(default=None, max_length=200)


# --- Javoblar -------------------------------------------------------------------------------------


class YardProductOut(BaseModel):
    sku: str
    name: str
    unit: str
    category: str | None = None
    thickness_cm: str | None = None
    photo: str | None = None
    attributes: list[str] = Field(default_factory=list)
    price_from: dict[str, str] = Field(default_factory=dict)


class YardZoneOut(BaseModel):
    code: str
    kind: ZoneKind
    name: str
    products: list[YardProductOut]


class YardConfigOut(BaseModel):
    zones: list[YardZoneOut]
    waste_pct: str
    measure_visit: bool


class YardZoneResultOut(BaseModel):
    code: str
    name: str
    sku: str | None = None
    product: str | None = None
    # Mijoz kiritgan o'lchamdan: m², metr, dona (zonaning turiga qarab).
    area_m2: str | None = None
    length_m: str | None = None
    count: int | None = None
    # Mahsulot birligidagi miqdor (zaxira bilan); hisoblab bo'lmasa — None (menejer aniqlaydi).
    quantity: str | None = None
    unit: str | None = None
    unit_price: dict[str, str] = Field(default_factory=dict)
    total: dict[str, str] = Field(default_factory=dict)
    weight_kg: str | None = None


class YardEstimateOut(BaseModel):
    zones: list[YardZoneResultOut]
    totals: dict[str, str]
    # Narxi yoki miqdori yo'q zona bor — jami to'liq emas ("menejer aytadi").
    price_partial: bool
    weight_kg: str | None
    weight_partial: bool
    pallets: int
    vehicle: str | None
    vehicles_needed: int
    waste_pct: str


class YardSubmitOut(BaseModel):
    ok: bool = True
    reference: str
    # Smeta PDF mijozning Telegram chatiga yuborildi (faqat bot ichidan ochilganda).
    pdf_sent: bool = False
