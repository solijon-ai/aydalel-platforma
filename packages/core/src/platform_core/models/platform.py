"""Platforma darajasidagi jadvallar (tenantga tegishli emas): adminlar va sozlamalar."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from sqlalchemy import ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, TimestampMixin


class PlatformAdmin(Base):
    """Platforma admini. Faqat serverda (CLI) tayinlanadi — ilova bu jadvalga yoza olmaydi."""

    __tablename__ = "platform_admins"

    account_id: Mapped[UUID] = mapped_column(ForeignKey("accounts.id"), primary_key=True)
    note: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class PlatformSetting(TimestampMixin, Base):
    """Kalit → qiymat. Sir `ciphertext`da (envelope encryption), ochiq qiymat `value`da."""

    __tablename__ = "platform_settings"

    key: Mapped[str] = mapped_column(primary_key=True)
    value: Mapped[str | None]
    ciphertext: Mapped[str | None]
    updated_by: Mapped[UUID | None] = mapped_column(ForeignKey("accounts.id"))
