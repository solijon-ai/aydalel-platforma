"""Marketing, hamkorlar va retention sxemalari."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from platform_core.money import Currency, Percent, PositiveMoney
from platform_core.schemas.common import In, Localized, LongText, Name, ShortText, Tags

ContentKind = Literal["expert", "test", "before_after", "story", "review", "other"]


class ContentItemIn(In):
    platform: Literal["instagram", "facebook", "telegram", "youtube", "tiktok", "linkedin", "other"]
    account_ref: ShortText
    external_id: ShortText | None = None
    kind: ContentKind = "other"
    hook_text: LongText | None = None
    caption: LongText | None = None
    url: ShortText | None = None
    status: Literal["idea", "planned", "filming", "published", "archived"] = "idea"
    planned_on: date | None = None
    published_at: datetime | None = None
    assignee_id: UUID | None = None
    collab_partner_id: UUID | None = None
    script_id: UUID | None = None
    duration_sec: int | None = Field(default=None, ge=1, le=7200)


class ContentStatsIn(In):
    content_id: UUID
    day: date
    views: int = Field(default=0, ge=0)
    reach: int = Field(default=0, ge=0)
    retention_3s: Percent | None = None
    completion_rate: Percent | None = None
    likes: int = Field(default=0, ge=0)
    comments: int = Field(default=0, ge=0)
    shares: int = Field(default=0, ge=0)
    saves: int = Field(default=0, ge=0)
    profile_visits: int = Field(default=0, ge=0)
    direct_messages: int = Field(default=0, ge=0)
    avg_watch_time_ms: int | None = Field(default=None, ge=0)
    total_watch_time_ms: int | None = Field(default=None, ge=0)
    skip_rate: Percent | None = None


class ContentScriptIn(In):
    title: Name
    kind: ContentKind = "other"
    structure: dict[str, str] = Field(default_factory=dict, max_length=10)
    status: Literal["draft", "approved", "used"] = "draft"
    tags: Tags = Field(default_factory=list)


class ShootingDayIn(In):
    day: date
    location: ShortText | None = None
    script_ids: list[str] = Field(default_factory=list, max_length=50)
    notes: LongText | None = None


AutoreplyChannel = Literal["instagram", "facebook", "whatsapp", "telegram"]


def _default_channels() -> list[AutoreplyChannel]:
    return ["instagram"]


class AutoreplyIn(In):
    keyword: str = Field(min_length=2, max_length=60)
    match: Literal["exact", "contains"] = "contains"
    scope: Literal["comments", "dm", "both"] = "both"
    channels: list[AutoreplyChannel] = Field(default_factory=_default_channels, min_length=1)
    reply_text: Localized
    questions: list[dict[str, Any]] = Field(default_factory=list, max_length=5)
    content_item_id: UUID | None = None
    task_minutes: int = Field(default=5, ge=1, le=1440)
    active: bool = True


class PartnerIn(In):
    contact_id: UUID
    kind: Literal["master", "designer", "builder", "blogger", "neighbor", "other"]
    code: str | None = Field(default=None, pattern=r"^[A-Z0-9][A-Z0-9-]{2,30}$")
    currency: Currency | None = None
    cashback_pct: Percent | None = None
    active: bool = True
    business: ShortText | None = None


class PayoutIn(In):
    amount: PositiveMoney = Field(gt=0)
    note: ShortText | None = None
    method: Literal["cash", "bank", "card", "other"] = "cash"


class PointsAdjustIn(In):
    points: int = Field(ge=-1_000_000, le=1_000_000)
    reason: ShortText


class ReferralIn(In):
    partner_id: UUID
    direction: Literal["in", "out"]
    contact_id: UUID | None = None
    deal_id: UUID | None = None
    note: LongText | None = None


class ContentReportRow(In):
    content_id: UUID
    kind: str
    hook_text: str | None
    views: int
    leads: int
    won: int
    revenue: str
    retention_3s: str | None
    direct_messages: int


def decimal_or_none(value: Decimal | None) -> str | None:
    return None if value is None else str(value)


# --- Javob sxemalari ---


class ContentRowOut(BaseModel):
    """Video → sotuv: bitta post bo'yicha ko'rsatkichlar."""

    content_id: UUID
    kind: str
    hook_text: str | None
    views: int
    reach: int = 0
    shares: int = 0
    saves: int = 0
    direct_messages: int
    # 3 s ushlab qolish (%) = 100 − reels_skip_rate (yoki qo'lda kiritilgan qiymat).
    retention_3s: Decimal | None
    # Oxirigacha ko'rish (%) — Graph API bermaydi, qo'lda (Instagram ilovasidagi statistika).
    completion_rate: Decimal | None = None
    # O'rtacha ko'rish vaqti (s) — `ig_reels_avg_watch_time`.
    avg_watch_time_sec: Decimal | None = None
    # O'rtacha ko'rilgan ulush (%) = o'rtacha ko'rish vaqti / video davomiyligi (taxminiy).
    avg_view_pct: Decimal | None = None
    leads: int
    won: int
    revenue: Decimal


class ContentKindStatsOut(BaseModel):
    # Yig'indi `Decimal` sifatida hisoblanadi, shuning uchun sanoqlar ham satr ko'rinishida keladi.
    views: Decimal
    leads: Decimal
    won: Decimal
    revenue: Decimal


class WeakHookFinding(BaseModel):
    code: Literal["weak_hook"]
    content_id: UUID
    retention_3s: Decimal


class WeakCtaFinding(BaseModel):
    code: Literal["weak_cta"]
    content_id: UUID
    views: int


class SalesGapFinding(BaseModel):
    code: Literal["sales_gap"]
    content_id: UUID
    leads: int


ContentFinding = Annotated[
    WeakHookFinding | WeakCtaFinding | SalesGapFinding, Field(discriminator="code")
]


class ContentAnalysisOut(BaseModel):
    best_kind: str | None
    by_kind: dict[str, ContentKindStatsOut]
    findings: list[ContentFinding]


class ContentReportOut(BaseModel):
    items: list[ContentRowOut]
    analysis: ContentAnalysisOut


class LeaderboardRowOut(BaseModel):
    rank: int
    partner_id: UUID
    name: str
    code: str
    level: str | None
    points_year: int


class RetentionAtRiskOut(BaseModel):
    count: int
    lifetime_revenue: Decimal


class RetentionCohortOut(BaseModel):
    cohort: str
    customers: int
    returned: int
    rate: Decimal | None


class RetentionMetricsOut(BaseModel):
    currency: str
    buyers: int
    repeat_share: Decimal | None
    churn_rate: Decimal | None
    at_risk: RetentionAtRiskOut
    by_status: dict[str, int]
    cohorts: list[RetentionCohortOut]


class AudienceOut(BaseModel):
    """Reklama auditoriyasi: SHA-256 telefonlar (faqat rozilik berganlar)."""

    kind: str
    schema_: Literal["PHONE_SHA256"] = Field(alias="schema")
    count: int
    data: list[str]


class ProductRecommendationOut(BaseModel):
    product_id: UUID
    name: str
    buyers: int
