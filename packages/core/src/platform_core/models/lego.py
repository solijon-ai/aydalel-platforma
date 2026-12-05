"""Modulli uylar (CLAUDE.md 7.18): uy turlari va bo'lib to'lash rejalari.

DDL — `migrations/versions/0015_lego.py`. Narx va shartlar tenant ma'lumoti.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import Numeric
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, BusinessMixin


class HouseType(BusinessMixin, Base):
    __tablename__ = "house_types"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    description: Mapped[dict[str, Any]] = mapped_column(default=dict)
    area_m2: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    rooms: Mapped[int] = mapped_column(default=0)
    floors: Mapped[int] = mapped_column(default=1)
    base_price: Mapped[Decimal]
    currency: Mapped[str]
    # [{"code": ..., "name": {"uz": ...}, "price": "1200.00"}] — narx matn (JSON'da Decimal yo'q)
    options: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    photo_keys: Mapped[list[str]] = mapped_column(default=list)
    is_public: Mapped[bool] = mapped_column(default=True)
    active: Mapped[bool] = mapped_column(default=True)
    position: Mapped[int] = mapped_column(default=0)


class HouseInstallmentPlan(BusinessMixin, Base):
    __tablename__ = "house_installment_plans"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    months: Mapped[int]
    down_payment_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal(0))
    markup_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal(0))
    # Bo'sh — hamma uy turiga; aks holda faqat shu turga.
    house_type_id: Mapped[UUID | None]
    active: Mapped[bool] = mapped_column(default=True)
    position: Mapped[int] = mapped_column(default=0)
