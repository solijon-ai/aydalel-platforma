""" "Mening mebelim": list hisobi, shablonlar, sayt orqali oldindan buyurtma, Nasiya, ruxsatlar va
kompaniyalar ajratilishi."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_connectors import nasiya
from platform_core import furniture_calc as fc
from platform_core.db.session import db_context
from platform_core.models import Tenant
from platform_core.models.ads import Touchpoint
from platform_core.models.crm import Deal, Task
from platform_core.models.furniture import FurnitureMaterial, FurniturePreorder
from platform_core.services import outbox
from platform_workers import furniture as furniture_worker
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

LDSP = fc.Material("ldsp", "LDSP", "ldsp", 2750, 1830, Decimal(16), Decimal("10.00"))
PLY = fc.Material("ply", "Fanera", "plywood", 2440, 1220, Decimal(4), Decimal("5.00"))
NO_WASTE = fc.Settings(waste_pct=Decimal(0), kerf_mm=4, trim_mm=10)


def _box(**overrides: Any) -> fc.Template:
    data: dict[str, Any] = {
        "code": "box",
        "main_material": "ldsp",
        "params": {
            "L": {"min": 300, "max": 3000, "default": 1000},
            "H": {"min": 300, "max": 3000, "default": 800},
            "D": {"min": 100, "max": 900, "default": 500},
        },
        "variables": [("n", "2")],
        "parts": [
            fc.Part("a", "A", "side", "ldsp", "L", "H", "n", "w"),
            fc.Part("b", "B", "back", "ply", "L - 4", "D", "1"),
        ],
        "styles": [fc.Style("modern"), fc.Style("premium", Decimal("1.5"))],
    }
    data.update(overrides)
    return fc.Template(**data)


def test_formula_language_is_small_and_safe() -> None:
    names = {"L": Decimal(1200), "T": Decimal(16)}
    assert fc.evaluate("(L - 2*T) / 2", names) == Decimal(584)
    assert fc.evaluate("max(1, floor(L / 500))", names) == 2
    assert fc.evaluate("1 if L <= 500 else 2", names) == 2
    assert fc.evaluate("L // 7 + L % 7", names) == Decimal(171 + 3)
    for bad in (
        "__import__('os')",
        "L.real",
        "[1][0]",
        "open('x')",
        "X + 1",
        "1 / 0",
        "lambda: 1",
        "1" * 400,
        "+".join(["L"] * 60),
    ):
        with pytest.raises(fc.FormulaError):
            fc.evaluate(bad, names)


def test_guillotine_shelf_packing() -> None:
    # Foydali list 2730×1810; detal + arra izi 1004×804 → polkaga 2 ta, listga 2 polka = 4 ta.
    assert fc.pack_sheets([(1000, 800)] * 4, 2750, 1830, kerf_mm=4, trim_mm=10) == (1, [])
    assert fc.pack_sheets([(1000, 800)] * 5, 2750, 1830, kerf_mm=4, trim_mm=10) == (2, [])
    # Kichik detallar katta polkadagi bo'sh joyni to'ldiradi.
    sheets, _ = fc.pack_sheets(
        [(1000, 800)] * 4 + [(300, 200)] * 4, 2750, 1830, kerf_mm=4, trim_mm=10
    )
    assert sheets == 1
    # Listdan katta detal — alohida qaytadi (ogohlantirish bilan maydon bo'yicha hisoblanadi).
    assert fc.pack_sheets([(3000, 500)], 2750, 1830, kerf_mm=4, trim_mm=10) == (0, [(3000, 500)])


def test_calculation_sheets_and_price_are_decimal_and_exact() -> None:
    result = fc.calculate(
        _box(), {"L": 1000, "H": 800, "D": 500}, {"ldsp": LDSP, "ply": PLY}, NO_WASTE
    )
    assert result["parts_count"] == 3
    assert result["sheets_by_kind"] == {"ldsp": 1, "plywood": 1}
    ldsp = next(m for m in result["materials"] if m["code"] == "ldsp")
    assert ldsp["parts_area_m2"] == "1.60" and ldsp["subtotal"] == "10.00"
    assert result["edge_m"] == "2.00"  # 2 ta detal × 1000 mm
    assert result["total"] == "15.00" and result["price_complete"] is True
    # Uslub koeffitsienti, ish haqi va yaxlitlash.
    styled = fc.calculate(
        _box(),
        {"L": 1000, "H": 800, "D": 500},
        {"ldsp": LDSP, "ply": PLY},
        fc.Settings(
            waste_pct=Decimal(0),
            labour_pct=Decimal(10),
            rounding=Decimal(5),
            edge_price_per_m=Decimal("0.50"),
        ),
        style_code="premium",
    )
    # (10 + 5 + 2 m × 0.50) × 1.5 = 24; + 10% = 26.4 → 5 ga yaxlitlash = 25
    assert styled["edge_cost"] == "1.00"
    assert styled["labour_cost"] == "2.40"
    assert styled["total"] == "25.00"


def test_waste_factor_raises_sheet_count_by_area() -> None:
    # 4 ta 1300×1700 detal: maydon 8.84 m², foydali list 4.94 m² → chiqindisiz 2 list (joylash 4).
    template = _box(parts=[fc.Part("a", "A", "side", "ldsp", "1300", "1700", "4")], variables=[])
    base = fc.calculate(template, {}, {"ldsp": LDSP, "ply": PLY}, NO_WASTE)
    assert base["sheets_by_kind"] == {"ldsp": 4}  # bittadan ortiq sig'maydi — joylash hal qiladi
    small = _box(parts=[fc.Part("a", "A", "side", "ldsp", "500", "400", "40")], variables=[])
    plain = fc.calculate(small, {}, {"ldsp": LDSP}, NO_WASTE)["sheets_by_kind"]["ldsp"]
    wasteful = fc.calculate(small, {}, {"ldsp": LDSP}, fc.Settings(waste_pct=Decimal(60)))[
        "sheets_by_kind"
    ]["ldsp"]
    assert wasteful > plain


def test_missing_price_hides_total_but_keeps_sheets() -> None:
    no_price = fc.Material("ply", "Fanera", "plywood", 2440, 1220, Decimal(4), None)
    result = fc.calculate(_box(), {}, {"ldsp": LDSP, "ply": no_price}, NO_WASTE)
    assert result["total"] is None and result["price_complete"] is False
    assert result["sheets_by_kind"] == {"ldsp": 1, "plywood": 1}
    assert {"code": "price_missing", "material": "ply"} in result["warnings"]


def test_invalid_input_is_rejected() -> None:
    with pytest.raises(fc.CalcError) as range_error:
        fc.calculate(_box(), {"L": 5000}, {"ldsp": LDSP, "ply": PLY}, NO_WASTE)
    assert range_error.value.code == "furniture.param_range"
    with pytest.raises(fc.CalcError) as style_error:
        fc.calculate(_box(), {}, {"ldsp": LDSP, "ply": PLY}, NO_WASTE, style_code="x")
    assert style_error.value.code == "furniture.unknown_style"
    negative = _box(parts=[fc.Part("a", "A", "side", "ldsp", "L - 2000", "H")])
    with pytest.raises(fc.CalcError) as size_error:
        fc.calculate(negative, {}, {"ldsp": LDSP}, NO_WASTE)
    assert size_error.value.code == "furniture.part_size"
    oversize = fc.calculate(
        _box(parts=[fc.Part("a", "A", "worktop", "ldsp", "L", "D")], variables=[]),
        {"L": 3000, "D": 600},
        {"ldsp": LDSP},
        NO_WASTE,
    )
    assert oversize["warnings"][0]["code"] == "part_too_large"
    assert oversize["sheets_by_kind"]["ldsp"] >= 1


# --- API --------------------------------------------------------------------------------------


async def _slug(company: Company) -> str:
    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        return tenant.slug


async def _materials(client: httpx.AsyncClient, headers: dict[str, str]) -> dict[str, Any]:
    response = await client.get(f"{API}/furniture-materials", headers=headers)
    assert response.status_code == 200, response.text
    return {m["code"]: m for m in response.json()["items"]}


async def test_template_seed_and_every_demo_template_calculates(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    templates = (await client.get(f"{API}/furniture-templates", headers=owner)).json()["items"]
    codes = {t["code"]: t for t in templates}
    assert {"wardrobe_2door", "kitchen_lower", "kitchen_upper", "table", "sofa"} <= set(codes)
    assert codes["sofa"]["calc_mode"] == "consult"
    for template in templates:
        if template["calc_mode"] != "sheet":
            continue
        for corner in ("min", "default", "max"):
            params = {k: template["params"][k][corner] for k in ("L", "H", "D")}
            for style in template["styles"]:
                response = await client.post(
                    f"{API}/furniture/calculate",
                    headers=owner,
                    json={"template": template["code"], "style": style["code"], **params},
                )
                assert response.status_code == 200, (template["code"], corner, response.text)
                body = response.json()
                assert body["sheets_by_kind"]["ldsp"] >= 1
                assert body["sheets_by_kind"]["plywood" if template["kind"] != "table" else "ldsp"]
                assert not [w for w in body["warnings"] if w["code"] == "part_too_large"]
                # Shablonda narx yo'q — taxminiy narx ham yo'q (o'ylab topilmaydi).
                assert body["total"] is None and body["currency"] == "USD"
    consult = await client.post(
        f"{API}/furniture/calculate",
        headers=owner,
        json={"template": "sofa", "L": 2000, "H": 900, "D": 900},
    )
    assert consult.status_code == 422
    assert consult.json()["error"]["code"] == "furniture.consult_only"


async def test_price_from_material_or_linked_product(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    materials = await _materials(client, owner)
    patch = await client.patch(
        f"{API}/furniture-materials/{materials['fanera4']['id']}",
        headers=owner,
        json={"price": "6.00", "currency": "USD"},
    )
    assert patch.status_code == 200, patch.text
    # LDSP katalogdagi mahsulotga (SKU) ulangan: narx narx turidan olinadi.
    lists = {
        i["code"]: i
        for i in (await client.get(f"{API}/price-lists", headers=owner)).json()["items"]
    }
    product = await client.post(
        f"{API}/products",
        headers=owner,
        json={"sku": "LDSP-16", "name": {"uz": "LDSP 16"}, "unit_code": "pcs", "is_public": False},
    )
    assert product.status_code == 201, product.text
    price = await client.put(
        f"{API}/prices",
        headers=owner,
        json={
            "price_list_id": lists["cash_usd"]["id"],
            "product_id": product.json()["id"],
            "amount": "20.00",
        },
    )
    assert price.status_code in (200, 201), price.text
    result = (
        await client.post(
            f"{API}/furniture/calculate",
            headers=owner,
            json={"template": "kitchen_lower", "L": 600, "H": 820, "D": 560},
        )
    ).json()
    by_code = {m["code"]: m for m in result["materials"]}
    assert by_code["ldsp16"]["unit_price"] == "20.00"
    assert by_code["fanera4"]["unit_price"] == "6.00"
    expected = Decimal(20) * by_code["ldsp16"]["sheets"] + Decimal(6) * by_code["fanera4"]["sheets"]
    assert Decimal(result["total"]) == expected


async def test_bad_template_formula_is_rejected(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    base = {
        "code": "shelf_x",
        "kind": "shelf",
        "name": {"uz": "Tokcha"},
        "main_material": "ldsp16",
        "params": {
            "L": {"min": 300, "max": 900, "default": 600},
            "H": {"min": 300, "max": 900, "default": 600},
            "D": {"min": 200, "max": 400, "default": 300},
        },
    }
    for w in ("__import__('os').system('x')", "L - 2*Z", "L - 900"):
        response = await client.post(
            f"{API}/furniture-templates",
            headers=owner,
            json={
                **base,
                "parts": [
                    {"code": "a", "name": {"uz": "A"}, "material": "ldsp16", "w": w, "h": "H"}
                ],
            },
        )
        assert response.status_code == 422, (w, response.text)
    unknown_material = await client.post(
        f"{API}/furniture-templates",
        headers=owner,
        json={
            **base,
            "parts": [{"code": "a", "name": {"uz": "A"}, "material": "nope", "w": "L", "h": "H"}],
        },
    )
    assert unknown_material.json()["error"]["code"] == "furniture.unknown_material"
    ok = await client.post(
        f"{API}/furniture-templates",
        headers=owner,
        json={
            **base,
            "parts": [{"code": "a", "name": {"uz": "A"}, "material": "ldsp16", "w": "L", "h": "H"}],
        },
    )
    assert ok.status_code == 201, ok.text
    assert await audit_actions(company.tenant_id, "furniture_template.created")


async def test_public_gallery_calculate_and_preorder(
    client: httpx.AsyncClient, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    manager, manager_email = await add_staff(company, ["manager"])
    slug = await _slug(company)

    gallery = await client.get(f"{API}/public/{slug}/furniture", params={"lang": "ru"})
    assert gallery.status_code == 200, gallery.text
    body = gallery.json()
    by_code = {t["code"]: t for t in body["templates"]}
    assert by_code["wardrobe_2door"]["name"] == "Шкаф с двумя дверями"
    assert by_code["sofa"]["params"] is None and by_code["sofa"]["calc_mode"] == "consult"
    assert "parts" not in by_code["wardrobe_2door"]  # formulalar ommaga chiqmaydi
    assert body["payment_methods"] == ["cash", "uzum_nasiya", "alif_nasiya"]
    profile = (await client.get(f"{API}/public/{slug}")).json()
    assert "furniture" in profile["modules"]

    calc = await client.post(
        f"{API}/public/{slug}/furniture/calculate",
        json={"template": "wardrobe_2door", "style": "modern", "L": 1200, "H": 2200, "D": 600},
    )
    assert calc.status_code == 200, calc.text
    assert calc.json()["approximate"] is True
    out_of_range = await client.post(
        f"{API}/public/{slug}/furniture/calculate",
        json={"template": "wardrobe_2door", "L": 9000, "H": 2200, "D": 600},
    )
    assert out_of_range.status_code == 422

    order = await client.post(
        f"{API}/public/{slug}/furniture/preorders",
        json={
            "template": "wardrobe_2door",
            "style": "classic",
            "L": 1600,
            "H": 2400,
            "D": 600,
            "name": "Dilnoza",
            "phone": "+998 90 555 44 33",
            "payment": "uzum_nasiya",
            "lang": "ru",
            "attribution": {"utm_source": "instagram", "utm_campaign": "mebel_test"},
            "consent": {"processing": True, "marketing": False},
        },
    )
    assert order.status_code == 201, order.text
    assert order.json()["payment"] == "uzum_nasiya" and order.json()["currency"] == "USD"

    honeypot = await client.post(
        f"{API}/public/{slug}/furniture/preorders",
        json={
            "template": "table",
            "L": 1200,
            "H": 750,
            "D": 700,
            "name": "Bot",
            "phone": "+998900000001",
            "website": "spam",
        },
    )
    assert honeypot.status_code == 201
    no_consent = await client.post(
        f"{API}/public/{slug}/furniture/preorders",
        json={
            "template": "table",
            "L": 1200,
            "H": 750,
            "D": 700,
            "name": "X",
            "phone": "+998900000002",
            "consent": {"processing": False},
        },
    )
    assert no_consent.status_code == 422
    consult = await client.post(
        f"{API}/public/{slug}/furniture/preorders",
        json={
            "template": "sofa",
            "L": 2000,
            "H": 900,
            "D": 900,
            "name": "Aziz",
            "phone": "+998905551122",
        },
    )
    assert consult.status_code == 201, consult.text
    assert consult.json()["total"] is None

    async with db_context(tenant_id=company.tenant_id) as session:
        preorders = (
            await session.scalars(select(FurniturePreorder).order_by(FurniturePreorder.id))
        ).all()
        deals = (await session.scalars(select(Deal))).all()
        task_rows = (await session.scalars(select(Task).where(Task.source == "auto"))).all()
        touches = (await session.scalars(select(Touchpoint))).all()
    assert len(preorders) == 2 and len(deals) == 2  # bot tuzog'i hech narsa yaratmadi
    first = preorders[0]
    assert first.params == {"L": 1600, "H": 2400, "D": 600} and first.style_code == "classic"
    assert first.nasiya_status == "requested" and first.payment_method == "uzum_nasiya"
    assert first.calc["sheets_by_kind"]["ldsp"] >= 2 and first.owner_id == manager.id
    assert preorders[1].calc == {"mode": "consult"}
    assert preorders[1].nasiya_status == "not_applicable"
    deal = next(d for d in deals if d.id == first.deal_id)
    assert deal.source_id is not None and deal.owner_id == manager.id
    assert any(t.utm_campaign == "mebel_test" for t in touches)
    furniture_tasks = [t for t in task_rows if t.related_type == "furniture_preorder"]
    assert len(furniture_tasks) == 2
    assert all(t.assignee_id == manager.id and t.kind == "call" for t in furniture_tasks)
    assert await audit_actions(company.tenant_id, "furniture_preorder.created")

    # Menejer o'z buyurtmalarini ko'radi va holatini o'zgartiradi, lekin shablonni emas.
    headers = await login_staff(client, manager_email)
    listed = await client.get(f"{API}/furniture-preorders", headers=headers)
    assert listed.status_code == 200 and len(listed.json()["items"]) == 2
    assert (
        await client.post(
            f"{API}/furniture-materials",
            headers=headers,
            json={
                "code": "x",
                "name": {"uz": "X"},
                "kind": "ldsp",
                "length_mm": 2750,
                "width_mm": 1830,
                "thickness_mm": "18",
            },
        )
    ).status_code == 403
    await outbox.relay_all(worker_engine)


async def test_module_disabled_tenant_has_no_public_furniture(client: httpx.AsyncClient) -> None:
    company = await make_company("services")
    slug = await _slug(company)
    assert (await client.get(f"{API}/public/{slug}/furniture")).status_code == 404
    calc = await client.post(
        f"{API}/public/{slug}/furniture/calculate",
        json={"template": "table", "L": 1200, "H": 750, "D": 700},
    )
    assert calc.status_code == 404
    owner, _ = await login_owner(client, company)
    assert (await client.get(f"{API}/furniture-materials", headers=owner)).status_code == 403


async def test_permissions_and_tenant_isolation(client: httpx.AsyncClient) -> None:
    a, b = await make_company(), await make_company()
    _, marketer_email = await add_staff(a, ["marketer"])
    marketer = await login_staff(client, marketer_email)
    for method, path, body in (
        ("GET", "/furniture-materials", None),
        ("POST", "/furniture/calculate", {"template": "table", "L": 1200, "H": 750, "D": 700}),
        ("GET", "/furniture/settings", None),
        ("GET", "/furniture/nasiya", None),
    ):
        response = await client.request(method, f"{API}{path}", headers=marketer, json=body)
        assert response.status_code == 403, (path, response.text)

    owner_a, _ = await login_owner(client, a)
    owner_b, _ = await login_owner(client, b)
    mats_a = await _materials(client, owner_a)
    mats_b = await _materials(client, owner_b)
    assert mats_a["ldsp16"]["id"] != mats_b["ldsp16"]["id"]
    # B kompaniyasi A ning yozuvini o'qiy ham, o'zgartira ham olmaydi.
    foreign = mats_a["ldsp16"]["id"]
    assert (
        await client.get(f"{API}/furniture-materials/{foreign}", headers=owner_b)
    ).status_code == 404
    assert (
        await client.patch(
            f"{API}/furniture-materials/{foreign}", headers=owner_b, json={"price": "1.00"}
        )
    ).status_code == 404
    async with db_context(tenant_id=b.tenant_id) as session:
        rows = (await session.scalars(select(FurnitureMaterial))).all()
        preorders = (await session.scalars(select(FurniturePreorder))).all()
    assert rows and all(r.tenant_id == b.tenant_id for r in rows)
    assert all(p.tenant_id == b.tenant_id for p in preorders)
    # RLS: A konteksida B ga yozib bo'lmaydi.
    with pytest.raises(DBAPIError):  # RLS WITH CHECK
        async with db_context(tenant_id=a.tenant_id) as session:
            session.add(
                FurnitureMaterial(
                    tenant_id=b.tenant_id,
                    code="hack",
                    name={"uz": "x"},
                    kind="ldsp",
                    length_mm=2750,
                    width_mm=1830,
                    thickness_mm=Decimal(16),
                )
            )
            await session.flush()


async def test_settings_and_nasiya_flow(
    client: httpx.AsyncClient, worker_engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    slug = await _slug(company)

    settings = (await client.get(f"{API}/furniture/settings", headers=owner)).json()
    assert settings["waste_pct"] == "10.000" or Decimal(settings["waste_pct"]) == 10
    put = await client.put(
        f"{API}/furniture/settings",
        headers=owner,
        json={**settings, "payment_methods": ["cash", "alif_nasiya"], "labour_pct": "5"},
    )
    assert put.status_code == 200, put.text
    unavailable = await client.post(
        f"{API}/public/{slug}/furniture/preorders",
        json={
            "template": "table",
            "L": 1200,
            "H": 750,
            "D": 700,
            "name": "Olim",
            "phone": "+998901112233",
            "payment": "uzum_nasiya",
        },
    )
    assert unavailable.status_code == 422
    assert unavailable.json()["error"]["code"] == "furniture.payment_unavailable"

    materials = await _materials(client, owner)
    for code in ("ldsp16", "fanera4"):
        await client.patch(
            f"{API}/furniture-materials/{materials[code]['id']}",
            headers=owner,
            json={"price": "10.00", "currency": "USD"},
        )
    order = await client.post(
        f"{API}/public/{slug}/furniture/preorders",
        json={
            "template": "table",
            "L": 1200,
            "H": 750,
            "D": 700,
            "name": "Olim",
            "phone": "+998901112233",
            "payment": "alif_nasiya",
        },
    )
    assert order.status_code == 201, order.text
    assert order.json()["total"] is not None
    preorder_id = (await client.get(f"{API}/furniture-preorders", headers=owner)).json()["items"][
        0
    ]["id"]

    # Kalit yo'q — ariza yuborilmaydi.
    no_keys = await client.post(
        f"{API}/furniture-preorders/{preorder_id}/nasiya-submit", headers=owner
    )
    assert no_keys.status_code == 422
    assert no_keys.json()["error"]["code"] == "furniture.nasiya_not_configured"

    bad = await client.put(
        f"{API}/furniture/nasiya/alif_nasiya", headers=owner, json={"credentials": "not-json"}
    )
    assert bad.status_code == 422
    stored = await client.put(
        f"{API}/furniture/nasiya/alif_nasiya",
        headers=owner,
        json={"credentials": '{"merchant_id": "M-1", "api_key": "SECRET-VALUE-123"}'},
    )
    assert stored.status_code == 204, stored.text
    status = (await client.get(f"{API}/furniture/nasiya", headers=owner)).json()
    assert {"provider": "alif_nasiya", "configured": True} in status
    assert "SECRET-VALUE-123" not in str(status)
    entries = await audit_actions(company.tenant_id, "furniture.nasiya_configured")
    assert entries and "SECRET-VALUE-123" not in str(entries[0].new_values)

    # Ulagich hali to'ldirilmagan (TODO) — buyurtma "manual" holatiga o'tadi, tizim yiqilmaydi.
    submit = await client.post(
        f"{API}/furniture-preorders/{preorder_id}/nasiya-submit", headers=owner
    )
    assert submit.status_code == 200, submit.text
    assert submit.json()["nasiya_status"] == "queued"
    await outbox.relay_all(worker_engine)
    async with db_context(tenant_id=company.tenant_id) as session:
        row = await session.get(FurniturePreorder, preorder_id)
        assert row is not None and row.nasiya_status == "manual"

    # Hujjat kelib ulagich to'ldirilgach — ariza ID va holat saqlanadi.
    seen: list[nasiya.ApplicationRequest] = []

    class FakeClient:
        provider = "alif_nasiya"

        def __init__(self, credentials: nasiya.Credentials) -> None:
            assert credentials.get("merchant_id") == "M-1"

        async def create_application(
            self, request: nasiya.ApplicationRequest
        ) -> nasiya.ApplicationResult:
            seen.append(request)
            return nasiya.ApplicationResult("APP-77", "submitted")

        async def get_status(self, application_id: str) -> nasiya.ApplicationResult:
            return nasiya.ApplicationResult(application_id, "approved")

    monkeypatch.setattr(furniture_worker.nasiya, "client_for", lambda _p, creds: FakeClient(creds))
    again = await client.post(
        f"{API}/furniture-preorders/{preorder_id}/nasiya-submit", headers=owner
    )
    assert again.status_code == 200, again.text
    await outbox.relay_all(worker_engine)
    assert seen and seen[0].phone == "+998901112233"
    assert seen[0].amount == Decimal(order.json()["total"])
    check = await client.post(
        f"{API}/furniture-preorders/{preorder_id}/nasiya-check", headers=owner
    )
    assert check.status_code == 200, check.text
    await outbox.relay_all(worker_engine)
    async with db_context(tenant_id=company.tenant_id) as session:
        row = await session.get(FurniturePreorder, preorder_id)
        assert row is not None
        assert row.nasiya_application_id == "APP-77" and row.nasiya_status == "approved"
    duplicate = await client.post(
        f"{API}/furniture-preorders/{preorder_id}/nasiya-submit", headers=owner
    )
    assert duplicate.status_code == 409
