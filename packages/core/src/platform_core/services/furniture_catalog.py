""" "Mening mebelim" katalogi (`furniture` moduli): xonalar, modullar va to'plamlar.

Ma'lumot qayerda (va nega):
- xonalar va modullar (kategoriyalar) — `furniture_nodes` (`kind = room | category`): tenant
  o'zi qo'shadi, nomlaydi va rasm qo'yadi; shablon faqat boshlang'ich ro'yxatni beradi;
- mebelning o'zi — oddiy katalog mahsuloti (`products`): narx turlari, narx tarixi, rasmlar,
  ombor bir joyda. Xona/modulga bog'lash — `furniture_product_links` (ko'p-ko'pga, tenant
  ichidagi kompozit havola bilan);
- to'plam (garnitur) — `furniture_collections` + tarkibi `furniture_collection_items`
  (miqdor chegaralari). To'plam narxi saqlanmaydi: har so'rovda tanlangan mahsulotlarning
  JORIY ommaviy narxidan serverda hisoblanadi (mijoz yuborgan summaga ishonilmaydi);
- "N so'm/oy" satri — tenant sozlamasi `furniture.installment` (muddat, ustama %; standart
  0 % — haqiqiy shartni mijoz Nasiya provayderi bilan kelishadi).

Narx qoidasi (o'ylab topilmaydi): faqat ommaviy narx turlaridan (`price_lists.is_public`);
`furniture.price_list` sozlamasi bo'lsa — avval o'sha. Valyuta boshqa bo'lsa — kun kursi bilan;
kurs yoki narx yo'q bo'lsa — jami ko'rsatilmaydi ("narxni menejer aytadi").
"""

from __future__ import annotations

from decimal import ROUND_UP, Decimal
from math import ceil
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import NotFound, ValidationFailed
from platform_core.i18n import localized, translate
from platform_core.models.crm import Deal, DealItem, Price, PriceList, Product
from platform_core.models.furniture import (
    FurnitureCollection,
    FurnitureCollectionItem,
    FurnitureNode,
    FurnitureProductLink,
)
from platform_core.money import CENT, ZERO, q2
from platform_core.rbac import Principal
from platform_core.schemas.ads import LeadIn
from platform_core.schemas.furniture import (
    FurnitureCollectionIn,
    FurnitureCollectionItemIn,
    FurnitureNodeIn,
    FurniturePreorderOut,
    FurnitureProductLinkIn,
    FurnitureSettingsIn,
    SetOrderIn,
    SetQuoteIn,
)
from platform_core.services import catalog, deals, furniture, outbox, public_site, template_data

_HUNDRED = Decimal(100)
MAX_PAGE_SIZE = 48


# --- Resurslar (xodimlar paneli: CRUD, audit, ruxsat) -------------------------------------------


def _check_public_key(principal: Principal, key: str) -> None:
    """Faqat shu kompaniyaning ommaviy fayllari (boshqa tenant yoki shaxsiy fayl emas)."""
    prefix = f"tenants/{principal.tenant_id}/public/"
    if not key.startswith(prefix) or ".." in key:
        raise ValidationFailed("furniture.bad_photo_key")


async def _node_before_save(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    if data.get("image_key"):
        _check_public_key(principal, data["image_key"])
    return data


async def _collection_before_save(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    for key in data.get("photo_keys") or []:
        _check_public_key(principal, key)
    room_id = data.get("room_id")
    if room_id is not None:
        kind = await session.scalar(
            select(FurnitureNode.kind).where(
                FurnitureNode.tenant_id == principal.tenant_id,
                FurnitureNode.id == room_id,
                FurnitureNode.deleted_at.is_(None),
            )
        )
        if kind != "room":
            raise ValidationFailed("furniture.room_required", details={"field": "room_id"})
    return data


async def _item_before_save(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    """Qisman o'zgartirishda ham chegaralar to'liq tekshiriladi (bazadagi CHECK'dan oldin)."""
    if existing is None:
        return data  # yangi yozuv sxemada to'liq tekshirilgan
    merged: dict[str, int] = {
        key: int(data[key] if data.get(key) is not None else getattr(existing, key))
        for key in ("default_qty", "min_qty", "max_qty")
    }
    if not (merged["min_qty"] <= merged["default_qty"] <= merged["max_qty"]):
        raise ValidationFailed("furniture.qty_bounds")
    return data


async def _product_names(
    session: AsyncSession, principal: Principal, items: list[dict[str, Any]]
) -> None:
    ids = {i["product_id"] for i in items if i.get("product_id")}
    rows = (
        (
            await session.execute(
                select(Product.id, Product.sku, Product.name, Product.photo_keys).where(
                    Product.tenant_id == principal.tenant_id, Product.id.in_(ids)
                )
            )
        ).all()
        if ids
        else []
    )
    by_id = {row[0]: row for row in rows}
    for item in items:
        row = by_id.get(item.get("product_id"))
        item["product_sku"] = row[1] if row else None
        item["product_name"] = row[2] if row else None
        item["product_photo"] = row[3][0] if row and row[3] else None


NODES = resources.register(
    resources.ResourceSpec(
        key="furniture-nodes",
        reference=True,
        object_type="furniture_node",
        model=FurnitureNode,
        fields=FurnitureNodeIn,
        read="furniture.read",
        manage="furniture.manage",
        tag="furniture",
        search=("code",),
        filters=("kind", "active"),
        immutable=("kind",),
        before_save=_node_before_save,
        description="Mebel katalogi: xonalar (room) va modullar (category).",
    )
)

LINKS = resources.register(
    resources.ResourceSpec(
        key="furniture-product-links",
        reference=True,
        object_type="furniture_product_link",
        model=FurnitureProductLink,
        fields=FurnitureProductLinkIn,
        read="furniture.read",
        manage="furniture.manage",
        tag="furniture",
        filters=("node_id", "product_id"),
        immutable=("node_id", "product_id"),
        readonly={"product_sku": str, "product_name": dict[str, Any], "product_photo": str},
        decorate=_product_names,
        description="Katalog mahsulotini xona yoki modulga bog'lash.",
    )
)

COLLECTIONS = resources.register(
    resources.ResourceSpec(
        key="furniture-collections",
        reference=True,
        object_type="furniture_collection",
        model=FurnitureCollection,
        fields=FurnitureCollectionIn,
        read="furniture.read",
        manage="furniture.manage",
        tag="furniture",
        search=("code",),
        filters=("room_id", "is_popular", "is_public", "active"),
        before_save=_collection_before_save,
        description="Mebel to'plamlari: rasmlar, xususiyatlar, ommabop belgisi.",
    )
)

COLLECTION_ITEMS = resources.register(
    resources.ResourceSpec(
        key="furniture-collection-items",
        reference=True,
        object_type="furniture_collection_item",
        model=FurnitureCollectionItem,
        fields=FurnitureCollectionItemIn,
        read="furniture.read",
        manage="furniture.manage",
        tag="furniture",
        filters=("collection_id", "product_id"),
        immutable=("collection_id", "product_id"),
        readonly={"product_sku": str, "product_name": dict[str, Any], "product_photo": str},
        decorate=_product_names,
        before_save=_item_before_save,
        description="To'plam tarkibi: mahsulot va miqdor chegaralari (0 — ixtiyoriy).",
    )
)


# --- Shablondan boshlang'ich ma'lumot (rasmsiz) -------------------------------------------------


@template_data.section("furniture_nodes", FurnitureNodeIn)
async def _seed_nodes(session: AsyncSession, tenant_id: UUID, rows: list[FurnitureNodeIn]) -> int:
    return await template_data.insert_missing(
        session,
        FurnitureNode,
        tenant_id,
        [
            {**r.model_dump(mode="json"), "image_key": None, "position": r.position or i}
            for i, r in enumerate(rows)
        ],
    )


# --- Narx va hisob ------------------------------------------------------------------------------


async def _prices(
    session: AsyncSession,
    tenant_id: UUID,
    product_ids: list[UUID],
    currency: str,
    preferred_list: str | None,
) -> dict[UUID, Decimal]:
    """Ommaviy narx turlaridagi joriy narx (hisob valyutasida). Narx yo'q — kalit ham yo'q."""
    if not product_ids:
        return {}
    rows = (
        await session.execute(
            select(
                Price.product_id,
                Price.amount,
                Price.currency,
                PriceList.code,
                PriceList.is_default,
                PriceList.position,
            )
            .join(PriceList, PriceList.id == Price.price_list_id)
            .where(
                Price.tenant_id == tenant_id,
                Price.product_id.in_(product_ids),
                Price.deleted_at.is_(None),
                PriceList.is_public.is_(True),
                PriceList.active.is_(True),
                PriceList.deleted_at.is_(None),
            )
        )
    ).all()
    best: dict[UUID, Any] = {}
    for row in sorted(
        rows,
        key=lambda r: (r[3] != preferred_list, r[2] != currency, not r[4], r[5], r[3]),
    ):
        best.setdefault(row[0], row)
    result: dict[UUID, Decimal] = {}
    for product_id, row in best.items():
        amount = await furniture.convert_amount(session, tenant_id, row[1], row[2], currency)
        if amount is not None:
            result[product_id] = q2(amount)
    return result


def installment(settings: FurnitureSettingsIn, total: Decimal | None) -> dict[str, str] | None:
    """Ko'rsatish uchun oylik to'lov: (jami + ustama) / oylar, tiyinga YUQORIGA yaxlitlanadi
    (mijozga kam ko'rsatilmaydi). Sof funksiya."""
    plan = settings.installment
    if not plan.enabled or total is None or total <= 0:
        return None
    to_pay = q2(total * (_HUNDRED + plan.markup_percent) / _HUNDRED)
    monthly = (to_pay / plan.months).quantize(CENT, rounding=ROUND_UP)
    return {
        "months": plan.months,  # type: ignore[dict-item]
        "markup_percent": format(plan.markup_percent.normalize(), "f"),
        "total": format(to_pay, "f"),
        "monthly_payment": format(monthly, "f"),
    }


async def _items(
    session: AsyncSession, tenant_id: UUID, collection_id: UUID
) -> list[tuple[FurnitureCollectionItem, Product]]:
    """To'plam tarkibi: faqat faol va ommaviy mahsulotlar (yashirilgani saytga chiqmaydi)."""
    rows = (
        await session.execute(
            select(FurnitureCollectionItem, Product)
            .join(
                Product,
                and_(
                    Product.tenant_id == FurnitureCollectionItem.tenant_id,
                    Product.id == FurnitureCollectionItem.product_id,
                ),
            )
            .where(
                FurnitureCollectionItem.tenant_id == tenant_id,
                FurnitureCollectionItem.collection_id == collection_id,
                FurnitureCollectionItem.deleted_at.is_(None),
                Product.deleted_at.is_(None),
                Product.active.is_(True),
                Product.is_public.is_(True),
            )
            .order_by(FurnitureCollectionItem.position, Product.sku)
        )
    ).all()
    return [(row[0], row[1]) for row in rows]


async def quote(
    session: AsyncSession,
    tenant_id: UUID,
    collection: FurnitureCollection,
    chosen: dict[str, int] | None,
    lang: str,
    *,
    loaded: tuple[FurnitureSettingsIn, str, list[tuple[FurnitureCollectionItem, Product]]]
    | None = None,
) -> dict[str, Any]:
    """To'plam narxi: tanlangan miqdorlar × joriy narx. `chosen=None` — standart tarkib."""
    if loaded is None:
        settings, currency = await furniture.get_settings(session, tenant_id)
        rows = await _items(session, tenant_id, collection.id)
    else:
        settings, currency, rows = loaded
    prices = await _prices(
        session, tenant_id, [p.id for _, p in rows], currency, settings.price_list
    )
    known = {p.sku for _, p in rows}
    unknown = sorted(set(chosen or {}) - known)
    if unknown:
        raise ValidationFailed("furniture.unknown_item", details={"skus": unknown[:10]})
    lines: list[dict[str, Any]] = []
    total = ZERO
    complete = True
    count = 0
    for item, product in rows:
        qty = item.default_qty if chosen is None else chosen.get(product.sku, item.default_qty)
        if not item.min_qty <= qty <= item.max_qty:
            raise ValidationFailed(
                "furniture.qty_range",
                details={"sku": product.sku, "min": item.min_qty, "max": item.max_qty},
            )
        price = prices.get(product.id)
        line_total = None if price is None else q2(price * qty)
        if qty > 0:
            count += qty
            if line_total is None:
                complete = False
            else:
                total += line_total
        lines.append(
            {
                "sku": product.sku,
                "name": localized(product.name, lang) or product.sku,
                "qty": qty,
                "unit_price": None if price is None else format(price, "f"),
                "line_total": None if line_total is None else format(line_total, "f"),
                "product_id": product.id,
            }
        )
    final = q2(total) if complete and count > 0 else None
    return {
        "collection": collection.code,
        "currency": currency,
        "lines": lines,
        "items_count": count,
        "total": None if final is None else format(final, "f"),
        "price_complete": complete and count > 0,
        "installment": installment(settings, final),
    }


def _chosen(body: SetQuoteIn) -> dict[str, int] | None:
    if not body.items:
        return None
    chosen = {line.sku: line.qty for line in body.items}
    if len(chosen) != len(body.items):
        raise ValidationFailed("furniture.duplicate_item")
    return chosen


def _public_quote(data: dict[str, Any]) -> dict[str, Any]:
    return {
        **data,
        "lines": [{k: v for k, v in ln.items() if k != "product_id"} for ln in data["lines"]],
    }


async def staff_quote(
    session: AsyncSession, principal: Principal, collection_id: UUID, body: SetQuoteIn
) -> dict[str, Any]:
    """Menejer/admin uchun hisob (sayt ko'rsatadigan narx bilan bir xil qoida)."""
    collection: FurnitureCollection = await resources.load(
        session, principal, COLLECTIONS, collection_id
    )
    result = await quote(session, principal.tenant_id, collection, _chosen(body), body.lang)
    return _public_quote(result)


# --- Sayt (ommaviy) -----------------------------------------------------------------------------


def _media(key: str | None) -> str | None:
    return public_site.media_url(key) if key else None


def _public_product_filter(tenant_id: UUID) -> list[Any]:
    return [
        Product.tenant_id == tenant_id,
        Product.deleted_at.is_(None),
        Product.active.is_(True),
        Product.is_public.is_(True),
    ]


async def _node_counts(
    session: AsyncSession, tenant_id: UUID, node_ids: list[UUID]
) -> tuple[dict[UUID, int], dict[UUID, int]]:
    if not node_ids:
        return {}, {}
    products = dict(
        (
            await session.execute(
                select(FurnitureProductLink.node_id, func.count(func.distinct(Product.id)))
                .join(
                    Product,
                    and_(
                        Product.tenant_id == FurnitureProductLink.tenant_id,
                        Product.id == FurnitureProductLink.product_id,
                    ),
                )
                .where(
                    FurnitureProductLink.tenant_id == tenant_id,
                    FurnitureProductLink.node_id.in_(node_ids),
                    FurnitureProductLink.deleted_at.is_(None),
                    *_public_product_filter(tenant_id),
                )
                .group_by(FurnitureProductLink.node_id)
            )
        ).all()
    )
    collections = dict(
        (
            await session.execute(
                select(FurnitureCollection.room_id, func.count())
                .where(
                    FurnitureCollection.tenant_id == tenant_id,
                    FurnitureCollection.room_id.in_(node_ids),
                    *_public_collection_filter(),
                )
                .group_by(FurnitureCollection.room_id)
            )
        ).all()
    )
    return products, collections  # type: ignore[return-value]


def _public_collection_filter() -> list[Any]:
    return [
        FurnitureCollection.deleted_at.is_(None),
        FurnitureCollection.active.is_(True),
        FurnitureCollection.is_public.is_(True),
    ]


def _node_out(
    node: FurnitureNode, lang: str, products: dict[UUID, int], collections: dict[UUID, int]
) -> dict[str, Any]:
    return {
        "kind": node.kind,
        "code": node.code,
        "name": localized(node.name, lang) or node.code,
        "description": localized(node.description, lang),
        "image": _media(node.image_key),
        "products_count": int(products.get(node.id, 0)),
        "collections_count": int(collections.get(node.id, 0)),
    }


async def public_nodes(
    session: AsyncSession, tenant_id: UUID, kind: str, lang: str
) -> list[dict[str, Any]]:
    """Xonalar yoki modullar kartalari (bo'sh bo'lsa ham — tenant qaysini ko'rsatishni o'zi
    `active` bilan belgilaydi)."""
    nodes = (
        await session.scalars(
            select(FurnitureNode)
            .where(
                FurnitureNode.tenant_id == tenant_id,
                FurnitureNode.kind == kind,
                FurnitureNode.active.is_(True),
                FurnitureNode.deleted_at.is_(None),
            )
            .order_by(FurnitureNode.position, FurnitureNode.code)
        )
    ).all()
    products, collections = await _node_counts(session, tenant_id, [n.id for n in nodes])
    return [_node_out(n, lang, products, collections) for n in nodes]


async def _rooms_by_id(
    session: AsyncSession, tenant_id: UUID, ids: set[UUID]
) -> dict[UUID, FurnitureNode]:
    if not ids:
        return {}
    rows = (
        await session.scalars(
            select(FurnitureNode).where(
                FurnitureNode.tenant_id == tenant_id,
                FurnitureNode.id.in_(ids),
                FurnitureNode.active.is_(True),
                FurnitureNode.deleted_at.is_(None),
            )
        )
    ).all()
    return {r.id: r for r in rows}


async def _cards(
    session: AsyncSession,
    tenant_id: UUID,
    collections: list[FurnitureCollection],
    lang: str,
) -> list[dict[str, Any]]:
    settings, currency = await furniture.get_settings(session, tenant_id)
    rooms = await _rooms_by_id(
        session, tenant_id, {c.room_id for c in collections if c.room_id is not None}
    )
    cards: list[dict[str, Any]] = []
    for collection in collections:
        rows = await _items(session, tenant_id, collection.id)
        if not rows:
            continue  # tarkibi bo'sh to'plam saytda ko'rinmaydi
        result = await quote(
            session, tenant_id, collection, None, lang, loaded=(settings, currency, rows)
        )
        cards.append(_card(collection, rooms, result, lang, len(rows)))
    return cards


def _card(
    collection: FurnitureCollection,
    rooms: dict[UUID, FurnitureNode],
    result: dict[str, Any],
    lang: str,
    positions: int,
) -> dict[str, Any]:
    room = rooms.get(collection.room_id) if collection.room_id else None
    return {
        "code": collection.code,
        "name": localized(collection.name, lang) or collection.code,
        "room": room.code if room else None,
        "room_name": (localized(room.name, lang) or room.code) if room else None,
        "photo": _media(collection.photo_keys[0]) if collection.photo_keys else None,
        "photos_count": len(collection.photo_keys or []),
        "items_count": positions,
        "is_popular": collection.is_popular,
        "price_from": result["total"],
        "currency": result["currency"],
        "installment": result["installment"],
    }


async def public_collections(
    session: AsyncSession,
    tenant_id: UUID,
    lang: str,
    *,
    room: str | None = None,
    popular: bool | None = None,
) -> list[dict[str, Any]]:
    query = select(FurnitureCollection).where(
        FurnitureCollection.tenant_id == tenant_id, *_public_collection_filter()
    )
    if room is not None:
        node = await _node(session, tenant_id, room)
        query = query.where(FurnitureCollection.room_id == node.id)
    if popular is not None:
        query = query.where(FurnitureCollection.is_popular.is_(popular))
    rows = (
        await session.scalars(
            query.order_by(FurnitureCollection.position, FurnitureCollection.code).limit(60)
        )
    ).all()
    return await _cards(session, tenant_id, list(rows), lang)


async def _node(session: AsyncSession, tenant_id: UUID, code: str) -> FurnitureNode:
    node = await session.scalar(
        select(FurnitureNode).where(
            FurnitureNode.tenant_id == tenant_id,
            FurnitureNode.code == code,
            FurnitureNode.active.is_(True),
            FurnitureNode.deleted_at.is_(None),
        )
    )
    if node is None:
        raise NotFound()
    return node


async def public_node_page(
    session: AsyncSession,
    tenant_id: UUID,
    code: str,
    lang: str,
    *,
    page: int,
    page_size: int,
) -> dict[str, Any]:
    """Xona/modul sahifasi: mahsulotlar (sahifalab) va shu xona/moduldagi to'plamlar.

    Ommaviy katalog sahifalari raqamli (`?page=2`): qidiruv tizimlari har sahifani alohida
    indekslaydi, ro'yxat esa kichik (xona/modul ichida o'nlab mahsulot).
    """
    node = await _node(session, tenant_id, code)
    products_count, collections_count = await _node_counts(session, tenant_id, [node.id])
    page_size = max(1, min(page_size, MAX_PAGE_SIZE))
    base = (
        select(Product)
        .join(
            FurnitureProductLink,
            and_(
                FurnitureProductLink.tenant_id == Product.tenant_id,
                FurnitureProductLink.product_id == Product.id,
            ),
        )
        .where(
            FurnitureProductLink.node_id == node.id,
            FurnitureProductLink.deleted_at.is_(None),
            *_public_product_filter(tenant_id),
        )
    )
    total = int(products_count.get(node.id, 0))
    pages = max(1, ceil(total / page_size))
    page = max(1, min(page, pages))
    products = (
        await session.scalars(
            base.order_by(FurnitureProductLink.position, Product.sku)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()
    settings, currency = await furniture.get_settings(session, tenant_id)
    prices = await _prices(
        session, tenant_id, [p.id for p in products], currency, settings.price_list
    )
    if node.kind == "room":
        collections_query = select(FurnitureCollection).where(
            FurnitureCollection.tenant_id == tenant_id,
            FurnitureCollection.room_id == node.id,
            *_public_collection_filter(),
        )
    else:
        # Modul sahifasida — tarkibida shu moduldagi mahsulot bor to'plamlar.
        collections_query = select(FurnitureCollection).where(
            FurnitureCollection.tenant_id == tenant_id,
            *_public_collection_filter(),
            FurnitureCollection.id.in_(
                select(FurnitureCollectionItem.collection_id)
                .join(
                    FurnitureProductLink,
                    and_(
                        FurnitureProductLink.tenant_id == FurnitureCollectionItem.tenant_id,
                        FurnitureProductLink.product_id == FurnitureCollectionItem.product_id,
                    ),
                )
                .where(
                    FurnitureCollectionItem.tenant_id == tenant_id,
                    FurnitureCollectionItem.deleted_at.is_(None),
                    FurnitureProductLink.node_id == node.id,
                    FurnitureProductLink.deleted_at.is_(None),
                )
            ),
        )
    collections = (
        await session.scalars(
            collections_query.order_by(
                FurnitureCollection.position, FurnitureCollection.code
            ).limit(24)
        )
    ).all()
    return {
        "node": _node_out(node, lang, products_count, collections_count),
        "products": [
            {
                "sku": p.sku,
                "name": localized(p.name, lang) or p.sku,
                "description": localized(p.description, lang),
                "unit": p.unit_code,
                "photos": [public_site.media_url(k) for k in p.photo_keys or []],
                "price": format(prices[p.id], "f") if p.id in prices else None,
                "currency": currency,
            }
            for p in products
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": pages,
        "collections": await _cards(session, tenant_id, list(collections), lang),
    }


async def _public_collection(
    session: AsyncSession, tenant_id: UUID, code: str
) -> FurnitureCollection:
    collection = await session.scalar(
        select(FurnitureCollection).where(
            FurnitureCollection.tenant_id == tenant_id,
            FurnitureCollection.code == code,
            *_public_collection_filter(),
        )
    )
    if collection is None:
        raise NotFound()
    return collection


def _characteristics(groups: list[dict[str, Any]], lang: str) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for group in groups or []:
        items = [
            {"label": localized(i.get("label"), lang), "value": localized(i.get("value"), lang)}
            for i in group.get("items") or []
        ]
        items = [i for i in items if i["label"] and i["value"]]
        if items:
            result.append({"title": localized(group.get("title"), lang), "items": items})
    return result


async def public_collection(
    session: AsyncSession, tenant_id: UUID, code: str, lang: str
) -> dict[str, Any]:
    collection = await _public_collection(session, tenant_id, code)
    settings, currency = await furniture.get_settings(session, tenant_id)
    rows = await _items(session, tenant_id, collection.id)
    if not rows:
        raise NotFound()
    result = await quote(
        session, tenant_id, collection, None, lang, loaded=(settings, currency, rows)
    )
    rooms = await _rooms_by_id(
        session, tenant_id, {collection.room_id} if collection.room_id else set()
    )
    prices = {ln["sku"]: ln["unit_price"] for ln in result["lines"]}
    return {
        **_card(collection, rooms, result, lang, len(rows)),
        "description": localized(collection.description, lang),
        "photos": [public_site.media_url(k) for k in collection.photo_keys or []],
        "characteristics": _characteristics(collection.characteristics, lang),
        "delivery_note": localized(collection.delivery_note, lang),
        "items": [
            {
                "sku": product.sku,
                "name": localized(product.name, lang) or product.sku,
                "unit": product.unit_code,
                "photo": _media(product.photo_keys[0]) if product.photo_keys else None,
                "unit_price": prices.get(product.sku),
                "default_qty": item.default_qty,
                "min_qty": item.min_qty,
                "max_qty": item.max_qty,
                "optional": item.min_qty == 0,
            }
            for item, product in rows
        ],
        "payment_methods": list(dict.fromkeys(settings.payment_methods)),
        "quote": _public_quote(result),
    }


async def public_quote(
    session: AsyncSession, tenant_id: UUID, code: str, body: SetQuoteIn
) -> dict[str, Any]:
    collection = await _public_collection(session, tenant_id, code)
    return _public_quote(await quote(session, tenant_id, collection, _chosen(body), body.lang))


# --- To'plam buyurtmasi -------------------------------------------------------------------------


def _summary(name: str, result: dict[str, Any], payment: str, lang: str) -> str:
    items = ", ".join(f"{ln['name']} × {ln['qty']}" for ln in result["lines"] if ln["qty"] > 0)
    return translate(
        "furniture.set_summary",
        lang,
        {
            "collection": name,
            "items": items,
            "total": result["total"] or "—",
            "currency": result["currency"],
            "payment": translate(f"furniture.payment.{payment}", lang),
        },
    )


async def _add_deal_items(session: AsyncSession, deal: Deal, result: dict[str, Any]) -> None:
    """Bitimga tanlangan mahsulotlar — sayt ko'rsatgan narx bilan (narxi yo'q qator qo'shilmaydi,
    summani o'ylab topmaymiz; menejer keyin to'ldiradi)."""
    added = False
    for line in result["lines"]:
        if line["qty"] <= 0 or line["unit_price"] is None:
            continue
        product = await catalog.get_product(session, deal.tenant_id, line["product_id"])
        price = Decimal(line["unit_price"])
        quantity = Decimal(line["qty"])
        session.add(
            DealItem(
                tenant_id=deal.tenant_id,
                deal_id=deal.id,
                product_id=product.id,
                description=localized(product.name)[:500],
                quantity=quantity,
                unit_code=product.unit_code,
                unit_price=price,
                discount_amount=ZERO,
                cost_price=await catalog.latest_cost(
                    session, deal.tenant_id, product.id, deal.currency
                ),
                total=q2(quantity * price),
            )
        )
        added = True
    if not added:
        return
    await session.flush()
    await deals.recalculate(session, deal)
    await outbox.emit(
        session,
        tenant_id=deal.tenant_id,
        event_type="deal.items_changed",
        payload={"id": str(deal.id)},
    )


async def create_order(
    session: AsyncSession, tenant_id: UUID, code: str, body: SetOrderIn, *, ip: str | None
) -> FurniturePreorderOut:
    """To'plam buyurtmasi → mijoz + bitim (manba, UTM, tanlangan mahsulotlar) + oldindan buyurtma
    (hisob nusxasi, Nasiya tanlovi) + menejerga vazifa. Narx serverda qayta hisoblanadi."""
    settings, currency = await furniture.get_settings(session, tenant_id)
    if body.website:
        return FurniturePreorderOut(
            reference=uuid4().hex,
            total=None,
            currency=currency,
            payment=body.payment,
        )
    if not body.consent.processing:
        raise ValidationFailed("furniture.consent_required")
    if body.payment not in settings.payment_methods:
        raise ValidationFailed("furniture.payment_unavailable")
    collection = await _public_collection(session, tenant_id, code)
    result = await quote(session, tenant_id, collection, _chosen(body), body.lang)
    if result["items_count"] <= 0:
        raise ValidationFailed("furniture.empty_set")
    tenant = await furniture.get_tenant(session, tenant_id)
    staff_lang = tenant.default_language
    name = localized(collection.name, staff_lang) or collection.code
    summary = _summary(name, result, body.payment, staff_lang)
    lead = LeadIn(
        kind="furniture_set",
        name=body.name,
        phone=body.phone,
        city=body.city,
        message="\n\n".join(filter(None, [summary, (body.message or "").strip()]))[:4000],
        lang=body.lang,
        attribution=body.attribution,
        consent=body.consent,
    )
    reference = await public_site.submit_lead(session, tenant_id, lead, ip=ip)
    _, deal = await furniture.lead_deal(session, reference)
    if deal is not None and deal.stage_kind == "open" and deal.currency == result["currency"]:
        await _add_deal_items(session, deal, result)
    total = Decimal(result["total"]) if result["total"] is not None else None
    await furniture.finish_preorder(
        session,
        tenant_id,
        reference,
        settings,
        template_code=collection.code,
        collection_id=collection.id,
        style_code=None,
        params={},
        calc={"mode": "collection", **_public_quote(result)},
        total=total,
        currency=result["currency"],
        payment=body.payment,
        subject=name,
        customer_name=body.name,
        summary=summary,
        staff_lang=staff_lang,
    )
    return FurniturePreorderOut(
        reference=reference,
        total=result["total"],
        currency=result["currency"],
        payment=body.payment,
    )
