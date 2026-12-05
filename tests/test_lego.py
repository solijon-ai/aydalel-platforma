"""Modulli uylar (CLAUDE.md 7.18): kalkulyator, CRUD ruxsatlari, sayt so'rovi → bitim,
modul o'chirilgan kompaniya, tenant izolyatsiyasi (RLS + kompozit tashqi kalit)."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import httpx
import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError, IntegrityError

from platform_core.db.session import db_context
from platform_core.models import Tenant
from platform_core.models.crm import Contact, Deal, DealItem
from platform_core.models.lego import HouseInstallmentPlan, HouseType
from platform_core.services.lego import installment
from tests.helpers import (
    API,
    Company,
    add_staff,
    audit_actions,
    login_owner,
    login_staff,
    make_company,
)

HOUSE: dict[str, Any] = {
    "code": "a-60",
    "name": {"uz": "Uy A", "ru": "Дом A", "en": "House A"},
    "description": {"uz": "Sinov uyi"},
    "area_m2": "60",
    "rooms": 2,
    "base_price": "10000.00",
    "currency": "USD",
    "options": [
        {"code": "terrace", "name": {"uz": "Ayvon", "ru": "Терраса"}, "price": "1000"},
        {"code": "heating", "name": {"uz": "Isitish"}, "price": "500.5"},
    ],
}
PLAN: dict[str, Any] = {
    "code": "m12",
    "name": {"uz": "12 oy", "ru": "12 месяцев"},
    "months": 12,
    "down_payment_pct": "30",
    "markup_pct": "10",
}


async def _slug(company: Company) -> str:
    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        return tenant.slug


async def _setup(client: httpx.AsyncClient, company: Company) -> dict[str, str]:
    owner, _ = await login_owner(client, company)
    house = await client.post(f"{API}/house-types", headers=owner, json=HOUSE)
    assert house.status_code == 201, house.text
    plan = await client.post(f"{API}/house-plans", headers=owner, json=PLAN)
    assert plan.status_code == 201, plan.text
    hidden = await client.post(
        f"{API}/house-types",
        headers=owner,
        json={**HOUSE, "code": "secret", "is_public": False, "options": []},
    )
    assert hidden.status_code == 201, hidden.text
    return owner


def test_installment_math_is_exact_decimal() -> None:
    numbers = installment(
        Decimal("11500.50"), months=12, down_payment_pct=Decimal(30), markup_pct=Decimal(10)
    )
    assert numbers["down_payment"] == Decimal("3450.15")
    assert numbers["financed"] == Decimal("8050.35")
    assert numbers["markup"] == Decimal("805.04")  # 805.035 → 805.04 (oddiy yaxlitlash)
    assert numbers["total"] == Decimal("12305.54")
    monthly, last = numbers["monthly_payment"], numbers["last_payment"]
    assert monthly == Decimal("737.94") and last is not None and monthly is not None
    # Tiyin yo'qolmaydi: boshlang'ich + oyliklar = jami.
    assert numbers["down_payment"] + monthly * 11 + last == numbers["total"]
    assert last >= monthly
    cash = installment(Decimal("100"), months=0, down_payment_pct=Decimal(0), markup_pct=Decimal(0))
    assert cash["total"] == Decimal("100.00") and cash["monthly_payment"] is None


async def test_crud_permissions_and_audit(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner = await _setup(client, company)
    actions = {a.action for a in await audit_actions(company.tenant_id)}
    assert {"house_type.created", "house_plan.created"} <= actions

    # Variant narxi JSON'da matn (Decimal float bo'lib qolmaydi), 2 xonaga keltirilgan.
    listed = await client.get(f"{API}/house-types", headers=owner)
    a60 = next(i for i in listed.json()["items"] if i["code"] == "a-60")
    assert [o["price"] for o in a60["options"]] == ["1000.00", "500.50"]

    # Menejer: ko'radi va hisoblaydi, lekin o'zgartira olmaydi.
    _, email = await add_staff(company, ["manager"])
    manager = await login_staff(client, email)
    assert (await client.get(f"{API}/house-types", headers=manager)).status_code == 200
    denied = await client.post(f"{API}/house-types", headers=manager, json={**HOUSE, "code": "x"})
    assert denied.status_code == 403
    calc = await client.post(
        f"{API}/houses/calculate", headers=manager, json={"house_type": "secret"}
    )
    assert calc.status_code == 200 and calc.json()["total"] == "10000.00"

    # Boshqa kompaniyaning fayli yoki shaxsiy fayl rasm sifatida qo'yilmaydi.
    bad = await client.post(
        f"{API}/house-types",
        headers=owner,
        json={
            **HOUSE,
            "code": "b",
            "photo_keys": ["tenants/00000000-0000-0000-0000-000000000000/public/x.jpg"],
        },
    )
    assert bad.status_code == 422
    own_key = f"tenants/{company.tenant_id}/public/house.jpg"
    good = await client.post(
        f"{API}/house-types", headers=owner, json={**HOUSE, "code": "c", "photo_keys": [own_key]}
    )
    assert good.status_code == 201, good.text


async def test_public_catalog_calculator_and_request_creates_deal(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    await _setup(client, company)
    slug = await _slug(company)

    catalog = await client.get(f"{API}/public/{slug}/houses", params={"lang": "ru"})
    assert catalog.status_code == 200, catalog.text
    body = catalog.json()
    assert [t["code"] for t in body["types"]] == ["a-60"]  # yashirin tur chiqmaydi
    assert body["types"][0]["name"] == "Дом A"
    assert body["plans"][0]["code"] == "m12"

    calc = await client.post(
        f"{API}/public/{slug}/houses/calculate",
        json={"house_type": "a-60", "options": ["terrace", "heating"], "plan": "m12"},
    )
    assert calc.status_code == 200, calc.text
    quote = calc.json()
    assert quote["price"] == "11500.50"
    assert quote["down_payment"] == "3450.15" and quote["total"] == "12305.54"
    assert quote["monthly_payment"] == "737.94"
    assert (
        await client.post(f"{API}/public/{slug}/houses/calculate", json={"house_type": "secret"})
    ).status_code == 404
    unknown = await client.post(
        f"{API}/public/{slug}/houses/calculate",
        json={"house_type": "a-60", "options": ["pool"]},
    )
    assert unknown.status_code == 422

    request = await client.post(
        f"{API}/public/{slug}/houses/request",
        json={
            "house_type": "a-60",
            "options": ["terrace"],
            "plan": "m12",
            "name": "Jasur",
            "phone": "+998 90 123 45 67",
            "attribution": {"utm_source": "instagram", "utm_campaign": "uylar"},
        },
    )
    assert request.status_code == 201, request.text
    async with db_context(tenant_id=company.tenant_id) as session:
        deal = (await session.scalars(select(Deal))).one()
        items = (await session.scalars(select(DealItem))).all()
        contact = (await session.scalars(select(Contact))).one()
    assert deal.source_id is not None
    assert deal.amount == Decimal("11000.00")
    assert [i.unit_code for i in items] == ["house"]
    assert "12" in (contact.notes or "") and "Uy A" in (contact.notes or "")
    assert "house.requested" in {a.action for a in await audit_actions(company.tenant_id)}


async def test_module_disabled_company_has_no_houses(client: httpx.AsyncClient) -> None:
    company = await make_company("services")
    slug = await _slug(company)
    assert (await client.get(f"{API}/public/{slug}/houses")).status_code == 404
    response = await client.post(
        f"{API}/public/{slug}/houses/request",
        json={"house_type": "a-60", "name": "X", "phone": "+998901112233"},
    )
    assert response.status_code == 404
    owner, _ = await login_owner(client, company)
    assert (await client.get(f"{API}/house-types", headers=owner)).status_code == 403


async def test_tenant_isolation() -> None:
    a, b = await make_company(), await make_company()
    async with db_context(tenant_id=a.tenant_id) as session:
        house = HouseType(
            tenant_id=a.tenant_id,
            code="iso",
            name={"uz": "A"},
            area_m2=Decimal(50),
            base_price=Decimal(1),
            currency="USD",
        )
        session.add(house)
        await session.flush()
        session.add(
            HouseInstallmentPlan(
                tenant_id=a.tenant_id, code="p", name={"uz": "p"}, months=6, house_type_id=house.id
            )
        )
        house_id = house.id
    async with db_context(tenant_id=b.tenant_id) as session:
        for table in ("house_types", "house_installment_plans"):
            count = await session.execute(
                text(f"SELECT count(*) FROM {table} WHERE tenant_id = :t"), {"t": a.tenant_id}
            )
            assert count.scalar_one() == 0, table
        updated = await session.execute(
            text("UPDATE house_types SET base_price = 0 WHERE id = :id"), {"id": house_id}
        )
        assert updated.rowcount == 0  # type: ignore[attr-defined]
    # B o'z rejasini A'ning uyiga bog'lay olmaydi (kompozit kalit) va A nomidan yoza olmaydi.
    with pytest.raises(IntegrityError):
        async with db_context(tenant_id=b.tenant_id) as session:
            session.add(
                HouseInstallmentPlan(
                    tenant_id=b.tenant_id,
                    code="x",
                    name={"uz": "x"},
                    months=3,
                    house_type_id=house_id,
                )
            )
            await session.flush()
    with pytest.raises(DBAPIError):
        async with db_context(tenant_id=b.tenant_id) as session:
            session.add(
                HouseType(
                    tenant_id=a.tenant_id,
                    code="evil",
                    name={"uz": "x"},
                    area_m2=Decimal(1),
                    base_price=Decimal(1),
                    currency="USD",
                )
            )
            await session.flush()
