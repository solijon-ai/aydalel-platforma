"""Pul, qarz, ombor va hujjatlar sxemalari."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from platform_core.money import Currency, PositiveMoney, Quantity, Rate
from platform_core.schemas.common import Code, In, Localized, LongText, ShortText


class FxRateIn(In):
    currency: Currency
    day: date
    rate: Rate
    source: Literal["cbu", "manual"] = "manual"


class ExpenseCategoryIn(In):
    code: Code
    name: Localized
    kind: Literal[
        "acquisition", "ads", "salary", "rent", "transport", "cogs", "tax", "office", "other"
    ] = "other"
    position: int = Field(default=0, ge=0, le=1000)


class ExpenseIn(In):
    category_code: Code
    amount: PositiveMoney = Field(gt=0)
    currency: Currency
    spent_on: date
    ad_campaign_id: UUID | None = None
    deal_id: UUID | None = None
    membership_id: UUID | None = None
    vendor: ShortText | None = None
    method: Literal["cash", "bank", "card", "other"] = "cash"
    note: LongText | None = None


class PaymentIn(In):
    direction: Literal["in", "out"] = "in"
    method: Literal["cash", "bank", "payme", "click", "card", "other"]
    amount: PositiveMoney = Field(gt=0)
    currency: Currency
    contact_id: UUID | None = None
    company_id: UUID | None = None
    deal_id: UUID | None = None
    invoice_id: UUID | None = None
    received_at: datetime | None = None
    note: LongText | None = None


class AllocationIn(In):
    deal_id: UUID | None = None
    invoice_id: UUID | None = None
    amount: PositiveMoney = Field(gt=0)


class InvoiceIn(In):
    kind: Literal["invoice", "proforma"] = "invoice"
    deal_id: UUID | None = None
    contact_id: UUID | None = None
    company_id: UUID | None = None
    issue_date: date | None = None
    due_date: date | None = None
    amount: PositiveMoney | None = None
    currency: Currency | None = None
    note: LongText | None = None


class QuoteCreateIn(In):
    deal_id: UUID
    valid_days: int = Field(default=7, ge=1, le=90)
    lang: Literal["uz", "ru", "en", "tr", "zh"] = "uz"
    offer_codes: list[Code] = Field(default_factory=list, max_length=10)
    note: LongText | None = None


class QuoteIn(In):
    """Narx taklifi faqat bitimdan yaratiladi (`POST /quotes/from-deal`); bu yerda holat."""

    status: Literal["draft", "sent", "accepted", "rejected", "expired"] = "draft"
    note: LongText | None = None
    valid_until: date | None = None


class ContractIn(In):
    deal_id: UUID
    signed_on: date | None = None
    amount: PositiveMoney | None = None
    currency: Currency | None = None
    status: Literal["draft", "signed", "completed", "canceled"] = "draft"
    file_key: ShortText | None = None
    terms: dict[str, str] = Field(default_factory=dict, max_length=50)


class ReturnIn(In):
    deal_id: UUID
    product_id: UUID | None = None
    quantity: Quantity = Field(gt=0)
    amount: PositiveMoney
    currency: Currency
    reason: ShortText


class DebtLimitIn(In):
    contact_id: UUID
    limit_amount: PositiveMoney
    currency: Currency
    term_days: int = Field(default=30, ge=0, le=365)
    trust_level: Literal["new", "low", "normal", "high"] = "normal"
    blocked: bool = False
    note: LongText | None = None


class StockBatchIn(In):
    product_id: UUID
    batch_code: ShortText
    location: ShortText | None = None
    grade: ShortText | None = None
    quantity: Quantity
    unit_code: Code
    photo_keys: list[str] = Field(default_factory=list, max_length=30)
    received_on: date | None = None
    cost_price: PositiveMoney | None = None
    note: LongText | None = None


class ReserveIn(In):
    deal_id: UUID
    batch_id: UUID
    quantity: Quantity = Field(gt=0)
    days: int = Field(default=7, ge=1, le=90)


class DeliveryIn(In):
    deal_id: UUID
    scheduled_on: date | None = None
    address: ShortText | None = None
    vehicle_type: ShortText | None = None
    weight_kg: Quantity | None = None
    pallets: int | None = Field(default=None, ge=0, le=1000)
    cost: PositiveMoney = Decimal(0)
    currency: Currency | None = None
    status: Literal["planned", "loaded", "delivered", "canceled"] = "planned"
    driver: ShortText | None = None
    note: LongText | None = None


class StoneCalcIn(BaseModel):
    area_m2: Quantity = Field(gt=0, le=1_000_000)
    thickness_cm: Decimal = Field(gt=0, le=50)
    density_t_m3: Decimal | None = Field(default=None, gt=0, le=10)
    sku: str | None = Field(default=None, max_length=80)
    export: bool = False


class StoneCalcOut(BaseModel):
    area_m2: str
    thickness_cm: str
    kg_per_m2: str
    weight_kg: str
    pallets: int
    vehicle: str | None
    vehicles_needed: int
    containers: int
    # Jami narx (maydon × 1 m² narxi) va 1 m² narxi — valyuta bo'yicha (ommaviy narx turlari).
    price: dict[str, str] = Field(default_factory=dict)
    unit_price: dict[str, str] = Field(default_factory=dict)
