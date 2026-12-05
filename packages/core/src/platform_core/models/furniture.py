"""Mebel kalkulyatori ("Mening mebelim"): list materiallari, shablonlar, oldindan buyurtmalar.

Yoqiladigan `furniture` moduli. DDL — `migrations/versions/0016_furniture.py`. Hisob mantiqi —
`platform_core.furniture_calc` (sof), servis — `services/furniture.py`.
"""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import Numeric
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, BusinessMixin


class FurnitureMaterial(BusinessMixin, Base):
    """List material (LDSP, fanera, MDF...): o'lchami, qalinligi va list narxi.

    Narx: `product_sku` berilgan va katalogda shu mahsulot narxi bo'lsa — o'sha narx (narx
    tarixi va narx turlari bilan bitta joyda), aks holda `price`. Ikkalasi ham yo'q — "narx
    so'rov bo'yicha".
    """

    __tablename__ = "furniture_materials"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    kind: Mapped[str]
    length_mm: Mapped[int]
    width_mm: Mapped[int]
    thickness_mm: Mapped[Decimal] = mapped_column(Numeric(6, 2))
    price: Mapped[Decimal | None]
    currency: Mapped[str | None]
    product_sku: Mapped[str | None]
    position: Mapped[int] = mapped_column(default=0)
    active: Mapped[bool] = mapped_column(default=True)


class FurnitureTemplate(BusinessMixin, Base):
    """Mebel shabloni: o'lcham chegaralari, uslublar va formulali detallar ro'yxati.

    `calc_mode = consult` — list mebel emas (divan, kreslo): hisob yo'q, "narx so'rov bo'yicha".
    """

    __tablename__ = "furniture_templates"

    code: Mapped[str]
    kind: Mapped[str]
    calc_mode: Mapped[str] = mapped_column(default="sheet")
    name: Mapped[dict[str, Any]]
    description: Mapped[dict[str, Any]] = mapped_column(default=dict)
    main_material: Mapped[str | None]
    params: Mapped[dict[str, Any]] = mapped_column(default=dict)
    variables: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    parts: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    extras: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    styles: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    position: Mapped[int] = mapped_column(default=0)
    active: Mapped[bool] = mapped_column(default=True)
    is_public: Mapped[bool] = mapped_column(default=True)


class FurniturePreorder(BusinessMixin, Base):
    """Saytdan oldindan buyurtma: tanlangan shablon, o'lchamlar, hisob nusxasi va to'lov usuli.

    Hisob serverda qayta bajariladi (mijoz yuborgan raqamga ishonilmaydi) va shu holicha
    saqlanadi: keyin narx o'zgarsa ham mijozga nima ko'rsatilgani ma'lum.
    """

    __tablename__ = "furniture_preorders"

    deal_id: Mapped[UUID | None]
    contact_id: Mapped[UUID | None]
    owner_id: Mapped[UUID | None]
    # To'plam buyurtmasida — to'plam kodi (`collection_id` bilan).
    template_code: Mapped[str]
    collection_id: Mapped[UUID | None]
    style_code: Mapped[str | None]
    params: Mapped[dict[str, Any]] = mapped_column(default=dict)
    calc: Mapped[dict[str, Any]] = mapped_column(default=dict)
    total: Mapped[Decimal | None]
    currency: Mapped[str]
    payment_method: Mapped[str] = mapped_column(default="cash")
    status: Mapped[str] = mapped_column(default="new")
    nasiya_status: Mapped[str] = mapped_column(default="not_applicable")
    nasiya_application_id: Mapped[str | None]
    nasiya_checked_at: Mapped[datetime | None]
    note: Mapped[str | None]


class FurnitureNode(BusinessMixin, Base):
    """Katalog taksonomiyasi: xona (`room`) yoki modul/kategoriya (`category`). Tenant sozlaydi."""

    __tablename__ = "furniture_nodes"

    kind: Mapped[str]
    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    description: Mapped[dict[str, Any]] = mapped_column(default=dict)
    image_key: Mapped[str | None]
    position: Mapped[int] = mapped_column(default=0)
    active: Mapped[bool] = mapped_column(default=True)


class FurnitureProductLink(BusinessMixin, Base):
    """Katalog mahsuloti → xona/modul (ko'p-ko'pga)."""

    __tablename__ = "furniture_product_links"

    node_id: Mapped[UUID]
    product_id: Mapped[UUID]
    position: Mapped[int] = mapped_column(default=0)


class FurnitureCollection(BusinessMixin, Base):
    """To'plam (garnitur): rasmlar, guruhlangan xususiyatlar. Narx — tarkibdagi mahsulotlardan."""

    __tablename__ = "furniture_collections"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    description: Mapped[dict[str, Any]] = mapped_column(default=dict)
    room_id: Mapped[UUID | None]
    photo_keys: Mapped[list[str]] = mapped_column(default=list)
    # [{"title": {"uz": ...}, "items": [{"label": {"uz": ...}, "value": {"uz": ...}}]}]
    characteristics: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    delivery_note: Mapped[dict[str, Any]] = mapped_column(default=dict)
    is_popular: Mapped[bool] = mapped_column(default=False)
    is_public: Mapped[bool] = mapped_column(default=True)
    active: Mapped[bool] = mapped_column(default=True)
    position: Mapped[int] = mapped_column(default=0)


class FurnitureCollectionItem(BusinessMixin, Base):
    """To'plam tarkibi: mahsulot va miqdor chegaralari (`min_qty = 0` — ixtiyoriy)."""

    __tablename__ = "furniture_collection_items"

    collection_id: Mapped[UUID]
    product_id: Mapped[UUID]
    default_qty: Mapped[int] = mapped_column(default=1)
    min_qty: Mapped[int] = mapped_column(default=0)
    max_qty: Mapped[int] = mapped_column(default=1)
    position: Mapped[int] = mapped_column(default=0)
