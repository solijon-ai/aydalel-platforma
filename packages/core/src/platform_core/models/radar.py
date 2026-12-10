"""Imkoniyatlar radari (7.14) va eksport (7.15). DDL — `migrations/versions/0008_radar.py`."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import Numeric
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, BusinessMixin

Qty = Numeric(18, 3)


class TenderSource(BusinessMixin, Base):
    """Tender portali yig'uvchisi: holati alohida, ishlamay qolsa ogohlantirish."""

    __tablename__ = "tender_sources"

    code: Mapped[str]
    name: Mapped[str]
    base_url: Mapped[str]
    active: Mapped[bool] = mapped_column(default=True)
    settings: Mapped[dict[str, Any]] = mapped_column(default=dict)
    min_interval_minutes: Mapped[int] = mapped_column(default=90)
    last_run_at: Mapped[datetime | None]
    last_success_at: Mapped[datetime | None]
    last_error: Mapped[str | None]
    error_count: Mapped[int] = mapped_column(default=0)


class TenderFilter(BusinessMixin, Base):
    __tablename__ = "tender_filters"

    name: Mapped[str]
    keywords: Mapped[list[str]] = mapped_column(default=list)
    exclude_keywords: Mapped[list[str]] = mapped_column(default=list)
    ikpu_codes: Mapped[list[str]] = mapped_column(default=list)
    regions: Mapped[list[str]] = mapped_column(default=list)
    min_amount: Mapped[Decimal | None]
    max_amount: Mapped[Decimal | None]
    active: Mapped[bool] = mapped_column(default=True)


class Tender(BusinessMixin, Base):
    __tablename__ = "tenders"

    source_code: Mapped[str]
    external_id: Mapped[str]
    lot_number: Mapped[str | None]
    title: Mapped[str]
    description: Mapped[str | None]
    customer_name: Mapped[str | None]
    customer_inn: Mapped[str | None]
    region: Mapped[str | None]
    ikpu_codes: Mapped[list[str]] = mapped_column(default=list)
    quantity_text: Mapped[str | None]
    amount: Mapped[Decimal | None]
    currency: Mapped[str] = mapped_column(default="UZS")
    published_at: Mapped[datetime | None]
    deadline_at: Mapped[datetime | None]
    url: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="new")
    score: Mapped[int] = mapped_column(default=0)
    matched_filters: Mapped[list[str]] = mapped_column(default=list)
    summary: Mapped[dict[str, Any]] = mapped_column(default=dict)
    estimate: Mapped[dict[str, Any]] = mapped_column(default=dict)
    checklist: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    deal_id: Mapped[UUID | None]
    owner_id: Mapped[UUID | None]
    decided_by: Mapped[UUID | None]
    decided_at: Mapped[datetime | None]
    result_reason: Mapped[str | None]
    our_price: Mapped[Decimal | None]


class TenderAward(BusinessMixin, Base):
    """G'oliblar arxivi: kim, qaysi narxda yutgan (raqobatchilar tahlili, imkoniyatlar)."""

    __tablename__ = "tender_awards"

    source_code: Mapped[str]
    tender_external_id: Mapped[str]
    title: Mapped[str]
    lot_number: Mapped[str | None]
    winner_name: Mapped[str]
    winner_inn: Mapped[str | None]
    amount: Mapped[Decimal | None]
    currency: Mapped[str] = mapped_column(default="UZS")
    awarded_at: Mapped[datetime | None]
    participants: Mapped[int | None]
    region: Mapped[str | None]
    ikpu_codes: Mapped[list[str]] = mapped_column(default=list)
    we_participated: Mapped[bool] = mapped_column(default=False)
    our_price: Mapped[Decimal | None]
    # Lot tenant tender filtrlariga mosmi (raqobatchilar va imkoniyatlar faqat moslaridan).
    # NULL — hali tekshirilmagan (filtr o'zgargach qayta hisoblanadi).
    matched: Mapped[bool | None]


class Opportunity(BusinessMixin, Base):
    __tablename__ = "opportunities"

    kind: Mapped[str]
    title: Mapped[str]
    company_name: Mapped[str | None]
    inn: Mapped[str | None]
    region: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="new")
    contact_id: Mapped[UUID | None]
    deal_id: Mapped[UUID | None]
    source_ref: Mapped[str | None]
    payload: Mapped[dict[str, Any]] = mapped_column(default=dict)


class Event(BusinessMixin, Base):
    """Ko'rgazma: muddatlar (ro'yxatdan o'tish, davlat kompensatsiyasi), tayyorgarlik ro'yxati."""

    __tablename__ = "events"

    name: Mapped[str]
    city: Mapped[str | None]
    country: Mapped[str | None]
    starts_on: Mapped[date]
    ends_on: Mapped[date | None]
    registration_deadline: Mapped[date | None]
    compensation_deadline: Mapped[date | None]
    url: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="planned")
    checklist: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    budget: Mapped[Decimal | None]
    currency: Mapped[str] = mapped_column(default="USD")
    source_id: Mapped[UUID | None]
    notes: Mapped[str | None]


class CompetitorPrice(BusinessMixin, Base):
    __tablename__ = "competitor_prices"

    competitor: Mapped[str]
    product_ref: Mapped[str]
    product_id: Mapped[UUID | None]
    price: Mapped[Decimal]
    currency: Mapped[str]
    unit: Mapped[str | None]
    observed_on: Mapped[date]
    source_url: Mapped[str | None]
    note: Mapped[str | None]


class ExportShipment(BusinessMixin, Base):
    """Eksport jo'natmasi: konteyner, muddatlar, valyuta tushumi muddati (nazorat)."""

    __tablename__ = "export_shipments"

    deal_id: Mapped[UUID]
    incoterm: Mapped[str] = mapped_column(default="FCA")
    destination_country: Mapped[str]
    destination_port: Mapped[str | None]
    containers: Mapped[int] = mapped_column(default=1)
    area_m2: Mapped[Decimal | None] = mapped_column(Qty)
    weight_kg: Mapped[Decimal | None] = mapped_column(Qty)
    pallets: Mapped[int | None]
    status: Mapped[str] = mapped_column(default="planning")
    etd: Mapped[date | None]
    eta: Mapped[date | None]
    fx_due_date: Mapped[date | None]
    fx_received_on: Mapped[date | None]
    fx_amount: Mapped[Decimal | None]
    currency: Mapped[str]


class Sample(BusinessMixin, Base):
    """Namunalar: yuborildi → yetdi → fikr → buyurtma."""

    __tablename__ = "samples"

    contact_id: Mapped[UUID]
    deal_id: Mapped[UUID | None]
    product_id: Mapped[UUID | None]
    description: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="requested")
    sent_on: Mapped[date | None]
    delivered_on: Mapped[date | None]
    feedback: Mapped[str | None]
    carrier: Mapped[str | None]
    tracking_number: Mapped[str | None]
    cost: Mapped[Decimal] = mapped_column(default=Decimal(0))
    currency: Mapped[str] = mapped_column(default="USD")


class ExportDocument(BusinessMixin, Base):
    __tablename__ = "export_documents"

    shipment_id: Mapped[UUID | None]
    deal_id: Mapped[UUID]
    kind: Mapped[str]
    number: Mapped[str]
    data: Mapped[dict[str, Any]] = mapped_column(default=dict)


class EmailSequence(BusinessMixin, Base):
    """Outbound: ketma-ket xatlar (rozilik va obunadan chiqish bilan, GDPR)."""

    __tablename__ = "email_sequences"

    name: Mapped[str]
    market: Mapped[str | None]
    steps: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    active: Mapped[bool] = mapped_column(default=True)


class SequenceEnrollment(BusinessMixin, Base):
    __tablename__ = "sequence_enrollments"

    sequence_id: Mapped[UUID]
    contact_id: Mapped[UUID]
    step: Mapped[int] = mapped_column(default=0)
    status: Mapped[str] = mapped_column(default="active")
    next_send_at: Mapped[datetime | None]
    last_sent_at: Mapped[datetime | None]
    unsubscribe_token_hash: Mapped[str]
