"""Marketing (7.7), hamkorlar va ball tizimi (7.12). DDL — `migrations/versions/0007_marketing.py`."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import BigInteger, Numeric
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, BusinessMixin, JournalMixin

Pct = Numeric(6, 2)


class ContentItem(BusinessMixin, Base):
    """Post / reels: tur, ilmoq, chiqqan sana. So'rov manbasi = aniq post → sotuv summasi."""

    __tablename__ = "content_items"

    platform: Mapped[str]
    account_ref: Mapped[str]
    external_id: Mapped[str | None]
    kind: Mapped[str] = mapped_column(default="other")
    hook_text: Mapped[str | None]
    caption: Mapped[str | None]
    url: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="idea")
    planned_on: Mapped[date | None]
    published_at: Mapped[datetime | None]
    assignee_id: Mapped[UUID | None]
    collab_partner_id: Mapped[UUID | None]
    source_id: Mapped[UUID | None]
    script_id: Mapped[UUID | None]
    duration_sec: Mapped[int | None]


class ContentStatsDaily(BusinessMixin, Base):
    __tablename__ = "content_stats_daily"

    content_id: Mapped[UUID]
    day: Mapped[date]
    views: Mapped[int] = mapped_column(BigInteger, default=0)
    reach: Mapped[int] = mapped_column(BigInteger, default=0)
    retention_3s: Mapped[Decimal | None] = mapped_column(Pct)
    completion_rate: Mapped[Decimal | None] = mapped_column(Pct)
    likes: Mapped[int] = mapped_column(BigInteger, default=0)
    comments: Mapped[int] = mapped_column(BigInteger, default=0)
    shares: Mapped[int] = mapped_column(BigInteger, default=0)
    saves: Mapped[int] = mapped_column(BigInteger, default=0)
    profile_visits: Mapped[int] = mapped_column(BigInteger, default=0)
    direct_messages: Mapped[int] = mapped_column(BigInteger, default=0)
    # Reels (Graph API, 0017): o'rtacha / jami ko'rish vaqti (ms), 3 s ichida o'tkazib yuborish (%).
    avg_watch_time_ms: Mapped[int | None] = mapped_column(BigInteger)
    total_watch_time_ms: Mapped[int | None] = mapped_column(BigInteger)
    skip_rate: Mapped[Decimal | None] = mapped_column(Pct)


class ContentScript(BusinessMixin, Base):
    """Ssenariy kutubxonasi: ilmoq (0–3 s) → muammo → tushuntirish → isbot → chaqiriq."""

    __tablename__ = "content_scripts"

    title: Mapped[str]
    kind: Mapped[str] = mapped_column(default="other")
    structure: Mapped[dict[str, Any]] = mapped_column(default=dict)
    status: Mapped[str] = mapped_column(default="draft")
    tags: Mapped[list[str]] = mapped_column(default=list)


class ShootingDay(BusinessMixin, Base):
    __tablename__ = "shooting_days"

    day: Mapped[date]
    location: Mapped[str | None]
    script_ids: Mapped[list[str]] = mapped_column(default=list)
    notes: Mapped[str | None]


class KeywordAutoreply(BusinessMixin, Base):
    """Kalit so'z avtojavobi: izoh yoki Direct'da "SMETA" → javob, 2 savol, lead, 5 daqiqalik vazifa."""

    __tablename__ = "keyword_autoreplies"

    keyword: Mapped[str]
    match: Mapped[str] = mapped_column(default="contains")
    scope: Mapped[str] = mapped_column(default="both")
    channels: Mapped[list[str]] = mapped_column(default=list)
    reply_text: Mapped[dict[str, Any]]
    questions: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    content_item_id: Mapped[UUID | None]
    task_minutes: Mapped[int] = mapped_column(default=5)
    active: Mapped[bool] = mapped_column(default=True)


class AutoreplyLog(BusinessMixin, Base):
    """Har mijozga bir marta (spam emas): qoida × yuboruvchi takrorlanmaydi."""

    __tablename__ = "autoreply_log"

    rule_id: Mapped[UUID]
    channel: Mapped[str]
    sender_id: Mapped[str]
    comment_id: Mapped[str | None]
    contact_id: Mapped[UUID | None]


class Partner(BusinessMixin, Base):
    """Usta, dizayner, quruvchi, bloger, qo'shni soha: o'z kodi bilan mijoz olib keladi."""

    __tablename__ = "partners"

    contact_id: Mapped[UUID]
    kind: Mapped[str]
    code: Mapped[str]
    level: Mapped[str | None]
    points_balance: Mapped[int] = mapped_column(BigInteger, default=0)
    points_year: Mapped[int] = mapped_column(BigInteger, default=0)
    cashback_balance: Mapped[Decimal] = mapped_column(default=Decimal(0))
    currency: Mapped[str]
    cashback_pct: Mapped[Decimal | None] = mapped_column(Pct)
    active: Mapped[bool] = mapped_column(default=True)
    business: Mapped[str | None]


class CashbackLedger(JournalMixin, Base):
    __tablename__ = "cashback_ledger"

    partner_id: Mapped[UUID]
    deal_id: Mapped[UUID | None]
    kind: Mapped[str]
    amount: Mapped[Decimal]
    currency: Mapped[str]
    note: Mapped[str | None]


class LoyaltyPoints(JournalMixin, Base):
    __tablename__ = "loyalty_points"

    partner_id: Mapped[UUID]
    deal_id: Mapped[UUID | None]
    points: Mapped[int] = mapped_column(BigInteger)
    reason: Mapped[str]


class PartnerReferral(BusinessMixin, Base):
    """Qo'shni soha hamkorlari bilan o'zaro tavsiya hisobi (kim kimga mijoz berdi)."""

    __tablename__ = "partner_referrals"

    partner_id: Mapped[UUID]
    direction: Mapped[str]
    contact_id: Mapped[UUID | None]
    deal_id: Mapped[UUID | None]
    note: Mapped[str | None]
