"""Tender radari, ko'rgazmalar, eksport sxemalari."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from platform_core.money import Currency, PositiveMoney, Quantity
from platform_core.schemas.common import Country, Email, In, LongText, Name, RawPhone, ShortText


class TenderSourceIn(In):
    code: str = Field(pattern=r"^[a-z0-9_]{2,40}$")
    name: Name
    base_url: ShortText
    active: bool = True
    settings: dict[str, Any] = Field(default_factory=dict, max_length=30)
    min_interval_minutes: int = Field(default=90, ge=30, le=1440)


class TenderFilterIn(In):
    name: Name
    keywords: list[str] = Field(default_factory=list, max_length=100)
    exclude_keywords: list[str] = Field(default_factory=list, max_length=100)
    ikpu_codes: list[str] = Field(default_factory=list, max_length=200)
    regions: list[str] = Field(default_factory=list, max_length=30)
    min_amount: PositiveMoney | None = None
    max_amount: PositiveMoney | None = None
    active: bool = True


class TenderIn(In):
    """Qo'lda kiritilgan tender (portal yig'uvchisidan tashqari)."""

    source_code: str = Field(default="manual", pattern=r"^[a-z0-9_]{2,40}$")
    external_id: ShortText
    title: Name
    description: LongText | None = None
    customer_name: ShortText | None = None
    customer_inn: ShortText | None = None
    region: ShortText | None = None
    ikpu_codes: list[str] = Field(default_factory=list, max_length=50)
    quantity_text: ShortText | None = None
    amount: PositiveMoney | None = None
    currency: Currency = "UZS"
    published_at: datetime | None = None
    deadline_at: datetime | None = None
    url: ShortText | None = None


class TenderItem(BaseModel):
    """Yig'uvchidan kelgan lot (umumiy format)."""

    external_id: str
    title: str
    lot_number: str | None = None
    description: str | None = None
    customer_name: str | None = None
    customer_inn: str | None = None
    region: str | None = None
    ikpu_codes: list[str] = Field(default_factory=list)
    quantity_text: str | None = None
    amount: Decimal | None = None
    currency: str = "UZS"
    published_at: datetime | None = None
    deadline_at: datetime | None = None
    url: str | None = None


class AwardItem(BaseModel):
    tender_external_id: str
    title: str
    lot_number: str | None = None
    winner_name: str
    winner_inn: str | None = None
    amount: Decimal | None = None
    currency: str = "UZS"
    awarded_at: datetime | None = None
    participants: int | None = None
    region: str | None = None
    ikpu_codes: list[str] = Field(default_factory=list)


class TenderDecisionIn(In):
    participate: bool
    owner_id: UUID | None = None
    note: LongText | None = None


class ChecklistIn(In):
    index: int = Field(ge=0, le=100)
    done: bool


class TenderResultIn(In):
    status: Literal["submitted", "won", "lost"]
    reason: LongText | None = None
    our_price: PositiveMoney | None = None


class OpportunityIn(In):
    kind: Literal["tender_winner", "event_contact", "competitor", "other"] = "other"
    title: Name
    company_name: ShortText | None = None
    inn: ShortText | None = None
    region: ShortText | None = None
    status: Literal["new", "contacted", "converted", "dismissed"] = "new"
    contact_id: UUID | None = None
    deal_id: UUID | None = None


class EventIn(In):
    name: Name
    city: ShortText | None = None
    country: Country | None = None
    starts_on: date
    ends_on: date | None = None
    registration_deadline: date | None = None
    compensation_deadline: date | None = None
    url: ShortText | None = None
    status: Literal["planned", "registered", "attending", "done", "skipped"] = "planned"
    checklist: list[dict[str, Any]] = Field(default_factory=list, max_length=50)
    budget: PositiveMoney | None = None
    currency: Currency = "USD"
    notes: LongText | None = None


class EventLeadIn(In):
    full_name: Name
    phone: RawPhone | None = None
    email: Email | None = None
    company: ShortText | None = None
    country: Country | None = None
    notes: LongText | None = None
    consent_marketing: bool = False
    sequence_id: UUID | None = None


class CompetitorPriceIn(In):
    competitor: Name
    product_ref: ShortText
    product_id: UUID | None = None
    price: PositiveMoney
    currency: Currency
    unit: ShortText | None = None
    observed_on: date
    source_url: ShortText | None = None
    note: LongText | None = None


class ShipmentIn(In):
    deal_id: UUID
    incoterm: Literal["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DDP"] = "FCA"
    destination_country: Country
    destination_port: ShortText | None = None
    containers: int = Field(default=1, ge=0, le=500)
    area_m2: Quantity | None = None
    weight_kg: Quantity | None = None
    pallets: int | None = Field(default=None, ge=0, le=100000)
    status: Literal["planning", "production", "loaded", "shipped", "delivered", "canceled"] = (
        "planning"
    )
    etd: date | None = None
    eta: date | None = None
    fx_due_date: date | None = None
    fx_received_on: date | None = None
    fx_amount: PositiveMoney | None = None
    currency: Currency | None = None


class SampleIn(In):
    contact_id: UUID
    deal_id: UUID | None = None
    product_id: UUID | None = None
    description: ShortText | None = None
    status: Literal["requested", "sent", "delivered", "feedback", "ordered", "lost"] = "requested"
    sent_on: date | None = None
    delivered_on: date | None = None
    feedback: LongText | None = None
    carrier: ShortText | None = None
    tracking_number: ShortText | None = None
    cost: PositiveMoney = Decimal(0)
    currency: Currency = "USD"


class SequenceStep(BaseModel):
    delay_days: int = Field(ge=0, le=365)
    subject: dict[str, str]
    body: dict[str, str]


class EmailSequenceIn(In):
    name: Name
    market: ShortText | None = None
    steps: list[SequenceStep] = Field(min_length=1, max_length=20)
    active: bool = True


class EnrollIn(In):
    sequence_id: UUID
    contact_id: UUID


class ExportPriceIn(In):
    product_id: UUID
    area_m2: Quantity = Field(gt=0)
    destination_country: Country
    thickness_cm: Decimal | None = Field(default=None, gt=0, le=50)


class ExportDocumentIn(In):
    kind: Literal["proforma", "invoice", "packing_list", "dop", "certificates"]


# --- Javob sxemalari ---


class CompetitorRowOut(BaseModel):
    name: str
    inn: str | None
    wins: int
    total: Decimal
    avg: Decimal | None
    share: Decimal | None


class CompetitorsOut(BaseModel):
    competitors: list[CompetitorRowOut]
    our_participations: int
    our_wins: int
    avg_price_gap: Decimal | None
    own_inn_set: bool = False


class EventLeadOut(BaseModel):
    contact_id: UUID
    deal_id: UUID
    enrollment_id: UUID | None


class ExportPriceComponentsOut(BaseModel):
    """1 m² uchun tarkib."""

    factory: Decimal
    packaging: Decimal
    freight: Decimal
    insurance: Decimal


class ExportPriceVariantOut(BaseModel):
    code: Literal["FCA", "CIP", "DAP"]
    label: str
    per_m2: Decimal
    total: Decimal


class ExportPriceOut(BaseModel):
    product: str
    currency: str
    area_m2: Decimal
    containers: int
    components_per_m2: ExportPriceComponentsOut
    variants: list[ExportPriceVariantOut]


class EnrollmentOut(BaseModel):
    id: UUID
    status: str
    next_send_at: datetime | None
