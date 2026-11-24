"""Deklarativ asos va umumiy ustunlar. Jadval DDL'i migratsiyalarda qo'lda yoziladi."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import DateTime, FetchedValue, ForeignKey, Numeric, Text, func, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    type_annotation_map = {  # noqa: RUF012 - SQLAlchemy shu nomdagi sinf atributini kutadi
        str: Text,
        datetime: DateTime(timezone=True),
        dict[str, Any]: JSONB,
        list[str]: ARRAY(Text),
        list[dict[str, Any]]: JSONB,
        Decimal: Numeric(18, 2),
    }
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012


class IdMixin:
    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))


class CreatedAtMixin:
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class TimestampMixin(CreatedAtMixin):
    # updated_at ni bazadagi set_updated_at() triggeri yangilaydi.
    updated_at: Mapped[datetime] = mapped_column(
        server_default=func.now(), server_onupdate=FetchedValue()
    )


class TenantMixin:
    tenant_id: Mapped[UUID] = mapped_column(ForeignKey("tenants.id"), index=True)


class BusinessMixin(IdMixin, TenantMixin, TimestampMixin):
    """Biznes jadvali asosi: `db.ddl.business_table` yaratgan ustunlar."""

    created_by: Mapped[UUID | None]
    deleted_at: Mapped[datetime | None]


class JournalMixin(IdMixin, TenantMixin, CreatedAtMixin):
    """Faqat qo'shiladigan jurnal jadvali (`business_table(..., append_only=True)`)."""

    created_by: Mapped[UUID | None]
