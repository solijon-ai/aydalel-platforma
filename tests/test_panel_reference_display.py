"""Panel ko'rinishi uchun backend qoidalari: CBU kursi faqat o'qiladi, narx tarixida o'chirilgan
mahsulot nomi, ma'lumotnomalar tartibi (`position`), kalkulyatorda 1 m² narxi, obuna belgisi."""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal
from typing import Any

import httpx

from platform_core.db.session import db_context
from platform_core.models.finance import FxRate
from platform_core.services import billing
from platform_core.services.settings import hidden_sections
from platform_core.timeutil import DEFAULT_TIMEZONE, tenant_today
from tests.helpers import API, login_owner, make_company


async def _items(client: httpx.AsyncClient, path: str, headers: dict[str, str]) -> list[Any]:
    response = await client.get(f"{API}/{path}", headers=headers)
    assert response.status_code == 200, response.text
    return list(response.json()["items"])


async def test_cbu_rate_is_read_only_manual_rate_editable(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    day = tenant_today(DEFAULT_TIMEZONE) - timedelta(days=1)
    async with db_context(tenant_id=company.tenant_id) as session:
        official = FxRate(
            tenant_id=company.tenant_id,
            currency="USD",
            day=day,
            rate=Decimal("12650.55"),
            source="cbu",
        )
        session.add(official)
        await session.flush()
        official_id = str(official.id)

    edit = await client.patch(f"{API}/fx-rates/{official_id}", headers=owner, json={"rate": "1"})
    assert edit.status_code == 409, edit.text
    assert edit.json()["error"]["code"] == "finance.fx_rate_official"
    # Xato matni tarjima qilingan (kalitning o'zi emas)
    assert edit.json()["error"]["message"] != "finance.fx_rate_official"
    delete = await client.delete(f"{API}/fx-rates/{official_id}", headers=owner)
    assert delete.status_code == 409
    assert delete.json()["error"]["code"] == "finance.fx_rate_official"

    # Qo'lda kiritilgan kurs: "cbu" deb yuborilsa ham qo'lda deb saqlanadi va tahrirlanadi.
    manual = await client.post(
        f"{API}/fx-rates",
        headers=owner,
        json={"currency": "EUR", "day": day.isoformat(), "rate": "13900.5", "source": "cbu"},
    )
    assert manual.status_code == 201, manual.text
    assert manual.json()["source"] == "manual"
    manual_id = manual.json()["id"]
    changed = await client.patch(
        f"{API}/fx-rates/{manual_id}", headers=owner, json={"rate": "13950", "source": "cbu"}
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["source"] == "manual"
    assert Decimal(changed.json()["rate"]) == Decimal("13950")
    removed = await client.delete(f"{API}/fx-rates/{manual_id}", headers=owner)
    assert removed.status_code == 204


async def test_price_history_keeps_name_of_deleted_product(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    product = await client.post(
        f"{API}/products",
        headers=owner,
        json={"sku": "ARX-1", "name": {"uz": "Arxiv plita"}, "unit_code": "m2"},
    )
    assert product.status_code == 201, product.text
    product_id = product.json()["id"]
    lists = {i["code"]: i for i in await _items(client, "price-lists", owner)}
    price = await client.put(
        f"{API}/prices",
        headers=owner,
        json={
            "price_list_id": lists["cash_usd"]["id"],
            "product_id": product_id,
            "amount": "20",
        },
    )
    assert price.status_code == 200, price.text
    assert (await client.delete(f"{API}/products/{product_id}", headers=owner)).status_code == 204

    history = await _items(client, f"price-history?product_id={product_id}", owner)
    assert history, "narx tarixi bo'sh"
    row = history[0]
    assert row["product_sku"] == "ARX-1"
    assert row["product_name"] == {"uz": "Arxiv plita"}
    assert row["product_deleted"] is True
    assert row["price_list_name"]["uz"]


async def test_reference_lists_ordered_by_position_across_pages(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    # Shablondan: narx turlari va to'siqlar 1 dan boshlab tartiblangan
    price_lists = await _items(client, "price-lists", owner)
    assert [p["position"] for p in price_lists] == sorted(p["position"] for p in price_lists)
    assert price_lists[0]["position"] == 1
    objections = await _items(client, "objections", owner)
    positions = [o["position"] for o in objections]
    assert positions == list(range(1, len(objections) + 1))

    # Sahifalab o'qilganda ham tartib saqlanadi, takror va tushib qolish yo'q
    seen: list[str] = []
    cursor: str | None = None
    while True:
        params: dict[str, Any] = {"limit": 2}
        if cursor:
            params["cursor"] = cursor
        page = await client.get(f"{API}/objections", headers=owner, params=params)
        assert page.status_code == 200, page.text
        seen.extend(i["code"] for i in page.json()["items"])
        cursor = page.json()["next_cursor"]
        if not cursor:
            break
    assert seen == [o["code"] for o in objections]


async def test_stone_calculator_returns_unit_and_total_price(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    product = await client.post(
        f"{API}/products",
        headers=owner,
        json={"sku": "KAL-3", "name": {"uz": "Plita"}, "unit_code": "m2", "is_public": True},
    )
    assert product.status_code == 201, product.text
    lists = {i["code"]: i for i in await _items(client, "price-lists", owner)}
    await client.put(
        f"{API}/prices",
        headers=owner,
        json={
            "price_list_id": lists["cash_usd"]["id"],
            "product_id": product.json()["id"],
            "amount": "25",
        },
    )
    result = await client.post(
        f"{API}/tools/stone-calculator",
        headers=owner,
        json={"area_m2": "10", "thickness_cm": "3", "sku": "KAL-3"},
    )
    assert result.status_code == 200, result.text
    assert result.json()["unit_price"] == {"USD": "25.00"}
    assert result.json()["price"] == {"USD": "250.00"}


async def test_me_reports_subscription_state(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    # Obunasiz (shartnoma asosida) — "Obuna" bo'limi kerak emas
    me = await client.get(f"{API}/me", headers=owner)
    assert me.status_code == 200 and me.json()["has_subscription"] is False
    async with db_context(tenant_id=company.tenant_id) as session:
        await billing.subscribe(session, company.tenant_id, "start")
    me = await client.get(f"{API}/me", headers=owner)
    assert me.json()["has_subscription"] is True


async def test_role_menu_hides_sections_without_touching_permissions(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    before = (await client.get(f"{API}/me", headers=owner)).json()

    saved = await client.patch(
        f"{API}/tenant/settings",
        headers=owner,
        json={"menu_hidden": {"owner": ["units", "companies"], "manager": ["contacts"]}},
    )
    assert saved.status_code == 200, saved.text
    me = (await client.get(f"{API}/me", headers=owner)).json()
    assert me["hidden_sections"] == ["companies", "units"]
    # Faqat menyu: ruxsat va sahifa ma'lumoti o'zgarmaydi
    assert me["permissions"] == before["permissions"]
    assert (await client.get(f"{API}/units", headers=owner)).status_code == 200

    for bad in ({"owner": "units"}, {"owner": [1]}, {"owner": [""]}, ["units"]):
        response = await client.patch(
            f"{API}/tenant/settings", headers=owner, json={"menu_hidden": bad}
        )
        assert response.status_code == 422, bad


def test_section_is_hidden_only_when_every_role_hides_it() -> None:
    settings = {"menu_hidden": {"owner": ["units", "roles"], "marketer": ["units"]}}
    assert hidden_sections(settings, ["owner"]) == ["roles", "units"]
    assert hidden_sections(settings, ["owner", "marketer"]) == ["units"]
    # Administrator uchun sozlanmagan — hammasi ko'rinadi
    assert hidden_sections(settings, ["owner", "admin"]) == []
    assert hidden_sections(settings, []) == []
    assert hidden_sections(None, ["owner"]) == []
