""" "Mening mebelim" katalogi: xonalar/modullar, to'plam narxi (serverda, Decimal), miqdor
chegaralari, to'plam buyurtmasi → bitim, ruxsatlar, kompaniyalar ajratilishi, modul o'chiq."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.exc import DBAPIError

from platform_core.db.session import db_context
from platform_core.models import Tenant
from platform_core.models.crm import Deal, DealItem, Task
from platform_core.models.furniture import FurnitureNode, FurniturePreorder
from platform_core.schemas.furniture import FurnitureInstallmentIn, FurnitureSettingsIn
from platform_core.services import furniture_catalog
from tests.helpers import (
    API,
    Company,
    add_staff,
    audit_actions,
    login_owner,
    login_staff,
    make_company,
)

# --- Sof hisob ------------------------------------------------------------------------------


def test_installment_line_is_decimal_and_rounded_up() -> None:
    plain = FurnitureSettingsIn()
    assert furniture_catalog.installment(plain, Decimal("1000.00")) == {
        "months": 12,
        "markup_percent": "0",
        "total": "1000.00",
        "monthly_payment": "83.34",  # 83.333… → yuqoriga (mijozga kam ko'rsatilmaydi)
    }
    marked = FurnitureSettingsIn(
        installment=FurnitureInstallmentIn(months=6, markup_percent=Decimal("12.5"))
    )
    result = furniture_catalog.installment(marked, Decimal("999.99"))
    assert result is not None
    assert result["total"] == "1124.99" and result["monthly_payment"] == "187.50"
    off = FurnitureSettingsIn(installment=FurnitureInstallmentIn(enabled=False))
    assert furniture_catalog.installment(off, Decimal(100)) is None
    assert furniture_catalog.installment(plain, None) is None


# --- API --------------------------------------------------------------------------------------


async def _slug(company: Company) -> str:
    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        return tenant.slug


async def _nodes(client: httpx.AsyncClient, headers: dict[str, str]) -> dict[str, Any]:
    response = await client.get(f"{API}/furniture-nodes", headers=headers, params={"limit": 100})
    assert response.status_code == 200, response.text
    return {n["code"]: n for n in response.json()["items"]}


async def _product(
    client: httpx.AsyncClient, headers: dict[str, str], sku: str, price: str | None
) -> str:
    created = await client.post(
        f"{API}/products",
        headers=headers,
        json={"sku": sku, "name": {"uz": f"{sku} uz", "ru": f"{sku} ru"}, "unit_code": "pcs"},
    )
    assert created.status_code == 201, created.text
    product_id: str = created.json()["id"]
    if price is not None:
        lists = {
            i["code"]: i
            for i in (await client.get(f"{API}/price-lists", headers=headers)).json()["items"]
        }
        put = await client.put(
            f"{API}/prices",
            headers=headers,
            json={
                "price_list_id": lists["cash_usd"]["id"],
                "product_id": product_id,
                "amount": price,
            },
        )
        assert put.status_code in (200, 201), put.text
    return product_id


async def _bedroom_set(
    client: httpx.AsyncClient, owner: dict[str, str], *, mirror_price: str | None = "45.50"
) -> dict[str, Any]:
    """Karavot (1 ta, majburiy), tumba (0..2, standart 2), ko'zgu (0..1, standart 0)."""
    nodes = await _nodes(client, owner)
    bed = await _product(client, owner, "BED-1", "300.10")
    stand = await _product(client, owner, "STAND-1", "59.95")
    mirror = await _product(client, owner, "MIRROR-1", mirror_price)
    for product_id, node in ((bed, "beds"), (bed, "bedroom"), (stand, "bedroom")):
        link = await client.post(
            f"{API}/furniture-product-links",
            headers=owner,
            json={"node_id": nodes[node]["id"], "product_id": product_id},
        )
        assert link.status_code == 201, link.text
    collection = await client.post(
        f"{API}/furniture-collections",
        headers=owner,
        json={
            "code": "night",
            "name": {"uz": "Tun to'plami", "ru": "Ночь"},
            "room_id": nodes["bedroom"]["id"],
            "is_popular": True,
            "characteristics": [
                {
                    "title": {"uz": "Materiallar", "ru": "Материалы"},
                    "items": [{"label": {"uz": "Korpus"}, "value": {"uz": "LDSP"}}],
                }
            ],
        },
    )
    assert collection.status_code == 201, collection.text
    cid = collection.json()["id"]
    for i, (product_id, default, low, high) in enumerate(
        ((bed, 1, 1, 1), (stand, 2, 0, 2), (mirror, 0, 0, 1))
    ):
        item = await client.post(
            f"{API}/furniture-collection-items",
            headers=owner,
            json={
                "collection_id": cid,
                "product_id": product_id,
                "default_qty": default,
                "min_qty": low,
                "max_qty": high,
                "position": i,
            },
        )
        assert item.status_code == 201, item.text
    return {"id": cid, "nodes": nodes, "bed": bed, "stand": stand, "mirror": mirror}


async def test_template_seeds_rooms_and_categories(client: httpx.AsyncClient) -> None:
    company = await make_company()
    slug = await _slug(company)
    rooms = await client.get(f"{API}/public/{slug}/furniture/rooms", params={"lang": "ru"})
    assert rooms.status_code == 200, rooms.text
    by_code = {r["code"]: r for r in rooms.json()}
    assert {"bedroom", "kids-room", "living-room", "hallway", "kitchen"} == set(by_code)
    assert by_code["bedroom"]["name"] == "Спальня" and by_code["bedroom"]["image"] is None
    categories = (await client.get(f"{API}/public/{slug}/furniture/categories")).json()
    assert [c["code"] for c in categories][:2] == ["beds", "wardrobes-shelving"]
    assert len(categories) == 7 and all(c["kind"] == "category" for c in categories)


async def test_public_catalog_quote_and_order(client: httpx.AsyncClient) -> None:
    company = await make_company()
    manager, _ = await add_staff(company, ["manager"])
    owner, _ = await login_owner(client, company)
    slug = await _slug(company)
    data = await _bedroom_set(client, owner)

    # Xona sahifasi: mahsulotlar (narx bilan), to'plamlar; sahifalash.
    page = await client.get(
        f"{API}/public/{slug}/furniture/nodes/bedroom", params={"page_size": 1, "page": 2}
    )
    assert page.status_code == 200, page.text
    body = page.json()
    assert body["total"] == 2 and body["pages"] == 2 and body["page"] == 2
    assert len(body["products"]) == 1 and body["node"]["collections_count"] == 1
    assert body["collections"][0]["code"] == "night"
    beds = (await client.get(f"{API}/public/{slug}/furniture/nodes/beds")).json()
    assert beds["products"][0]["price"] == "300.10" and beds["products"][0]["currency"] == "USD"
    assert beds["collections"][0]["code"] == "night"  # modulda — tarkibi mos to'plamlar
    assert (await client.get(f"{API}/public/{slug}/furniture/nodes/nope")).status_code == 404

    # To'plam: standart tarkib narxi = 300.10 + 2 × 59.95 = 420.00; 12 oyga 35.00.
    detail = await client.get(f"{API}/public/{slug}/furniture/collections/night")
    assert detail.status_code == 200, detail.text
    set_body = detail.json()
    assert set_body["price_from"] == "420.00" and set_body["room"] == "bedroom"
    assert set_body["installment"] == {
        "months": 12,
        "markup_percent": "0",
        "total": "420.00",
        "monthly_payment": "35.00",
    }
    items = {i["sku"]: i for i in set_body["items"]}
    assert items["MIRROR-1"]["optional"] is True and items["BED-1"]["optional"] is False
    assert items["STAND-1"]["unit_price"] == "59.95"
    assert set_body["characteristics"][0]["items"][0] == {"label": "Korpus", "value": "LDSP"}
    popular = (
        await client.get(f"{API}/public/{slug}/furniture/collections", params={"popular": True})
    ).json()
    assert [c["code"] for c in popular] == ["night"]

    quote = await client.post(
        f"{API}/public/{slug}/furniture/collections/night/quote",
        json={"items": [{"sku": "STAND-1", "qty": 1}, {"sku": "MIRROR-1", "qty": 1}]},
    )
    assert quote.status_code == 200, quote.text
    assert quote.json()["total"] == "405.55" and quote.json()["items_count"] == 3
    for bad, code in (
        ([{"sku": "BED-1", "qty": 0}], "furniture.qty_range"),
        ([{"sku": "STAND-1", "qty": 3}], "furniture.qty_range"),
        ([{"sku": "OTHER", "qty": 1}], "furniture.unknown_item"),
        ([{"sku": "STAND-1", "qty": 1}, {"sku": "STAND-1", "qty": 2}], "furniture.duplicate_item"),
    ):
        response = await client.post(
            f"{API}/public/{slug}/furniture/collections/night/quote", json={"items": bad}
        )
        assert response.status_code == 422, response.text
        assert response.json()["error"]["code"] == code
    # Mijoz narx yubora olmaydi (noma'lum maydon — rad etiladi).
    forged = await client.post(
        f"{API}/public/{slug}/furniture/collections/night/quote",
        json={"items": [], "total": "1.00"},
    )
    assert forged.status_code == 422

    order = await client.post(
        f"{API}/public/{slug}/furniture/collections/night/order",
        json={
            "items": [{"sku": "STAND-1", "qty": 1}, {"sku": "MIRROR-1", "qty": 1}],
            "name": "Laylo",
            "phone": "+998 90 777 66 55",
            "payment": "alif_nasiya",
            "lang": "ru",
            "attribution": {"utm_source": "instagram", "utm_campaign": "mebel_set"},
        },
    )
    assert order.status_code == 201, order.text
    assert order.json()["total"] == "405.55" and order.json()["payment"] == "alif_nasiya"
    honeypot = await client.post(
        f"{API}/public/{slug}/furniture/collections/night/order",
        json={"name": "Bot", "phone": "+998900000009", "website": "x"},
    )
    assert honeypot.status_code == 201

    async with db_context(tenant_id=company.tenant_id) as session:
        preorders = (await session.scalars(select(FurniturePreorder))).all()
        deal_rows = (await session.scalars(select(Deal))).all()
        lines = (await session.scalars(select(DealItem).order_by(DealItem.unit_price))).all()
        task_rows = (
            await session.scalars(select(Task).where(Task.related_type == "furniture_preorder"))
        ).all()
    assert len(preorders) == 1 and len(deal_rows) == 1
    preorder = preorders[0]
    assert str(preorder.collection_id) == data["id"] and preorder.template_code == "night"
    assert preorder.total == Decimal("405.55") and preorder.nasiya_status == "requested"
    assert preorder.calc["mode"] == "collection" and preorder.owner_id == manager.id
    deal = deal_rows[0]
    assert deal.source_id is not None and deal.amount == Decimal("405.55")
    assert [(str(i.product_id), i.quantity, i.unit_price) for i in lines] == [
        (data["mirror"], Decimal(1), Decimal("45.50")),
        (data["stand"], Decimal(1), Decimal("59.95")),
        (data["bed"], Decimal(1), Decimal("300.10")),
    ]
    assert len(task_rows) == 1 and task_rows[0].assignee_id == manager.id
    assert await audit_actions(company.tenant_id, "furniture_preorder.created")
    assert await audit_actions(company.tenant_id, "furniture_collection.created")

    empty = await client.post(
        f"{API}/public/{slug}/furniture/collections/night/order",
        json={
            "items": [{"sku": "STAND-1", "qty": 0}],
            "name": "X",
            "phone": "+998900000010",
        },
    )
    assert empty.status_code == 201  # karavot majburiy (min 1) — to'plam bo'sh emas


async def test_missing_price_hides_total_but_order_still_works(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    slug = await _slug(company)
    await _bedroom_set(client, owner, mirror_price=None)
    base = (await client.get(f"{API}/public/{slug}/furniture/collections/night")).json()
    assert base["price_from"] == "420.00"  # ko'zgu standart tarkibda yo'q (0 ta)
    quote = (
        await client.post(
            f"{API}/public/{slug}/furniture/collections/night/quote",
            json={"items": [{"sku": "MIRROR-1", "qty": 1}]},
        )
    ).json()
    assert quote["total"] is None and quote["price_complete"] is False
    assert quote["installment"] is None
    order = await client.post(
        f"{API}/public/{slug}/furniture/collections/night/order",
        json={"items": [{"sku": "MIRROR-1", "qty": 1}], "name": "Ali", "phone": "+998901234567"},
    )
    assert order.status_code == 201 and order.json()["total"] is None
    async with db_context(tenant_id=company.tenant_id) as session:
        lines = (await session.scalars(select(DealItem))).all()
    assert len(lines) == 3 - 1  # narxsiz ko'zgu bitimga o'ylab topilgan narx bilan qo'shilmaydi


async def test_furniture_products_stay_out_of_main_catalog(client: httpx.AsyncClient) -> None:
    """Mebel mahsulotlari faqat "Mening mebelim"da; asosiy katalog va mahsulot sahifasida yo'q."""
    company = await make_company()
    owner, _ = await login_owner(client, company)
    slug = await _slug(company)
    await _bedroom_set(client, owner)
    await _product(client, owner, "STONE-1", "25.00")
    catalog = await client.get(f"{API}/public/{slug}/catalog")
    assert catalog.status_code == 200, catalog.text
    skus = {item["sku"] for item in catalog.json()}
    assert "STONE-1" in skus
    assert not skus & {"BED-1", "STAND-1", "MIRROR-1"}  # xonaga bog'langan va to'plamdagi
    assert (await client.get(f"{API}/public/{slug}/catalog/BED-1")).status_code == 404
    room = (await client.get(f"{API}/public/{slug}/furniture/nodes/bedroom")).json()
    assert {p["sku"] for p in room["products"]} == {"BED-1", "STAND-1"}


async def test_installment_setting_and_staff_quote(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    slug = await _slug(company)
    data = await _bedroom_set(client, owner)
    settings = (await client.get(f"{API}/furniture/settings", headers=owner)).json()
    assert settings["installment"]["months"] == 12
    put = await client.put(
        f"{API}/furniture/settings",
        headers=owner,
        json={**settings, "installment": {"enabled": True, "months": 6, "markup_percent": "10"}},
    )
    assert put.status_code == 200, put.text
    card = (await client.get(f"{API}/public/{slug}/furniture/collections")).json()[0]
    assert card["installment"]["total"] == "462.00"
    assert card["installment"]["monthly_payment"] == "77.00"
    staff = await client.post(
        f"{API}/furniture/collections/{data['id']}/quote", headers=owner, json={"items": []}
    )
    assert staff.status_code == 200 and staff.json()["total"] == "420.00"


async def test_bounds_photos_and_room_validation(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    data = await _bedroom_set(client, owner)
    items = (
        await client.get(
            f"{API}/furniture-collection-items",
            headers=owner,
            params={"collection_id": data["id"]},
        )
    ).json()["items"]
    assert {i["product_sku"] for i in items} == {"BED-1", "STAND-1", "MIRROR-1"}
    other = await _product(client, owner, "X-1", "1.00")
    bad = await client.post(
        f"{API}/furniture-collection-items",
        headers=owner,
        json={
            "collection_id": data["id"],
            "product_id": other,
            "default_qty": 3,
            "min_qty": 0,
            "max_qty": 2,
        },
    )
    assert bad.status_code == 422
    stand = next(i for i in items if i["product_sku"] == "STAND-1")
    patch = await client.patch(
        f"{API}/furniture-collection-items/{stand['id']}", headers=owner, json={"max_qty": 1}
    )
    assert patch.status_code == 422 and patch.json()["error"]["code"] == "furniture.qty_bounds"
    duplicate = await client.post(
        f"{API}/furniture-collection-items",
        headers=owner,
        json={"collection_id": data["id"], "product_id": data["bed"]},
    )
    assert duplicate.status_code == 409
    foreign_key = await client.post(
        f"{API}/furniture-collections",
        headers=owner,
        json={"code": "x", "name": {"uz": "X"}, "photo_keys": ["tenants/other/public/a.jpg"]},
    )
    assert foreign_key.status_code == 422
    assert foreign_key.json()["error"]["code"] == "furniture.bad_photo_key"
    not_room = await client.post(
        f"{API}/furniture-collections",
        headers=owner,
        json={"code": "y", "name": {"uz": "Y"}, "room_id": data["nodes"]["beds"]["id"]},
    )
    assert not_room.status_code == 422
    good_image = await client.patch(
        f"{API}/furniture-nodes/{data['nodes']['bedroom']['id']}",
        headers=owner,
        json={"image_key": f"tenants/{company.tenant_id}/public/rooms/bedroom.jpg"},
    )
    assert good_image.status_code == 200, good_image.text


async def test_module_disabled_has_no_public_catalog(client: httpx.AsyncClient) -> None:
    company = await make_company("services")
    slug = await _slug(company)
    for path in (
        "furniture/rooms",
        "furniture/categories",
        "furniture/collections",
        "furniture/nodes/bedroom",
        "furniture/collections/night",
    ):
        assert (await client.get(f"{API}/public/{slug}/{path}")).status_code == 404, path
    quote = await client.post(
        f"{API}/public/{slug}/furniture/collections/night/quote", json={"items": []}
    )
    assert quote.status_code == 404
    owner, _ = await login_owner(client, company)
    assert (await client.get(f"{API}/furniture-nodes", headers=owner)).status_code == 403


async def test_permissions_and_tenant_isolation(client: httpx.AsyncClient) -> None:
    a, b = await make_company(), await make_company()
    owner_a, _ = await login_owner(client, a)
    owner_b, _ = await login_owner(client, b)
    data = await _bedroom_set(client, owner_a)

    _, marketer_email = await add_staff(a, ["marketer"])
    marketer = await login_staff(client, marketer_email)
    for path in ("/furniture-nodes", "/furniture-collections", "/furniture-collection-items"):
        assert (await client.get(f"{API}{path}", headers=marketer)).status_code == 403, path
    _, manager_email = await add_staff(a, ["manager"])
    manager = await login_staff(client, manager_email)
    listed = await client.get(f"{API}/furniture-collections", headers=manager)
    assert listed.status_code == 200 and len(listed.json()["items"]) == 1  # ma'lumotnoma
    create = await client.post(
        f"{API}/furniture-collections", headers=manager, json={"code": "m", "name": {"uz": "M"}}
    )
    assert create.status_code == 403
    quote = await client.post(
        f"{API}/furniture/collections/{data['id']}/quote", headers=marketer, json={"items": []}
    )
    assert quote.status_code == 403

    # B kompaniyasi A ning to'plamini ko'rmaydi (panelda ham, saytida ham).
    assert (
        await client.get(f"{API}/furniture-collections/{data['id']}", headers=owner_b)
    ).status_code == 404
    assert (
        await client.patch(
            f"{API}/furniture-collections/{data['id']}", headers=owner_b, json={"is_popular": False}
        )
    ).status_code == 404
    assert (
        await client.post(
            f"{API}/furniture/collections/{data['id']}/quote", headers=owner_b, json={"items": []}
        )
    ).status_code == 404
    slug_b = await _slug(b)
    assert (
        await client.get(f"{API}/public/{slug_b}/furniture/collections/night")
    ).status_code == 404
    # B o'z to'plamiga A ning mahsulotini qo'sha olmaydi (kompozit kalit).
    nodes_b = await _nodes(client, owner_b)
    own = await client.post(
        f"{API}/furniture-collections",
        headers=owner_b,
        json={"code": "b", "name": {"uz": "B"}, "room_id": nodes_b["bedroom"]["id"]},
    )
    assert own.status_code == 201, own.text
    foreign_item = await client.post(
        f"{API}/furniture-collection-items",
        headers=owner_b,
        json={"collection_id": own.json()["id"], "product_id": data["bed"]},
    )
    assert foreign_item.status_code == 422
    foreign_room = await client.post(
        f"{API}/furniture-collections",
        headers=owner_b,
        json={"code": "c", "name": {"uz": "C"}, "room_id": data["nodes"]["bedroom"]["id"]},
    )
    assert foreign_room.status_code == 422
    async with db_context(tenant_id=b.tenant_id) as session:
        rows = (await session.scalars(select(FurnitureNode))).all()
    assert rows and all(r.tenant_id == b.tenant_id for r in rows)
    with pytest.raises(DBAPIError):  # RLS WITH CHECK
        async with db_context(tenant_id=a.tenant_id) as session:
            session.add(
                FurnitureNode(tenant_id=b.tenant_id, kind="room", code="hack", name={"uz": "x"})
            )
            await session.flush()
