"""Reklama kuzatuvi va sayt (CLAUDE.md 7.8, 9). DDL — `migrations/versions/0004_ads.py`."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import BigInteger, Numeric
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, BusinessMixin


class Touchpoint(BusinessMixin, Base):
    """Har bir tegish: sayt tashrifi, forma, bot start, QR, reklama bosilishi."""

    __tablename__ = "touchpoints"

    contact_id: Mapped[UUID | None]
    deal_id: Mapped[UUID | None]
    source_id: Mapped[UUID | None]
    ad_campaign_id: Mapped[UUID | None]
    visitor_id: Mapped[str | None]
    channel: Mapped[str]
    utm_source: Mapped[str | None]
    utm_medium: Mapped[str | None]
    utm_campaign: Mapped[str | None]
    utm_content: Mapped[str | None]
    utm_term: Mapped[str | None]
    click_id_kind: Mapped[str | None]
    click_id: Mapped[str | None]
    landing_url: Mapped[str | None]
    referrer: Mapped[str | None]
    is_direct: Mapped[bool] = mapped_column(default=False)
    occurred_at: Mapped[datetime]


class AdAccount(BusinessMixin, Base):
    __tablename__ = "ad_accounts"

    platform: Mapped[str]
    external_id: Mapped[str]
    name: Mapped[str]
    currency: Mapped[str]
    market: Mapped[str] = mapped_column(default="domestic")
    integration_id: Mapped[UUID | None]
    active: Mapped[bool] = mapped_column(default=True)


class AdCampaign(BusinessMixin, Base):
    __tablename__ = "ad_campaigns"

    ad_account_id: Mapped[UUID]
    platform: Mapped[str]
    external_id: Mapped[str]
    name: Mapped[str]
    status: Mapped[str] = mapped_column(default="active")
    market: Mapped[str] = mapped_column(default="domestic")
    utm_campaign: Mapped[str | None]
    source_id: Mapped[UUID | None]


class AdSpendDaily(BusinessMixin, Base):
    __tablename__ = "ad_spend_daily"

    campaign_id: Mapped[UUID]
    day: Mapped[date]
    impressions: Mapped[int] = mapped_column(BigInteger, default=0)
    clicks: Mapped[int] = mapped_column(BigInteger, default=0)
    spend: Mapped[Decimal]
    currency: Mapped[str]
    platform_leads: Mapped[int] = mapped_column(default=0)


class SocialStatsDaily(BusinessMixin, Base):
    """Tarmoqlar statistikasi (kunlik snapshot): Instagram, Facebook, Telegram kanal..."""

    __tablename__ = "social_stats_daily"

    platform: Mapped[str]
    account_ref: Mapped[str]
    day: Mapped[date]
    followers: Mapped[int] = mapped_column(BigInteger, default=0)
    reach: Mapped[int] = mapped_column(BigInteger, default=0)
    impressions: Mapped[int] = mapped_column(BigInteger, default=0)
    engagement: Mapped[int] = mapped_column(BigInteger, default=0)
    profile_visits: Mapped[int] = mapped_column(BigInteger, default=0)
    messages: Mapped[int] = mapped_column(BigInteger, default=0)
    website_clicks: Mapped[int] = mapped_column(BigInteger, default=0)


class SiteContent(BusinessMixin, Base):
    """Sayt matnlari va bloklari (dasturchisiz boshqariladi)."""

    __tablename__ = "site_content"

    key: Mapped[str]
    locale: Mapped[str]
    content: Mapped[dict[str, Any]]
    published: Mapped[bool] = mapped_column(default=False)


class ConversionEvent(BusinessMixin, Base):
    """Reklama tizimiga yuborilgan konversiya (Meta CAPI): takror yuborilmaydi."""

    __tablename__ = "conversion_events"

    deal_id: Mapped[UUID]
    platform: Mapped[str]
    event_name: Mapped[str]
    status: Mapped[str] = mapped_column(default="pending")
    sent_at: Mapped[datetime | None]
    error: Mapped[str | None]


class Consent(BusinessMixin, Base):
    """Rozilik (GDPR, "Shaxsga doir ma'lumotlar to'g'risida"gi qonun): tarix saqlanadi."""

    __tablename__ = "consents"

    contact_id: Mapped[UUID]
    purpose: Mapped[str]
    granted: Mapped[bool]
    source: Mapped[str]
    ip: Mapped[str | None]
    revoked_at: Mapped[datetime | None]


class AdAudience(BusinessMixin, Base):
    """Savdo ma'lumotidan reklama auditoriyasi (7.16): xaridorlar, yuqori LTV (lookalike urug'i),
    xavf ostidagilar. Faqat marketing roziligi borlar, SHA-256 xesh ko'rinishida. DDL — 0017."""

    __tablename__ = "ad_audiences"

    ad_account_id: Mapped[UUID]
    kind: Mapped[str]
    name: Mapped[str]
    top_pct: Mapped[int] = mapped_column(default=20)
    lookalike_country: Mapped[str | None]
    lookalike_ratio: Mapped[Decimal | None] = mapped_column(Numeric(4, 2))
    auto_sync: Mapped[bool] = mapped_column(default=True)
    external_id: Mapped[str | None]
    lookalike_external_id: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="new")
    member_count: Mapped[int] = mapped_column(default=0)
    last_session_id: Mapped[int | None] = mapped_column(BigInteger)
    last_synced_at: Mapped[datetime | None]
    last_error: Mapped[str | None]
