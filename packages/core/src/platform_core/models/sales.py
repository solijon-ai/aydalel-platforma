"""Sotuv metodikasi (7.17), KPI va mukofot (7.4), telefoniya (7.13), dala savdosi (7.10).

DDL — `migrations/versions/0006_sales.py`.
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import Numeric
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, BusinessMixin

Qty = Numeric(18, 3)
Coord = Numeric(9, 6)


class Playbook(BusinessMixin, Base):
    """Sotuv yo'li: mijoz turiga mos skript qadamlari (CLOSER va boshqalar)."""

    __tablename__ = "playbooks"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    client_kinds: Mapped[list[str]] = mapped_column(default=list)
    steps: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    is_default: Mapped[bool] = mapped_column(default=False)
    active: Mapped[bool] = mapped_column(default=True)


class Objection(BusinessMixin, Base):
    """To'siq va unga tayyor javoblar (vaqt, pul, mos kelish, qaror qiluvchi)."""

    __tablename__ = "objections"

    code: Mapped[str]
    category: Mapped[str]
    title: Mapped[dict[str, Any]]
    responses: Mapped[dict[str, Any]] = mapped_column(default=dict)
    position: Mapped[int] = mapped_column(default=0)
    active: Mapped[bool] = mapped_column(default=True)


class Offer(BusinessMixin, Base):
    """Taklif konstruktori: kafolat, bepul xizmat, to'plam."""

    __tablename__ = "offers"

    code: Mapped[str]
    kind: Mapped[str]
    title: Mapped[dict[str, Any]]
    description: Mapped[dict[str, Any]] = mapped_column(default=dict)
    active: Mapped[bool] = mapped_column(default=True)


class Appointment(BusinessMixin, Base):
    """Uchrashuv / showroom / o'lchash: show rate shundan hisoblanadi."""

    __tablename__ = "appointments"

    deal_id: Mapped[UUID | None]
    contact_id: Mapped[UUID | None]
    owner_id: Mapped[UUID | None]
    kind: Mapped[str] = mapped_column(default="meeting")
    scheduled_at: Mapped[datetime]
    status: Mapped[str] = mapped_column(default="scheduled")
    result: Mapped[str | None]


class KpiPlan(BusinessMixin, Base):
    """Oylik reja: kompaniya (membership_id NULL), menejer yoki kanal bo'yicha."""

    __tablename__ = "kpi_plans"

    period: Mapped[date]
    membership_id: Mapped[UUID | None]
    channel: Mapped[str | None]
    metric: Mapped[str]
    target: Mapped[Decimal] = mapped_column(Qty)


class Compensation(BusinessMixin, Base):
    """Xodimning ish haqi sxemasi (masalan: 3 oy oklad, keyin sotuvdan %)."""

    __tablename__ = "compensations"

    membership_id: Mapped[UUID]
    hired_on: Mapped[date]
    base_salary: Mapped[Decimal] = mapped_column(default=Decimal(0))
    currency: Mapped[str]
    scheme: Mapped[dict[str, Any]] = mapped_column(default=dict)


class Bonus(BusinessMixin, Base):
    __tablename__ = "bonuses"

    membership_id: Mapped[UUID]
    period: Mapped[date]
    amount: Mapped[Decimal]
    currency: Mapped[str]
    details: Mapped[dict[str, Any]] = mapped_column(default=dict)
    status: Mapped[str] = mapped_column(default="calculated")


class Call(BusinessMixin, Base):
    __tablename__ = "calls"

    direction: Mapped[str]
    status: Mapped[str]
    from_phone: Mapped[str | None]
    to_phone: Mapped[str | None]
    line: Mapped[str | None]
    contact_id: Mapped[UUID | None]
    membership_id: Mapped[UUID | None]
    deal_id: Mapped[UUID | None]
    started_at: Mapped[datetime]
    duration_seconds: Mapped[int] = mapped_column(default=0)
    recording_key: Mapped[str | None]
    transcript: Mapped[str | None]
    summary: Mapped[str | None]
    provider: Mapped[str]
    external_id: Mapped[str]


class CallScore(BusinessMixin, Base):
    """Suhbat bahosi (CLOSER bo'yicha): ball, o'tkazib yuborilgan qadamlar, bitta maslahat."""

    __tablename__ = "call_scores"

    call_id: Mapped[UUID | None]
    conversation_id: Mapped[UUID | None]
    membership_id: Mapped[UUID | None]
    score: Mapped[int]
    steps: Mapped[dict[str, Any]] = mapped_column(default=dict)
    advice: Mapped[str | None]
    source: Mapped[str] = mapped_column(default="manual")


class SiteObject(BusinessMixin, Base):
    """Qurilish obyekti (dala savdosi xaritasi)."""

    __tablename__ = "site_objects"

    name: Mapped[str]
    lat: Mapped[Decimal] = mapped_column(Coord)
    lng: Mapped[Decimal] = mapped_column(Coord)
    address: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="new")
    contact_id: Mapped[UUID | None]
    deal_id: Mapped[UUID | None]
    owner_id: Mapped[UUID | None]
    notes: Mapped[str | None]


class Visit(BusinessMixin, Base):
    """Dala tashrifi: GPS, rasm, natija, keyingi qadam (oflayn yaratilishi mumkin)."""

    __tablename__ = "visits"

    client_ref: Mapped[UUID]
    deal_id: Mapped[UUID | None]
    contact_id: Mapped[UUID | None]
    site_object_id: Mapped[UUID | None]
    membership_id: Mapped[UUID | None]
    lat: Mapped[Decimal | None] = mapped_column(Coord)
    lng: Mapped[Decimal | None] = mapped_column(Coord)
    location_source: Mapped[str] = mapped_column(default="gps")
    accuracy_m: Mapped[int | None]
    result: Mapped[str]
    notes: Mapped[str | None]
    next_step: Mapped[str | None]
    next_step_at: Mapped[datetime | None]
    photo_keys: Mapped[list[str]] = mapped_column(default=list)
    visited_at: Mapped[datetime]
