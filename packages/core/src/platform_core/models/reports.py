"""Oylik PDF hisobotlar (CLAUDE.md 7.6). DDL — `migrations/versions/0014_reports.py`."""

from __future__ import annotations

from datetime import date, datetime
from uuid import UUID

from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, BusinessMixin


class MonthlyReport(BusinessMixin, Base):
    __tablename__ = "monthly_reports"

    month: Mapped[str]
    period_start: Mapped[date]
    period_end: Mapped[date]
    file_id: Mapped[UUID]
    includes_margin: Mapped[bool] = mapped_column(default=False)
    trigger: Mapped[str] = mapped_column(default="manual")
    lang: Mapped[str] = mapped_column(default="uz")
    sent_at: Mapped[datetime | None]
