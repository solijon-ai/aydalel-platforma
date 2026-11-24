"""AI jurnali va xulosalar, fayllar, tariflar va obuna. DDL — `migrations/versions/0009_ai.py`."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import BigInteger, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import (
    Base,
    BusinessMixin,
    CreatedAtMixin,
    IdMixin,
    JournalMixin,
    TimestampMixin,
)


class AiRequest(JournalMixin, Base):
    """AI so'rovlari va javoblari jurnali (CLAUDE.md 4.6): shaxsiy ma'lumot maskalangan holda."""

    __tablename__ = "ai_requests"

    membership_id: Mapped[UUID | None]
    purpose: Mapped[str]
    model: Mapped[str]
    object_type: Mapped[str | None]
    object_id: Mapped[UUID | None]
    request_summary: Mapped[str]
    response_text: Mapped[str]
    stop_reason: Mapped[str]
    input_tokens: Mapped[int] = mapped_column(default=0)
    output_tokens: Mapped[int] = mapped_column(default=0)
    latency_ms: Mapped[int] = mapped_column(default=0)


class AiInsight(BusinessMixin, Base):
    """Haftalik xulosa, reklama tavsiyasi, kontent tahlili..."""

    __tablename__ = "ai_insights"

    kind: Mapped[str]
    period_start: Mapped[date | None]
    period_end: Mapped[date | None]
    content: Mapped[dict[str, Any]] = mapped_column(default=dict)
    source: Mapped[str] = mapped_column(default="ai")


class StoredFile(BusinessMixin, Base):
    __tablename__ = "stored_files"

    key: Mapped[str]
    filename: Mapped[str]
    mime: Mapped[str]
    size: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str]
    purpose: Mapped[str]
    public: Mapped[bool] = mapped_column(default=False)


class Plan(IdMixin, TimestampMixin, Base):
    """Tarif (platforma darajasida, tenantlarga umumiy): narx va cheklovlar."""

    __tablename__ = "plans"

    code: Mapped[str] = mapped_column(unique=True)
    name: Mapped[dict[str, Any]]
    price_monthly: Mapped[Decimal]
    currency: Mapped[str]
    limits: Mapped[dict[str, Any]] = mapped_column(default=dict)
    active: Mapped[bool] = mapped_column(default=True)


class Subscription(IdMixin, TimestampMixin, Base):
    __tablename__ = "subscriptions"

    tenant_id: Mapped[UUID] = mapped_column(ForeignKey("tenants.id"), index=True)
    plan_code: Mapped[str]
    status: Mapped[str] = mapped_column(default="trial")
    seats: Mapped[int | None]
    started_at: Mapped[datetime]
    period_end: Mapped[datetime | None]
    canceled_at: Mapped[datetime | None]


__all__ = ["AiInsight", "AiRequest", "CreatedAtMixin", "Plan", "StoredFile", "Subscription"]
