"""Katalog va narxlar (CLAUDE.md 7.9): mahsulotlar, birliklar, narx turlari, narx tarixi,
tannarx. Keskin narx o'zgarishi tasdiqsiz qo'llanmaydi."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict, NotFound, PermissionDenied, ValidationFailed
from platform_core.models.crm import (
    CustomFieldDefinition,
    LeadSource,
    Price,
    PriceHistory,
    PriceList,
    Product,
    ProductCost,
    Unit,
)
from platform_core.money import q2
from platform_core.phones import normalize_phone
from platform_core.rbac import Principal
from platform_core.schemas.crm import (
    CustomFieldIn,
    LeadSourceIn,
    PriceListIn,
    ProductCostIn,
    ProductIn,
    UnitIn,
)
from platform_core.services import approvals, audit, outbox, settings
from platform_core.timeutil import tenant_today_for


async def _check_options(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    field_type = data.get("field_type") or (existing.field_type if existing else None)
    options = data.get("options")
    if options is not None:
        for option in options:
            if not isinstance(option, dict) or not isinstance(option.get("code"), str):
                raise ValidationFailed("validation.custom_fields", details={"field": "options"})
    if field_type in {"select", "multiselect"} and not (
        options or (existing.options if existing else None)
    ):
        raise ValidationFailed("validation.custom_fields", details={"field": "options"})
    return data


CUSTOM_FIELDS = resources.register(
    resources.ResourceSpec(
        key="custom-fields",
        reference=True,
        object_type="custom_field",
        model=CustomFieldDefinition,
        fields=CustomFieldIn,
        read="tenant.read",
        manage="tenant.manage",
        tag="settings",
        filters=("entity",),
        immutable=("entity", "key"),
        before_save=_check_options,
    )
)

UNITS = resources.register(
    resources.ResourceSpec(
        key="units",
        reference=True,
        object_type="unit",
        model=Unit,
        fields=UnitIn,
        read="tenant.read",
        manage="tenant.manage",
        tag="settings",
        filters=("kind",),
        immutable=("code",),
    )
)


async def _source_phone(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    if data.get("phone") is not None:
        code = await settings.get_value(session, principal.tenant_id, "phone_country_code")
        data["phone"] = normalize_phone(data["phone"], code)
    return data


LEAD_SOURCES = resources.register(
    resources.ResourceSpec(
        key="lead-sources",
        reference=True,
        object_type="lead_source",
        model=LeadSource,
        fields=LeadSourceIn,
        read="crm.read",
        manage="crm.configure",
        tag="crm",
        search=("name", "code", "utm_campaign"),
        filters=("kind", "channel", "market", "active", "ad_campaign_id", "content_item_id"),
        immutable=("code",),
        before_save=_source_phone,
    )
)


# Artikul (SKU) avtomatik: nomdan lotincha qisqa kod ("Ko'k saroy" → "kok-saroy"); band bo'lsa
# "-2", "-3"... Kod sayt manzilida ham ishlatiladi (`/products/<sku>`), shuning uchun faqat
# lotin harf, raqam va chiziqcha.
_CYRILLIC = {
    ch: ("" if lat == "-" else lat)  # "-" — tushib qoladigan harf (ъ, ь)
    for ch, lat in zip(
        "абвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ",
        [
            "a",
            "b",
            "v",
            "g",
            "d",
            "e",
            "yo",
            "j",
            "z",
            "i",
            "y",
            "k",
            "l",
            "m",
            "n",
            "o",
            "p",
            "r",
            "s",
            "t",
            "u",
            "f",
            "h",
            "ts",
            "ch",
            "sh",
            "sch",
            "-",
            "y",
            "-",
            "e",
            "yu",
            "ya",
            "o",
            "q",
            "g",
            "h",
        ],
        strict=True,
    )
}
# NFKD bilan lotinga tushmaydigan belgilar ("10×20" → "10x20", turkcha "ı")
_SKU_EXTRA = {"×": "x", "ı": "i", "ß": "ss", "æ": "ae", "ø": "o", "ł": "l", "đ": "d"}
_SKU_NAME_LANGS = ("uz", "en", "ru")
SKU_BASE_MAX = 60


def sku_base(name: dict[str, Any]) -> str:
    """Mahsulot nomidan artikul asosi. Lotin nom bo'lmasa (masalan, faqat xitoycha) — "p"."""
    langs = [*_SKU_NAME_LANGS, *(k for k in name if k not in _SKU_NAME_LANGS)]
    for lang in langs:
        value = name.get(lang)
        if not isinstance(value, str) or not value.strip():
            continue
        lowered = value.strip().lower()
        chars = "".join(
            _CYRILLIC[ch] if ch in _CYRILLIC else _SKU_EXTRA.get(ch, ch) for ch in lowered
        )
        chars = chars.replace("-", " ")
        ascii_text = unicodedata.normalize("NFKD", chars).encode("ascii", "ignore").decode()
        # O'zbekcha tutuq belgisi (o', g') so'zni bo'lmaydi: "ko'k" → "kok"
        ascii_text = re.sub(r"['`]", "", ascii_text)
        slug = re.sub(r"[^a-z0-9]+", "-", ascii_text).strip("-")
        if slug:
            if len(slug) > SKU_BASE_MAX:
                slug = slug[:SKU_BASE_MAX].rsplit("-", 1)[0] or slug[:SKU_BASE_MAX]
            return slug
    return "p"


async def unique_sku(session: AsyncSession, tenant_id: UUID, name: dict[str, Any]) -> str:
    """Kompaniya ichida band bo'lmagan artikul: `kok-saroy`, `kok-saroy-2`, ..."""
    base = sku_base(name)
    taken = set(
        (
            await session.scalars(
                select(Product.sku).where(
                    Product.tenant_id == tenant_id,
                    Product.deleted_at.is_(None),
                    (Product.sku == base) | Product.sku.like(f"{base}-%"),
                )
            )
        ).all()
    )
    if base not in taken:
        return base
    n = 2
    while f"{base}-{n}" in taken:
        n += 1
    return f"{base}-{n}"


async def _check_product(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    code = data.get("unit_code")
    if code is not None and not await unit_exists(session, principal.tenant_id, code):
        raise ValidationFailed("catalog.unknown_unit", details={"unit": code})
    # Rasmlar saytda ochiq ko'rinadi: faqat shu kompaniyaning ommaviy fayllari
    public_prefix = f"tenants/{principal.tenant_id}/public/"
    for key in data.get("photo_keys") or []:
        if not key.startswith(public_prefix) or ".." in key:
            raise ValidationFailed("catalog.bad_photo_key", details={"field": "photo_keys"})
    if not data.get("sku"):
        # Yangi mahsulot — artikul nomdan; tahrirda bo'sh qoldirilsa — eskisi saqlanadi
        data.pop("sku", None)
        if existing is None:
            data["sku"] = await unique_sku(session, principal.tenant_id, data.get("name") or {})
    return data


async def _no_delete_with_stock(session: AsyncSession, principal: Principal, obj: Product) -> None:
    """Omborda qoldig'i yoki faol broni bor mahsulot o'chirilmaydi: aks holda partiyalar
    "egasiz" qoladi (ombor, tannarx va namunalarda nomsiz qator) va sotuvdan tushib qoladi."""
    from platform_core.models.finance import Reservation, StockBatch

    stock = (
        await session.execute(
            select(StockBatch.id)
            .where(
                StockBatch.tenant_id == principal.tenant_id,
                StockBatch.product_id == obj.id,
                StockBatch.deleted_at.is_(None),
                StockBatch.quantity > 0,
            )
            .limit(1)
        )
    ).first()
    reserved = (
        await session.execute(
            select(Reservation.id)
            .where(
                Reservation.tenant_id == principal.tenant_id,
                Reservation.product_id == obj.id,
                Reservation.deleted_at.is_(None),
                Reservation.status == "active",
            )
            .limit(1)
        )
    ).first()
    if stock is not None or reserved is not None:
        raise Conflict("catalog.product_has_stock", details={"sku": obj.sku})


PRODUCTS = resources.register(
    resources.ResourceSpec(
        key="products",
        reference=True,
        object_type="product",
        model=Product,
        fields=ProductIn,
        read="catalog.read",
        manage="catalog.manage",
        tag="catalog",
        search=("sku", "name", "category"),
        filters=("category", "unit_code", "is_public", "active", "tags"),
        custom_fields_entity="product",
        custom_fields_column="attributes",
        before_save=_check_product,
        before_delete=_no_delete_with_stock,
    )
)


async def _one_default_list(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    if data.get("is_default"):
        lists = (
            await session.scalars(
                select(PriceList).where(
                    PriceList.tenant_id == principal.tenant_id,
                    PriceList.is_default.is_(True),
                    PriceList.deleted_at.is_(None),
                )
            )
        ).all()
        for item in lists:
            if existing is None or item.id != existing.id:
                item.is_default = False
        await session.flush()
    return data


PRICE_LISTS = resources.register(
    resources.ResourceSpec(
        key="price-lists",
        reference=True,
        object_type="price_list",
        model=PriceList,
        fields=PriceListIn,
        read="catalog.read",
        manage="prices.manage",
        tag="catalog",
        filters=("currency", "is_public", "active"),
        immutable=("code", "currency"),
        before_save=_one_default_list,
        ordering="position",
    )
)


class _PriceFields(BaseModel):
    price_list_id: UUID
    product_id: UUID
    amount: Decimal
    currency: str
    min_price: Decimal | None = None


PRICES = resources.register(
    resources.ResourceSpec(
        key="prices",
        reference=True,
        object_type="price",
        model=Price,
        fields=_PriceFields,
        read="catalog.read",
        manage="prices.manage",
        tag="catalog",
        filters=("price_list_id", "product_id", "currency"),
        creatable=False,
        updatable=False,
    )
)


class _HistoryFields(BaseModel):
    price_list_id: UUID
    product_id: UUID
    old_amount: Decimal | None = None
    new_amount: Decimal
    currency: str
    change_pct: Decimal | None = None
    approval_id: UUID | None = None


async def _history_names(
    session: AsyncSession, principal: Principal, items: list[dict[str, Any]]
) -> None:
    """Narx tarixi qatoriga mahsulot va narx turi nomi. Arxivlangan/o'chirilgan mahsulot ham
    nomi bilan ko'rinadi: tarix o'chirilgan yozuvga ishora qilsa ham o'qiladigan bo'lishi kerak."""
    product_ids = {i["product_id"] for i in items if i.get("product_id")}
    list_ids = {i["price_list_id"] for i in items if i.get("price_list_id")}
    products = (
        {
            row.id: row
            for row in (
                await session.execute(
                    select(Product.id, Product.sku, Product.name, Product.deleted_at).where(
                        Product.tenant_id == principal.tenant_id, Product.id.in_(product_ids)
                    )
                )
            ).all()
        }
        if product_ids
        else {}
    )
    lists = (
        {
            row.id: row
            for row in (
                await session.execute(
                    select(PriceList.id, PriceList.name, PriceList.deleted_at).where(
                        PriceList.tenant_id == principal.tenant_id, PriceList.id.in_(list_ids)
                    )
                )
            ).all()
        }
        if list_ids
        else {}
    )
    for item in items:
        product = products.get(item.get("product_id"))
        item["product_sku"] = product.sku if product else None
        item["product_name"] = product.name if product else None
        item["product_deleted"] = bool(product and product.deleted_at is not None)
        price_list = lists.get(item.get("price_list_id"))
        item["price_list_name"] = price_list.name if price_list else None


PRICE_HISTORY = resources.register(
    resources.ResourceSpec(
        key="price-history",
        reference=True,
        object_type="price_history",
        model=PriceHistory,
        fields=_HistoryFields,
        read="catalog.read",
        manage="prices.manage",
        tag="catalog",
        filters=("price_list_id", "product_id"),
        ranges=("created_at",),
        creatable=False,
        updatable=False,
        deletable=False,
        readonly={
            "product_sku": str,
            "product_name": dict[str, Any],
            "product_deleted": bool,
            "price_list_name": dict[str, Any],
        },
        decorate=_history_names,
    )
)

PRODUCT_COSTS = resources.register(
    resources.ResourceSpec(
        key="product-costs",
        object_type="product_cost",
        model=ProductCost,
        fields=ProductCostIn,
        read="finance.view_margin",
        manage="finance.view_margin",
        tag="catalog",
        filters=("product_id", "currency"),
        ranges=("valid_from",),
    )
)


async def unit_exists(session: AsyncSession, tenant_id: UUID, code: str) -> bool:
    found = await session.scalar(
        select(Unit.id).where(
            Unit.tenant_id == tenant_id, Unit.code == code, Unit.deleted_at.is_(None)
        )
    )
    return found is not None


async def unit_kind(session: AsyncSession, tenant_id: UUID, code: str) -> str | None:
    kind: str | None = await session.scalar(
        select(Unit.kind).where(
            Unit.tenant_id == tenant_id, Unit.code == code, Unit.deleted_at.is_(None)
        )
    )
    return kind


async def get_product(session: AsyncSession, tenant_id: UUID, product_id: UUID) -> Product:
    product = await session.scalar(
        select(Product).where(
            Product.tenant_id == tenant_id,
            Product.id == product_id,
            Product.deleted_at.is_(None),
        )
    )
    if product is None:
        raise ValidationFailed("validation.invalid_reference", details={"field": "product_id"})
    return product


async def find_product_by_sku(session: AsyncSession, tenant_id: UUID, sku: str) -> Product | None:
    product: Product | None = await session.scalar(
        select(Product).where(
            Product.tenant_id == tenant_id, Product.sku == sku, Product.deleted_at.is_(None)
        )
    )
    return product


async def find_products_by_name(
    session: AsyncSession, tenant_id: UUID, name: str, *, limit: int = 2
) -> list[Product]:
    """Nomi (istalgan tildagi, katta-kichik harfsiz) aynan mos mahsulotlar — artikulsiz importlar
    uchun. Bir nechta chiqsa, chaqiruvchi "noaniq" deb rad etadi."""
    value = name.strip().lower()
    if not value:
        return []
    found = await session.scalars(
        select(Product)
        .where(
            Product.tenant_id == tenant_id,
            Product.deleted_at.is_(None),
            text(
                "EXISTS (SELECT 1 FROM jsonb_each_text(products.name) AS n "
                "WHERE lower(btrim(n.value)) = :product_name)"
            ).bindparams(product_name=value),
        )
        .limit(limit)
    )
    return list(found.all())


async def find_price_list(session: AsyncSession, tenant_id: UUID, code: str) -> PriceList | None:
    item: PriceList | None = await session.scalar(
        select(PriceList).where(
            PriceList.tenant_id == tenant_id,
            PriceList.code == code,
            PriceList.deleted_at.is_(None),
        )
    )
    return item


async def price_for(
    session: AsyncSession, tenant_id: UUID, product_id: UUID, currency: str
) -> Price | None:
    """Bitim valyutasidagi narx: avval standart narx turi, keyin shu valyutadagi birinchisi."""
    rows = (
        await session.execute(
            select(Price, PriceList)
            .join(PriceList, PriceList.id == Price.price_list_id)
            .where(
                Price.tenant_id == tenant_id,
                Price.product_id == product_id,
                Price.currency == currency,
                Price.deleted_at.is_(None),
                PriceList.active.is_(True),
                PriceList.deleted_at.is_(None),
            )
            .order_by(PriceList.is_default.desc(), PriceList.position, PriceList.code)
        )
    ).all()
    return rows[0][0] if rows else None


async def latest_cost(
    session: AsyncSession,
    tenant_id: UUID,
    product_id: UUID,
    currency: str,
    *,
    today: date | None = None,
) -> Decimal | None:
    """Tenant bugungi sanasida amaldagi tannarx (`today` — tsiklda zonani qayta o'qimaslik uchun)."""
    today = today or await tenant_today_for(session, tenant_id)
    cost: Decimal | None = await session.scalar(
        select(ProductCost.cost_price)
        .where(
            ProductCost.tenant_id == tenant_id,
            ProductCost.product_id == product_id,
            ProductCost.currency == currency,
            ProductCost.deleted_at.is_(None),
            ProductCost.valid_from <= today,
        )
        .order_by(ProductCost.valid_from.desc(), ProductCost.id.desc())
        .limit(1)
    )
    return cost


@dataclass(frozen=True, slots=True)
class PriceSetResult:
    status: str
    price: Price | None
    approval_id: UUID | None = None


async def _apply_price(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    price_list: PriceList,
    product_id: UUID,
    amount: Decimal,
    min_price: Decimal | None,
    actor: UUID | None,
    approval_id: UUID | None = None,
) -> Price:
    price = await session.scalar(
        select(Price)
        .where(
            Price.tenant_id == tenant_id,
            Price.price_list_id == price_list.id,
            Price.product_id == product_id,
            Price.deleted_at.is_(None),
        )
        .with_for_update()
    )
    old_amount = price.amount if price else None
    if price is None:
        price = Price(
            tenant_id=tenant_id,
            price_list_id=price_list.id,
            product_id=product_id,
            amount=amount,
            currency=price_list.currency,
            min_price=min_price,
            created_by=actor,
        )
        session.add(price)
    else:
        price.amount = amount
        if min_price is not None:
            price.min_price = min_price
    change_pct = q2((amount - old_amount) / old_amount * 100) if old_amount else None
    session.add(
        PriceHistory(
            tenant_id=tenant_id,
            price_list_id=price_list.id,
            product_id=product_id,
            old_amount=old_amount,
            new_amount=amount,
            currency=price_list.currency,
            change_pct=change_pct,
            approval_id=approval_id,
            created_by=actor,
        )
    )
    await session.flush()
    await outbox.emit(
        session,
        tenant_id=tenant_id,
        event_type="price.changed",
        payload={
            "product_id": str(product_id),
            "price_list_id": str(price_list.id),
            "old": str(old_amount) if old_amount is not None else None,
            "new": str(amount),
        },
    )
    return price


async def set_price(
    session: AsyncSession,
    principal: Principal,
    *,
    price_list_id: UUID,
    product_id: UUID,
    amount: Decimal,
    min_price: Decimal | None = None,
    reason: str | None = None,
) -> PriceSetResult:
    """Narx o'rnatish. Oldingisidan keskin farq qilsa (sozlama, standart 30%) — tasdiq so'raladi."""
    if not principal.can("prices.manage"):
        raise PermissionDenied()
    if min_price is not None:
        resources.assert_sensitive_write(principal, {"min_price": min_price})
    price_list = await session.scalar(
        select(PriceList).where(
            PriceList.tenant_id == principal.tenant_id,
            PriceList.id == price_list_id,
            PriceList.deleted_at.is_(None),
        )
    )
    if price_list is None:
        raise NotFound()
    await get_product(session, principal.tenant_id, product_id)
    current = await session.scalar(
        select(Price).where(
            Price.tenant_id == principal.tenant_id,
            Price.price_list_id == price_list_id,
            Price.product_id == product_id,
            Price.deleted_at.is_(None),
        )
    )
    if (
        current is not None
        and current.amount == amount
        and (min_price is None or current.min_price == min_price)
    ):
        return PriceSetResult("unchanged", current)

    threshold = Decimal(
        str(await settings.get_value(session, principal.tenant_id, "price_change_threshold_pct"))
    )
    if current is not None and current.amount > 0:
        change = abs(amount - current.amount) / current.amount * 100
        if change > threshold and not principal.is_superuser:
            approval = await approvals.request(
                session,
                tenant_id=principal.tenant_id,
                kind="price_change",
                object_type="price",
                object_id=current.id,
                requested_by=principal.membership_id,
                reason=reason,
                payload={
                    "price_list_id": str(price_list_id),
                    "product_id": str(product_id),
                    "old": str(current.amount),
                    "new": str(amount),
                    "min_price": str(min_price) if min_price is not None else None,
                    "change_pct": str(q2(change)),
                },
            )
            return PriceSetResult("pending_approval", current, approval.id)

    price = await _apply_price(
        session,
        tenant_id=principal.tenant_id,
        price_list=price_list,
        product_id=product_id,
        amount=amount,
        min_price=min_price,
        actor=principal.membership_id,
    )
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="price.set",
        object_type="price",
        object_id=price.id,
        old={"amount": str(current.amount)} if current else None,
        new={"amount": str(amount), "reason": reason or ""},
    )
    return PriceSetResult("applied", price)


@approvals.handler("price_change")
async def _on_price_decision(
    session: AsyncSession, approval: Any, approved: bool, decided_by: UUID | None
) -> None:
    if not approved:
        return
    payload = approval.payload
    price_list = await session.scalar(
        select(PriceList).where(
            PriceList.tenant_id == approval.tenant_id,
            PriceList.id == UUID(payload["price_list_id"]),
        )
    )
    if price_list is None:
        return
    await _apply_price(
        session,
        tenant_id=approval.tenant_id,
        price_list=price_list,
        product_id=UUID(payload["product_id"]),
        amount=Decimal(payload["new"]),
        min_price=Decimal(payload["min_price"]) if payload.get("min_price") else None,
        actor=approval.requested_by,
        approval_id=approval.id,
    )


def now() -> datetime:
    return datetime.now(UTC)


# --- Shablon bo'limlari ---

from platform_core.services import template_data  # noqa: E402


class _UnitRow(template_data.Row):
    code: str
    name: dict[str, str]
    kind: str = "other"


class _PriceListRow(template_data.Row):
    code: str
    name: dict[str, str]
    currency: str
    is_public: bool = False
    is_default: bool = False
    position: int = 0


class _CustomFieldRow(template_data.Row):
    entity: str
    key: str
    label: dict[str, str]
    field_type: str
    options: list[dict[str, Any]] = Field(default_factory=list)
    required: bool = False
    position: int = 0


class _SourceRow(template_data.Row):
    code: str
    name: str
    kind: str
    channel: str
    market: str = "domestic"
    utm_source: str | None = None
    utm_medium: str | None = None
    utm_campaign: str | None = None


@template_data.section("units", _UnitRow)
async def _seed_units(session: AsyncSession, tenant_id: UUID, rows: list[_UnitRow]) -> int:
    return await template_data.insert_missing(
        session, Unit, tenant_id, [r.model_dump() for r in rows]
    )


@template_data.section("price_lists", _PriceListRow)
async def _seed_price_lists(
    session: AsyncSession, tenant_id: UUID, rows: list[_PriceListRow]
) -> int:
    has_default = await session.scalar(
        select(PriceList.id).where(
            PriceList.tenant_id == tenant_id,
            PriceList.is_default.is_(True),
            PriceList.deleted_at.is_(None),
        )
    )
    data = [r.model_dump() for r in rows]
    if has_default:
        for row in data:
            row["is_default"] = False
    return await template_data.insert_missing(session, PriceList, tenant_id, data)


@template_data.section("custom_fields", _CustomFieldRow)
async def _seed_custom_fields(
    session: AsyncSession, tenant_id: UUID, rows: list[_CustomFieldRow]
) -> int:
    added = 0
    for entity in {r.entity for r in rows}:
        added += await template_data.insert_missing(
            session,
            CustomFieldDefinition,
            tenant_id,
            [r.model_dump(exclude={"entity"}) for r in rows if r.entity == entity],
            key="key",
            scope={"entity": entity},
        )
    return added


@template_data.section("lead_sources", _SourceRow)
async def _seed_sources(session: AsyncSession, tenant_id: UUID, rows: list[_SourceRow]) -> int:
    return await template_data.insert_missing(
        session, LeadSource, tenant_id, [r.model_dump() for r in rows]
    )
