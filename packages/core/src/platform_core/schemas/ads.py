"""Reklama, atributsiya va sayt sxemalari."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, JsonValue

from platform_core.money import Currency, PositiveMoney
from platform_core.schemas.common import Email, In, Market, Name, RawPhone, ShortText


class AdAccountIn(In):
    platform: Literal["meta", "google", "tiktok", "yandex", "telegram", "other"]
    external_id: ShortText
    name: Name
    currency: Currency
    market: Market = "domestic"
    integration_id: UUID | None = None
    active: bool = True


AudienceKind = Literal["buyers", "high_ltv", "at_risk", "churned"]


class AdAudienceIn(In):
    """Savdo → marketing (7.16): Meta Custom Audience. `high_ltv` — eng foydali `top_pct`%
    xaridorlar (lookalike urug'i); `lookalike_country` berilsa, shu urug'dan lookalike yaratiladi."""

    ad_account_id: UUID
    kind: AudienceKind
    name: Name
    top_pct: int = Field(default=20, ge=1, le=100)
    lookalike_country: str | None = Field(default=None, pattern=r"^[A-Z]{2}$")
    lookalike_ratio: Decimal | None = Field(default=None, ge=Decimal("0.01"), le=Decimal("0.20"))
    auto_sync: bool = True


class AudienceSyncOut(BaseModel):
    id: UUID
    status: str
    member_count: int
    external_id: str | None
    lookalike_external_id: str | None
    last_error: str | None


class AdCampaignIn(In):
    ad_account_id: UUID
    external_id: ShortText
    name: Name
    status: Literal["active", "paused", "archived"] = "active"
    market: Market = "domestic"
    utm_campaign: ShortText | None = None


class AdSpendIn(In):
    """Qo'lda kiritish (masalan, Telegram Ads yoki bloger) — API'si yo'q kanallar uchun."""

    campaign_id: UUID
    day: date
    impressions: int = Field(default=0, ge=0)
    clicks: int = Field(default=0, ge=0)
    spend: PositiveMoney
    currency: Currency
    platform_leads: int = Field(default=0, ge=0)


class SocialStatsIn(In):
    platform: Literal[
        "instagram", "facebook", "telegram", "linkedin", "youtube", "tiktok", "site", "google_maps"
    ]
    account_ref: ShortText
    day: date
    followers: int = Field(default=0, ge=0)
    reach: int = Field(default=0, ge=0)
    impressions: int = Field(default=0, ge=0)
    engagement: int = Field(default=0, ge=0)
    profile_visits: int = Field(default=0, ge=0)
    messages: int = Field(default=0, ge=0)
    website_clicks: int = Field(default=0, ge=0)


class SiteContentIn(In):
    key: str = Field(pattern=r"^[a-z0-9][a-z0-9_.-]{0,80}$")
    locale: Literal["uz", "ru", "en", "tr", "zh"]
    content: dict[str, Any] = Field(max_length=200)
    published: bool = False


class Attribution(BaseModel):
    """Saytdan keladigan kuzatuv ma'lumoti (cookie'da saqlangan UTM va click ID)."""

    visitor_id: str | None = Field(default=None, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    utm_source: str | None = Field(default=None, max_length=200)
    utm_medium: str | None = Field(default=None, max_length=200)
    utm_campaign: str | None = Field(default=None, max_length=200)
    utm_content: str | None = Field(default=None, max_length=200)
    utm_term: str | None = Field(default=None, max_length=200)
    gclid: str | None = Field(default=None, max_length=300)
    fbclid: str | None = Field(default=None, max_length=300)
    ttclid: str | None = Field(default=None, max_length=300)
    source_code: str | None = Field(default=None, max_length=64, pattern=r"^[a-z0-9][a-z0-9_.-]*$")
    landing_url: str | None = Field(default=None, max_length=2000)
    referrer: str | None = Field(default=None, max_length=2000)


class Consent(BaseModel):
    marketing: bool = False
    processing: bool = True


class LeadIn(In):
    """Sayt formasi: narx so'rash, namuna, katalog, hamkor bo'lish, kalkulyator, qo'ng'iroq."""

    kind: Literal[
        "price_request",
        "sample_request",
        "catalog_download",
        "partner_request",
        "callback",
        "calculator",
        "export_inquiry",
        "house_request",
        "chat",
        "furniture_preorder",
        "furniture_set",
        "yard_project",
    ]
    name: Name
    phone: RawPhone | None = None
    email: Email | None = None
    company: ShortText | None = None
    country: str | None = Field(default=None, pattern=r"^[A-Z]{2}$")
    city: ShortText | None = None
    message: str | None = Field(default=None, max_length=4000)
    product_skus: list[str] = Field(default_factory=list, max_length=20)
    quantity: str | None = Field(default=None, max_length=40)
    lang: Literal["uz", "ru", "en", "tr", "zh"] = "uz"
    partner_code: str | None = Field(default=None, max_length=32, pattern=r"^[A-Za-z0-9-]+$")
    attribution: Attribution = Field(default_factory=Attribution)
    consent: Consent = Field(default_factory=Consent)
    # Bot tuzog'i: odam ko'rmaydigan maydon, to'ldirilsa so'rov jimgina e'tiborsiz qoladi.
    website: str | None = Field(default=None, max_length=200)


class LeadOut(BaseModel):
    ok: bool = True
    reference: str


class TouchIn(In):
    attribution: Attribution


# --- Ommaviy sayt javoblari ---


class SiteProfileOut(BaseModel):
    name: str
    languages: list[str]
    default_language: str
    currency: str
    modules: list[str]
    site: dict[str, Any]  # tenant sozlamasidagi `site` bo'limi (erkin shakl)
    content: dict[str, dict[str, Any]]  # SiteContent.key → kontent bloki
    client_bot: str | None = None  # ulangan mijozlar boti nomi — saytdan botga yo'naltirish
    yard: bool = False  # «Mening hovlim» sahifasi ishlaydimi


class CatalogAttributeOut(BaseModel):
    key: str
    label: str
    value: JsonValue  # tanlov bo'lsa — tarjima qilingan yorliq, aks holda xom qiymat
    raw: JsonValue


class CatalogItemOut(BaseModel):
    sku: str
    name: str
    category: str | None
    category_name: str | None = None
    unit: str
    description: str
    photos: list[str]
    attributes: list[CatalogAttributeOut]
    price_from: dict[str, Decimal]  # valyuta → eng past ommaviy narx
    availability: Literal["in_stock", "on_order"] | None
