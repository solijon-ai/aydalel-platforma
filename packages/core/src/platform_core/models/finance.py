"""Pul (7.5), qarz (7.11), ombor (7.9), hujjatlar (narx taklifi, invoys, shartnoma),
yig'ma jadvallar (analitika). DDL — `migrations/versions/0005_finance.py`."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import BigInteger, Numeric
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, BusinessMixin

Qty = Numeric(18, 3)
Rate = Numeric(18, 6)


class NumberSequence(BusinessMixin, Base):
    """Hujjat raqamlari (tenant ichida ketma-ket, poyga holatisiz)."""

    __tablename__ = "number_sequences"

    key: Mapped[str]
    value: Mapped[int] = mapped_column(default=0)


class FxRate(BusinessMixin, Base):
    """Valyuta kursi: 1 birlik = `rate` so'm (CBU yoki qo'lda)."""

    __tablename__ = "fx_rates"

    currency: Mapped[str]
    day: Mapped[date]
    rate: Mapped[Decimal] = mapped_column(Rate)
    source: Mapped[str] = mapped_column(default="cbu")


class ExpenseCategory(BusinessMixin, Base):
    __tablename__ = "expense_categories"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    kind: Mapped[str] = mapped_column(default="other")
    position: Mapped[int] = mapped_column(default=0)


class Invoice(BusinessMixin, Base):
    __tablename__ = "invoices"

    number: Mapped[str]
    kind: Mapped[str] = mapped_column(default="invoice")
    deal_id: Mapped[UUID | None]
    contact_id: Mapped[UUID | None]
    company_id: Mapped[UUID | None]
    issue_date: Mapped[date]
    due_date: Mapped[date | None]
    amount: Mapped[Decimal]
    currency: Mapped[str]
    paid_amount: Mapped[Decimal] = mapped_column(default=Decimal(0))
    status: Mapped[str] = mapped_column(default="issued")
    items: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    note: Mapped[str | None]


class Payment(BusinessMixin, Base):
    """To'lov: o'sha paytdagi kurs va asosiy valyutadagi summa o'zgarmas saqlanadi."""

    __tablename__ = "payments"

    direction: Mapped[str] = mapped_column(default="in")
    method: Mapped[str]
    contact_id: Mapped[UUID | None]
    company_id: Mapped[UUID | None]
    deal_id: Mapped[UUID | None]
    invoice_id: Mapped[UUID | None]
    amount: Mapped[Decimal]
    currency: Mapped[str]
    fx_rate: Mapped[Decimal] = mapped_column(Rate)
    fx_date: Mapped[date]
    base_currency: Mapped[str]
    amount_base: Mapped[Decimal]
    received_at: Mapped[datetime]
    provider: Mapped[str | None]
    external_id: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="completed")
    note: Mapped[str | None]


class PaymentAllocation(BusinessMixin, Base):
    __tablename__ = "payment_allocations"

    payment_id: Mapped[UUID]
    deal_id: Mapped[UUID | None]
    invoice_id: Mapped[UUID | None]
    amount: Mapped[Decimal]
    amount_target: Mapped[Decimal]
    amount_base: Mapped[Decimal]


class ProviderTransaction(BusinessMixin, Base):
    """Payme / Click tranzaksiyasi holati (merchant API qoidalari bo'yicha)."""

    __tablename__ = "provider_transactions"

    provider: Mapped[str]
    external_id: Mapped[str]
    invoice_id: Mapped[UUID]
    amount: Mapped[Decimal]
    state: Mapped[int] = mapped_column(default=1)
    provider_time: Mapped[int] = mapped_column(BigInteger, default=0)
    perform_time: Mapped[datetime | None]
    cancel_time: Mapped[datetime | None]
    reason: Mapped[int | None]
    payment_id: Mapped[UUID | None]


class Expense(BusinessMixin, Base):
    __tablename__ = "expenses"

    category_code: Mapped[str]
    amount: Mapped[Decimal]
    currency: Mapped[str]
    fx_rate: Mapped[Decimal] = mapped_column(Rate)
    amount_base: Mapped[Decimal]
    spent_on: Mapped[date]
    ad_campaign_id: Mapped[UUID | None]
    deal_id: Mapped[UUID | None]
    membership_id: Mapped[UUID | None]
    vendor: Mapped[str | None]
    method: Mapped[str] = mapped_column(default="cash")
    note: Mapped[str | None]


class Quote(BusinessMixin, Base):
    """Narx taklifi: pozitsiyalar nusxasi, taklif (kafolat, bepul xizmat), amal qilish muddati."""

    __tablename__ = "quotes"

    number: Mapped[str]
    deal_id: Mapped[UUID]
    contact_id: Mapped[UUID | None]
    currency: Mapped[str]
    items: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    gross_amount: Mapped[Decimal]
    discount_amount: Mapped[Decimal]
    total: Mapped[Decimal]
    valid_until: Mapped[date | None]
    status: Mapped[str] = mapped_column(default="draft")
    offer_codes: Mapped[list[str]] = mapped_column(default=list)
    lang: Mapped[str] = mapped_column(default="uz")
    note: Mapped[str | None]
    sent_at: Mapped[datetime | None]


class Contract(BusinessMixin, Base):
    __tablename__ = "contracts"

    number: Mapped[str]
    deal_id: Mapped[UUID]
    signed_on: Mapped[date | None]
    amount: Mapped[Decimal]
    currency: Mapped[str]
    status: Mapped[str] = mapped_column(default="draft")
    file_key: Mapped[str | None]
    terms: Mapped[dict[str, Any]] = mapped_column(default=dict)


class Return(BusinessMixin, Base):
    __tablename__ = "returns"

    deal_id: Mapped[UUID]
    product_id: Mapped[UUID | None]
    quantity: Mapped[Decimal] = mapped_column(Qty)
    amount: Mapped[Decimal]
    currency: Mapped[str]
    reason: Mapped[str]
    status: Mapped[str] = mapped_column(default="requested")


class DebtLimit(BusinessMixin, Base):
    __tablename__ = "debt_limits"

    contact_id: Mapped[UUID]
    limit_amount: Mapped[Decimal]
    currency: Mapped[str]
    term_days: Mapped[int] = mapped_column(default=30)
    trust_level: Mapped[str] = mapped_column(default="normal")
    blocked: Mapped[bool] = mapped_column(default=False)
    note: Mapped[str | None]


class PaymentReminder(BusinessMixin, Base):
    __tablename__ = "payment_reminders"

    invoice_id: Mapped[UUID]
    contact_id: Mapped[UUID | None]
    remind_on: Mapped[date]
    kind: Mapped[str]
    status: Mapped[str] = mapped_column(default="scheduled")
    sent_at: Mapped[datetime | None]


class StockBatch(BusinessMixin, Base):
    """Ombordagi partiya: rasm, joy, qoldiq, bron (bron qilinganini boshqa menejer sota olmaydi)."""

    __tablename__ = "stock_batches"

    product_id: Mapped[UUID]
    batch_code: Mapped[str]
    location: Mapped[str | None]
    grade: Mapped[str | None]
    quantity: Mapped[Decimal] = mapped_column(Qty)
    reserved: Mapped[Decimal] = mapped_column(Qty, default=Decimal(0))
    unit_code: Mapped[str]
    photo_keys: Mapped[list[str]] = mapped_column(default=list)
    received_on: Mapped[date | None]
    cost_price: Mapped[Decimal | None]
    note: Mapped[str | None]


class Reservation(BusinessMixin, Base):
    __tablename__ = "reservations"

    batch_id: Mapped[UUID]
    product_id: Mapped[UUID]
    deal_id: Mapped[UUID]
    quantity: Mapped[Decimal] = mapped_column(Qty)
    status: Mapped[str] = mapped_column(default="active")
    expires_at: Mapped[datetime | None]
    reserved_by: Mapped[UUID | None]


class Delivery(BusinessMixin, Base):
    __tablename__ = "deliveries"

    deal_id: Mapped[UUID]
    scheduled_on: Mapped[date | None]
    address: Mapped[str | None]
    vehicle_type: Mapped[str | None]
    weight_kg: Mapped[Decimal | None] = mapped_column(Qty)
    pallets: Mapped[int | None]
    cost: Mapped[Decimal] = mapped_column(default=Decimal(0))
    currency: Mapped[str]
    status: Mapped[str] = mapped_column(default="planned")
    delivered_at: Mapped[datetime | None]
    driver: Mapped[str | None]
    note: Mapped[str | None]


class AggDealsDaily(BusinessMixin, Base):
    """Yig'ma jadval (CLAUDE.md 2): kun × manba × menejer × bozor. Worker yangilaydi."""

    __tablename__ = "agg_deals_daily"

    day: Mapped[date]
    source_id: Mapped[UUID | None]
    owner_id: Mapped[UUID | None]
    market: Mapped[str]
    leads: Mapped[int] = mapped_column(default=0)
    won: Mapped[int] = mapped_column(default=0)
    lost: Mapped[int] = mapped_column(default=0)
    revenue_base: Mapped[Decimal] = mapped_column(default=Decimal(0))
    profit_base: Mapped[Decimal] = mapped_column(default=Decimal(0))
    cash_base: Mapped[Decimal] = mapped_column(default=Decimal(0))
