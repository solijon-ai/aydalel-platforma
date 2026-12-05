"""Mijozlar va savdo (CLAUDE.md 7.1), katalog va narxlar (7.9), vazifalar, tasdiqlar (7.11).

DDL — `migrations/versions/0002_crm.py`.
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import Numeric
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, BusinessMixin, JournalMixin

Qty = Numeric(18, 3)


class CustomFieldDefinition(BusinessMixin, Base):
    """Sozlanadigan maydon ta'rifi. Qiymat obyektning `custom_fields` JSONB ustunida."""

    __tablename__ = "custom_field_definitions"

    entity: Mapped[str]
    key: Mapped[str]
    label: Mapped[dict[str, Any]]
    field_type: Mapped[str]
    options: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    required: Mapped[bool] = mapped_column(default=False)
    position: Mapped[int] = mapped_column(default=0)


class Unit(BusinessMixin, Base):
    __tablename__ = "units"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    kind: Mapped[str] = mapped_column(default="other")


class LeadSource(BusinessMixin, Base):
    """So'rov manbasi: kanal, kampaniya, UTM, telefon raqam, QR kod, tender, ko'rgazma, tavsiya."""

    __tablename__ = "lead_sources"

    code: Mapped[str]
    name: Mapped[str]
    kind: Mapped[str]
    channel: Mapped[str]
    utm_source: Mapped[str | None]
    utm_medium: Mapped[str | None]
    utm_campaign: Mapped[str | None]
    phone: Mapped[str | None]
    market: Mapped[str] = mapped_column(default="domestic")
    active: Mapped[bool] = mapped_column(default=True)
    ad_campaign_id: Mapped[UUID | None]
    content_item_id: Mapped[UUID | None]
    partner_id: Mapped[UUID | None]


class Company(BusinessMixin, Base):
    """Yuridik shaxs: quruvchi, do'kon, importyor..."""

    __tablename__ = "companies"

    name: Mapped[str]
    kind: Mapped[str | None]
    inn: Mapped[str | None]
    phone: Mapped[str | None]
    email: Mapped[str | None]
    website: Mapped[str | None]
    country: Mapped[str | None]
    city: Mapped[str | None]
    address: Mapped[str | None]
    owner_id: Mapped[UUID | None]
    source_id: Mapped[UUID | None]
    custom_fields: Mapped[dict[str, Any]] = mapped_column(default=dict)
    tags: Mapped[list[str]] = mapped_column(default=list)
    notes: Mapped[str | None]


class Contact(BusinessMixin, Base):
    """Jismoniy shaxs. Bir odamning barcha kanallari `ContactIdentity` orqali shu kartada."""

    __tablename__ = "contacts"

    full_name: Mapped[str]
    kind: Mapped[str | None]
    company_id: Mapped[UUID | None]
    position: Mapped[str | None]
    phone: Mapped[str | None]
    phone2: Mapped[str | None]
    email: Mapped[str | None]
    language: Mapped[str | None]
    country: Mapped[str | None]
    city: Mapped[str | None]
    address: Mapped[str | None]
    owner_id: Mapped[UUID | None]
    source_id: Mapped[UUID | None]
    partner_id: Mapped[UUID | None]
    consent_marketing: Mapped[bool] = mapped_column(default=False)
    custom_fields: Mapped[dict[str, Any]] = mapped_column(default=dict)
    tags: Mapped[list[str]] = mapped_column(default=list)
    notes: Mapped[str | None]
    merged_into_id: Mapped[UUID | None]
    # Mijozni ushlab qolish (7.16): worker har kuni yangilaydi.
    purchase_count: Mapped[int] = mapped_column(default=0)
    first_purchase_at: Mapped[datetime | None]
    last_purchase_at: Mapped[datetime | None]
    avg_interval_days: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    retention_status: Mapped[str] = mapped_column(default="new")
    lifetime_revenue_base: Mapped[Decimal] = mapped_column(default=Decimal(0))
    lifetime_profit_base: Mapped[Decimal] = mapped_column(default=Decimal(0))
    memory: Mapped[dict[str, Any]] = mapped_column(default=dict)


class ContactIdentity(BusinessMixin, Base):
    """Kanal + tashqi ID: Instagram, Telegram, WhatsApp, telefon — bitta kartaga."""

    __tablename__ = "contact_identities"

    contact_id: Mapped[UUID]
    channel: Mapped[str]
    external_id: Mapped[str]
    display_name: Mapped[str | None]


class Pipeline(BusinessMixin, Base):
    __tablename__ = "pipelines"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    kind: Mapped[str] = mapped_column(default="sales")
    is_default: Mapped[bool] = mapped_column(default=False)
    position: Mapped[int] = mapped_column(default=0)


class PipelineStage(BusinessMixin, Base):
    """Bosqich. Ko'rsatkichlar nomga emas, turiga (`open | won | lost`) tayanadi."""

    __tablename__ = "pipeline_stages"

    pipeline_id: Mapped[UUID]
    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    kind: Mapped[str]
    position: Mapped[int] = mapped_column(default=0)
    probability: Mapped[int] = mapped_column(default=0)
    # Voronka belgisi (7.17): appointment / offer / delivered — show/offer/close rate uchun.
    milestone: Mapped[str | None]


class LostReason(BusinessMixin, Base):
    """Yo'qotish sababi = to'siq (vaqt, pul, mos kelish, qaror qiluvchi) — 7.17."""

    __tablename__ = "lost_reasons"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    category: Mapped[str] = mapped_column(default="other")
    position: Mapped[int] = mapped_column(default=0)
    active: Mapped[bool] = mapped_column(default=True)


class Product(BusinessMixin, Base):
    """Mahsulot. Atributlar (tosh turi, nav, qalinlik...) — sozlanadigan maydonlar."""

    __tablename__ = "products"

    sku: Mapped[str]
    name: Mapped[dict[str, Any]]
    category: Mapped[str | None]
    unit_code: Mapped[str]
    attributes: Mapped[dict[str, Any]] = mapped_column(default=dict)
    description: Mapped[dict[str, Any]] = mapped_column(default=dict)
    photo_keys: Mapped[list[str]] = mapped_column(default=list)
    is_public: Mapped[bool] = mapped_column(default=True)
    active: Mapped[bool] = mapped_column(default=True)
    tags: Mapped[list[str]] = mapped_column(default=list)


class PriceList(BusinessMixin, Base):
    """Narx turi: naqd USD, o'tkazma UZS, ulgurji, eksport (shablondan)."""

    __tablename__ = "price_lists"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    currency: Mapped[str]
    is_public: Mapped[bool] = mapped_column(default=False)
    is_default: Mapped[bool] = mapped_column(default=False)
    active: Mapped[bool] = mapped_column(default=True)
    position: Mapped[int] = mapped_column(default=0)


class Price(BusinessMixin, Base):
    __tablename__ = "prices"

    price_list_id: Mapped[UUID]
    product_id: Mapped[UUID]
    amount: Mapped[Decimal]
    currency: Mapped[str]
    min_price: Mapped[Decimal | None]


class PriceHistory(JournalMixin, Base):
    """Narx tarixi: kim, qachon, qanchadan qanchaga. Faqat qo'shiladi."""

    __tablename__ = "price_history"

    price_list_id: Mapped[UUID]
    product_id: Mapped[UUID]
    old_amount: Mapped[Decimal | None]
    new_amount: Mapped[Decimal]
    currency: Mapped[str]
    change_pct: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    approval_id: Mapped[UUID | None]


class ProductCost(BusinessMixin, Base):
    """Tannarx tarixi (maxfiy: faqat `finance.view_margin`)."""

    __tablename__ = "product_costs"

    product_id: Mapped[UUID]
    cost_price: Mapped[Decimal]
    currency: Mapped[str]
    valid_from: Mapped[date]
    source: Mapped[str] = mapped_column(default="manual")
    batch_ref: Mapped[str | None]


class Deal(BusinessMixin, Base):
    __tablename__ = "deals"

    title: Mapped[str]
    pipeline_id: Mapped[UUID]
    stage_id: Mapped[UUID]
    stage_kind: Mapped[str] = mapped_column(default="open")
    contact_id: Mapped[UUID | None]
    company_id: Mapped[UUID | None]
    owner_id: Mapped[UUID | None]
    source_id: Mapped[UUID | None]
    partner_id: Mapped[UUID | None]
    currency: Mapped[str]
    gross_amount: Mapped[Decimal] = mapped_column(default=Decimal(0))
    discount_amount: Mapped[Decimal] = mapped_column(default=Decimal(0))
    amount: Mapped[Decimal] = mapped_column(default=Decimal(0))
    cashback_amount: Mapped[Decimal] = mapped_column(default=Decimal(0))
    delivery_cost: Mapped[Decimal] = mapped_column(default=Decimal(0))
    cost_amount: Mapped[Decimal] = mapped_column(default=Decimal(0))
    profit_amount: Mapped[Decimal] = mapped_column(default=Decimal(0))
    quantity_total: Mapped[Decimal] = mapped_column(Qty, default=Decimal(0))
    paid_amount: Mapped[Decimal] = mapped_column(default=Decimal(0))
    market: Mapped[str] = mapped_column(default="domestic")
    client_kind: Mapped[str | None]
    expected_close_on: Mapped[date | None]
    next_step: Mapped[str | None]
    next_step_at: Mapped[datetime | None]
    first_contact_at: Mapped[datetime | None]
    won_at: Mapped[datetime | None]
    lost_at: Mapped[datetime | None]
    closed_at: Mapped[datetime | None]
    lost_reason_id: Mapped[UUID | None]
    lost_note: Mapped[str | None]
    approval_status: Mapped[str] = mapped_column(default="none")
    playbook_code: Mapped[str | None]
    script_progress: Mapped[dict[str, Any]] = mapped_column(default=dict)
    offer_codes: Mapped[list[str]] = mapped_column(default=list)
    tender_id: Mapped[UUID | None]
    custom_fields: Mapped[dict[str, Any]] = mapped_column(default=dict)
    tags: Mapped[list[str]] = mapped_column(default=list)
    speed_alert_level: Mapped[int] = mapped_column(default=0)


class DealItem(BusinessMixin, Base):
    __tablename__ = "deal_items"

    deal_id: Mapped[UUID]
    product_id: Mapped[UUID | None]
    description: Mapped[str | None]
    quantity: Mapped[Decimal] = mapped_column(Qty)
    unit_code: Mapped[str]
    unit_price: Mapped[Decimal]
    discount_amount: Mapped[Decimal] = mapped_column(default=Decimal(0))
    total: Mapped[Decimal]
    cost_price: Mapped[Decimal | None]
    position: Mapped[int] = mapped_column(default=0)


class DealStageHistory(JournalMixin, Base):
    """Bosqich o'zgarishlari: voronka va konversiya shu jadvaldan hisoblanadi."""

    __tablename__ = "deal_stage_history"

    deal_id: Mapped[UUID]
    from_stage_id: Mapped[UUID | None]
    to_stage_id: Mapped[UUID]
    from_kind: Mapped[str | None]
    to_kind: Mapped[str]
    milestone: Mapped[str | None]


class Task(BusinessMixin, Base):
    __tablename__ = "tasks"

    title: Mapped[str]
    description: Mapped[str | None]
    kind: Mapped[str] = mapped_column(default="todo")
    assignee_id: Mapped[UUID | None]
    due_at: Mapped[datetime | None]
    priority: Mapped[str] = mapped_column(default="normal")
    status: Mapped[str] = mapped_column(default="open")
    completed_at: Mapped[datetime | None]
    completed_by: Mapped[UUID | None]
    result: Mapped[str | None]
    contact_id: Mapped[UUID | None]
    deal_id: Mapped[UUID | None]
    related_type: Mapped[str | None]
    related_id: Mapped[UUID | None]
    source: Mapped[str] = mapped_column(default="manual")
    rule_code: Mapped[str | None]
    dedupe_key: Mapped[str | None]


class Notification(BusinessMixin, Base):
    """Xodimga xabarnoma. Matn kalit + parametr: foydalanuvchi tilida ko'rsatiladi."""

    __tablename__ = "notifications"

    membership_id: Mapped[UUID]
    kind: Mapped[str]
    title_key: Mapped[str]
    params: Mapped[dict[str, Any]] = mapped_column(default=dict)
    link: Mapped[str | None]
    read_at: Mapped[datetime | None]
    delivered_at: Mapped[datetime | None]
    channel: Mapped[str] = mapped_column(default="app")


class ImportJob(BusinessMixin, Base):
    """Excel/CSV import: avval ko'rib chiqish (ustunlarni moslashtirish), keyin bajarish."""

    __tablename__ = "import_jobs"

    entity: Mapped[str]
    filename: Mapped[str]
    status: Mapped[str] = mapped_column(default="preview")
    headers: Mapped[list[str]] = mapped_column(default=list)
    rows: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    mapping: Mapped[dict[str, Any]] = mapped_column(default=dict)
    options: Mapped[dict[str, Any]] = mapped_column(default=dict)
    total_rows: Mapped[int] = mapped_column(default=0)
    created_count: Mapped[int] = mapped_column(default=0)
    updated_count: Mapped[int] = mapped_column(default=0)
    skipped_count: Mapped[int] = mapped_column(default=0)
    errors: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    finished_at: Mapped[datetime | None]


class AutomationRule(BusinessMixin, Base):
    """Hodisa yoki jadval → shart → amal. Qoidalar kodlanmaydi, shu yerda sozlanadi."""

    __tablename__ = "automation_rules"

    code: Mapped[str]
    name: Mapped[str]
    trigger: Mapped[str]
    conditions: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    actions: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    active: Mapped[bool] = mapped_column(default=True)
    last_run_at: Mapped[datetime | None]


class AutomationRun(BusinessMixin, Base):
    """Jadvalga bog'liq qoida (`schedule.*`) shu obyekt uchun ishlagani (bir marta ishlashi uchun)."""

    __tablename__ = "automation_runs"

    rule_id: Mapped[UUID]
    dedupe_key: Mapped[str]


class Approval(BusinessMixin, Base):
    """Tasdiq: chegirma, narxdan past sotish, qarz, keskin narx o'zgarishi."""

    __tablename__ = "approvals"

    kind: Mapped[str]
    object_type: Mapped[str]
    object_id: Mapped[UUID]
    requested_by: Mapped[UUID | None]
    status: Mapped[str] = mapped_column(default="pending")
    reason: Mapped[str | None]
    payload: Mapped[dict[str, Any]] = mapped_column(default=dict)
    decision_note: Mapped[str | None]
    decided_by: Mapped[UUID | None]
    decided_at: Mapped[datetime | None]
