"""Modulli uylar sxemalari (CLAUDE.md 7.18)."""

from __future__ import annotations

from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, PlainSerializer, field_validator

from platform_core.money import Currency, Percent, PositiveMoney
from platform_core.schemas.ads import Attribution, Consent
from platform_core.schemas.common import (
    Code,
    ContentLanguage,
    Country,
    Email,
    In,
    Localized,
    Name,
    RawPhone,
    ShortText,
)

Area = Annotated[
    Decimal,
    Field(max_digits=10, decimal_places=2, gt=0),
    PlainSerializer(lambda v: format(v, "f"), return_type=str, when_used="json"),
]
PhotoKey = Annotated[str, Field(min_length=10, max_length=300)]


class HouseOptionIn(In):
    """Qo'shimcha variant (masalan, ayvon, isitish tizimi): narx uy narxiga qo'shiladi."""

    code: Code
    name: Localized
    price: PositiveMoney


class HouseTypeIn(In):
    code: Code
    name: Localized
    description: dict[ContentLanguage, Annotated[str, Field(max_length=4000)]] = Field(
        default_factory=dict
    )
    area_m2: Area
    rooms: int = Field(default=0, ge=0, le=50)
    floors: int = Field(default=1, ge=1, le=10)
    base_price: PositiveMoney
    currency: Currency
    options: list[HouseOptionIn] = Field(default_factory=list, max_length=50)
    photo_keys: list[PhotoKey] = Field(default_factory=list, max_length=20)
    is_public: bool = True
    active: bool = True
    position: int = Field(default=0, ge=0, le=10000)

    @field_validator("options")
    @classmethod
    def _unique_codes(cls, value: list[HouseOptionIn]) -> list[HouseOptionIn]:
        codes = [o.code for o in value]
        if len(codes) != len(set(codes)):
            raise ValueError("variant kodlari takrorlanmasin")
        return value


class HousePlanIn(In):
    """Bo'lib to'lash rejasi: muddat (oy), boshlang'ich to'lov va ustama foizi."""

    code: Code
    name: Localized
    months: int = Field(ge=0, le=120)
    down_payment_pct: Percent = Decimal(0)
    markup_pct: Percent = Decimal(0)
    house_type_id: UUID | None = None
    active: bool = True
    position: int = Field(default=0, ge=0, le=10000)


class HouseCalcIn(In):
    house_type: Code
    options: list[Code] = Field(default_factory=list, max_length=50)
    plan: Code | None = None


class HouseQuoteOut(BaseModel):
    house_type: str
    name: str
    currency: str
    base_price: str
    options: list[dict[str, str]]
    price: str
    plan: str | None = None
    plan_name: str | None = None
    months: int = 0
    down_payment: str
    financed: str
    markup: str
    total: str
    monthly_payment: str | None = None
    last_payment: str | None = None


class PublicHouseOption(BaseModel):
    code: str
    name: str
    price: str


class PublicHouseType(BaseModel):
    code: str
    name: str
    description: str
    area_m2: str
    rooms: int
    floors: int
    price_from: str
    currency: str
    options: list[PublicHouseOption]
    photos: list[str]


class PublicHousePlan(BaseModel):
    code: str
    name: str
    months: int
    down_payment_pct: str
    markup_pct: str
    house_type: str | None = None


class PublicHousesOut(BaseModel):
    types: list[PublicHouseType]
    plans: list[PublicHousePlan]


class HouseRequestIn(In):
    """Saytdan uy so'rovi: tanlangan tur, variantlar va reja → bitim (manba bilan)."""

    house_type: Code
    options: list[Code] = Field(default_factory=list, max_length=50)
    plan: Code | None = None
    name: Name
    phone: RawPhone | None = None
    email: Email | None = None
    country: Country | None = None
    city: ShortText | None = None
    message: str | None = Field(default=None, max_length=2000)
    lang: Literal["uz", "ru", "en", "tr", "zh"] = "uz"
    partner_code: str | None = Field(default=None, max_length=32, pattern=r"^[A-Za-z0-9-]+$")
    attribution: Attribution = Field(default_factory=Attribution)
    consent: Consent = Field(default_factory=Consent)
    website: str | None = Field(default=None, max_length=200)
