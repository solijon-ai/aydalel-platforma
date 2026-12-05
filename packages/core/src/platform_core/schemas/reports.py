"""Oylik PDF hisobot sxemalari (CLAUDE.md 7.6)."""

from __future__ import annotations

from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field

from platform_core.schemas.common import In


class MonthlyReportIn(In):
    month: str = Field(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$", examples=["2026-11"])


class MonthlyReportOut(BaseModel):
    id: UUID
    month: str
    period_start: date
    period_end: date
    includes_margin: bool
    trigger: str
    lang: str
    size: int
    sent_at: datetime | None = None
    created_at: datetime


class SignedLinkOut(BaseModel):
    url: str
