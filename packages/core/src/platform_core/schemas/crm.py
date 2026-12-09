"""Mijozlar, bitimlar, katalog, vazifalar sxemalari."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import Field

from platform_core.money import Currency, Money, PositiveMoney, Quantity
from platform_core.schemas.common import (
    Code,
    Country,
    CustomFields,
    Email,
    In,
    Localized,
    LongText,
    Market,
    Name,
    RawPhone,
    ShortText,
    Tags,
)

# --- Sozlamalar (tenant ma'lumoti, shablondan keladi) ---


class CustomFieldOption(In):
    code: Code
    label: Localized


class CustomFieldIn(In):
    entity: Literal["contact", "company", "deal", "product", "task", "visit", "tender"]
    key: str = Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")
    label: Localized
    field_type: Literal["text", "number", "bool", "date", "select", "multiselect"]
    options: list[dict[str, Any]] = Field(default_factory=list, max_length=200)
    required: bool = False
    position: int = Field(default=0, ge=0, le=10000)


class UnitIn(In):
    code: Code
    name: Localized
    kind: Literal["area", "length", "count", "weight", "volume", "other"] = "other"


class LeadSourceIn(In):
    code: Code
    name: Name
    kind: Literal[
        "channel",
        "campaign",
        "utm",
        "phone",
        "qr",
        "form",
        "bot",
        "tender",
        "event",
        "referral",
        "partner",
        "content",
        "field",
        "import",
        "other",
    ]
    channel: ShortText
    utm_source: ShortText | None = None
    utm_medium: ShortText | None = None
    utm_campaign: ShortText | None = None
    phone: RawPhone | None = None
    market: Market = "domestic"
    active: bool = True
    ad_campaign_id: UUID | None = None
    content_item_id: UUID | None = None
    partner_id: UUID | None = None


class PipelineIn(In):
    code: Code
    name: Localized
    kind: Literal["sales", "tender", "export", "partner", "other"] = "sales"
    is_default: bool = False
    position: int = Field(default=0, ge=0, le=1000)


class StageIn(In):
    pipeline_id: UUID
    code: Code
    name: Localized
    kind: Literal["open", "won", "lost"]
    position: int = Field(default=0, ge=0, le=1000)
    probability: int = Field(default=0, ge=0, le=100)
    milestone: Literal["contacted", "appointment", "offer", "delivered"] | None = None


class LostReasonIn(In):
    code: Code
    name: Localized
    category: Literal["time", "money", "fit", "authority", "other"] = "other"
    position: int = Field(default=0, ge=0, le=1000)
    active: bool = True


class AutomationRuleIn(In):
    code: Code
    name: Name
    trigger: str = Field(pattern=r"^[a-z_]+\.[a-z_.]+$", max_length=80)
    conditions: list[dict[str, Any]] = Field(default_factory=list, max_length=20)
    actions: list[dict[str, Any]] = Field(min_length=1, max_length=10)
    active: bool = True


# --- Mijozlar ---


class CompanyIn(In):
    name: Name
    kind: Code | None = None
    inn: ShortText | None = None
    phone: RawPhone | None = None
    email: Email | None = None
    website: ShortText | None = None
    country: Country | None = None
    city: ShortText | None = None
    address: ShortText | None = None
    owner_id: UUID | None = None
    source_id: UUID | None = None
    custom_fields: CustomFields = Field(default_factory=dict)
    tags: Tags = Field(default_factory=list)
    notes: LongText | None = None


class ContactIn(In):
    full_name: Name
    kind: Code | None = None
    company_id: UUID | None = None
    position: ShortText | None = None
    phone: RawPhone | None = None
    phone2: RawPhone | None = None
    email: Email | None = None
    language: Literal["uz", "ru", "en", "tr", "zh"] | None = None
    country: Country | None = None
    city: ShortText | None = None
    address: ShortText | None = None
    owner_id: UUID | None = None
    source_id: UUID | None = None
    consent_marketing: bool = False
    custom_fields: CustomFields = Field(default_factory=dict)
    tags: Tags = Field(default_factory=list)
    notes: LongText | None = None


class IdentityIn(In):
    contact_id: UUID
    channel: Literal["telegram", "instagram", "facebook", "whatsapp", "site", "phone", "email"]
    external_id: str = Field(min_length=1, max_length=200)
    display_name: ShortText | None = None


class MergeIn(In):
    into_id: UUID


# --- Katalog va narxlar ---


class ProductIn(In):
    # Ixtiyoriy: bo'sh bo'lsa nomdan avtomatik yaratiladi (`catalog.unique_sku`). 1C yoki o'z
    # kodlari bo'lsa — shu yerda beriladi
    sku: str | None = Field(default=None, min_length=1, max_length=80, pattern=r"^\S(.*\S)?$")
    name: Localized
    category: Code | None = None
    unit_code: Code
    attributes: CustomFields = Field(default_factory=dict)
    description: dict[str, str] = Field(default_factory=dict, max_length=5)
    photo_keys: list[str] = Field(default_factory=list, max_length=30)
    is_public: bool = True
    active: bool = True
    tags: Tags = Field(default_factory=list)


class PriceListIn(In):
    code: Code
    name: Localized
    currency: Currency
    is_public: bool = False
    is_default: bool = False
    active: bool = True
    position: int = Field(default=0, ge=0, le=1000)


class PriceSetIn(In):
    price_list_id: UUID
    product_id: UUID
    amount: PositiveMoney
    min_price: PositiveMoney | None = None
    reason: ShortText | None = None


class PriceOut(In):
    id: UUID
    price_list_id: UUID
    product_id: UUID
    amount: Money
    currency: str
    min_price: Money | None = None
    updated_at: datetime | None = None


class PriceSetOut(In):
    status: Literal["applied", "unchanged", "pending_approval"]
    price: PriceOut | None = None
    approval_id: UUID | None = None


class ProductCostIn(In):
    product_id: UUID
    cost_price: PositiveMoney
    currency: Currency
    valid_from: date
    source: ShortText = "manual"
    batch_ref: ShortText | None = None


# --- Bitimlar ---


class DealIn(In):
    title: Name
    pipeline_id: UUID | None = None
    stage_id: UUID | None = None
    contact_id: UUID | None = None
    company_id: UUID | None = None
    owner_id: UUID | None = None
    source_id: UUID | None = None
    currency: Currency | None = None
    market: Market = "domestic"
    client_kind: Code | None = None
    expected_close_on: date | None = None
    delivery_cost: PositiveMoney = Decimal(0)
    cashback_amount: PositiveMoney = Decimal(0)
    playbook_code: Code | None = None
    offer_codes: list[Code] = Field(default_factory=list, max_length=20)
    custom_fields: CustomFields = Field(default_factory=dict)
    tags: Tags = Field(default_factory=list)


class StageMoveIn(In):
    stage_id: UUID
    lost_reason_id: UUID | None = None
    lost_note: LongText | None = None


class NextStepIn(In):
    title: Name
    due_at: datetime
    kind: Literal["call", "meeting", "visit", "follow_up"] = "follow_up"


class RethinkIn(In):
    note: LongText | None = None
    days: int | None = Field(default=None, ge=1, le=60)


class DealItemIn(In):
    product_id: UUID | None = None
    description: ShortText | None = None
    quantity: Quantity = Field(gt=0)
    unit_code: Code | None = None
    unit_price: PositiveMoney | None = None
    discount_amount: PositiveMoney = Decimal(0)
    cost_price: PositiveMoney | None = None
    position: int = Field(default=0, ge=0, le=1000)


class DealItemOut(In):
    id: UUID
    deal_id: UUID
    product_id: UUID | None = None
    description: str | None = None
    quantity: Quantity
    unit_code: str
    unit_price: Money
    discount_amount: Money
    total: Money
    cost_price: Money | None = None
    position: int


# --- Vazifalar ---

TaskKind = Literal[
    "todo",
    "call",
    "meeting",
    "visit",
    "follow_up",
    "reply",
    "approval",
    "payment",
    "delivery",
    "referral",
    "retention",
    "tender",
    "export",
    "other",
]


class TaskIn(In):
    title: Name
    description: LongText | None = None
    kind: TaskKind = "todo"
    assignee_id: UUID | None = None
    due_at: datetime | None = None
    priority: Literal["low", "normal", "high"] = "normal"
    status: Literal["open", "done", "canceled"] = "open"
    result: LongText | None = None
    contact_id: UUID | None = None
    deal_id: UUID | None = None
    related_type: Code | None = None
    related_id: UUID | None = None


class TaskCompleteIn(In):
    result: LongText | None = None


class ApprovalDecisionIn(In):
    approve: bool
    note: LongText | None = None


class NotificationOut(In):
    id: UUID
    kind: str
    title: str
    params: dict[str, Any]
    link: str | None = None
    read_at: datetime | None = None
    created_at: datetime


class TimelineEntry(In):
    at: datetime
    kind: str
    object_type: str
    object_id: UUID
    title: str
    data: dict[str, Any] = Field(default_factory=dict)
