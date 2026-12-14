"""4-qadam: reklama kuzatuvi, sayt API, atributsiya, Ads xarajati, Conversions API."""

from __future__ import annotations

import json
from datetime import timedelta
from decimal import Decimal
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_core.db.session import db_context
from platform_core.models.ads import AdSpendDaily, Consent, ConversionEvent, Touchpoint
from platform_core.models.crm import Contact, Deal, LeadSource
from platform_core.services import outbox
from platform_core.timeutil import DEFAULT_TIMEZONE, tenant_today
from platform_workers import handlers
from tests.conftest import FakeHttp
from tests.helpers import API, Company, add_staff, login_owner, make_company


async def _slug(company: Company) -> str:
    async with db_context(tenant_id=company.tenant_id) as session:
        from platform_core.models import Tenant

        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        return tenant.slug


async def _seed_catalog(client: httpx.AsyncClient, owner: dict[str, str]) -> None:
    lists = {
        i["code"]: i
        for i in (await client.get(f"{API}/price-lists", headers=owner)).json()["items"]
    }
    for sku, price, public in (("KS-3", "30", True), ("SECRET-1", "5", False)):
        product = await client.post(
            f"{API}/products",
            headers=owner,
            json={
                "sku": sku,
                "name": {"uz": f"{sku} uz", "ru": f"{sku} ru"},
                "category": "granite",
                "unit_code": "m2",
                "is_public": public,
                "attributes": {"stone_type": "kok_saroy", "thickness_cm": 3},
            },
        )
        pid = product.json()["id"]
        await client.put(
            f"{API}/prices",
            headers=owner,
            json={
                "price_list_id": lists["cash_usd"]["id"],
                "product_id": pid,
                "amount": price,
                "min_price": "1",
            },
        )
        await client.put(
            f"{API}/prices",
            headers=owner,
            json={"price_list_id": lists["wholesale"]["id"], "product_id": pid, "amount": "20"},
        )


async def test_public_catalog_shows_only_public_data(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    await _seed_catalog(client, owner)
    slug = await _slug(company)
    catalog = await client.get(f"{API}/public/{slug}/catalog", params={"lang": "ru"})
    assert catalog.status_code == 200
    items = catalog.json()
    assert [i["sku"] for i in items] == ["KS-3"]
    item = items[0]
    assert item["name"] == "KS-3 ru"
    # Faqat ommaviy narx turi (naqd USD); ulgurji narx va minimal narx chiqmaydi.
    assert item["price_from"] == {"USD": "30.00"}
    assert "min_price" not in catalog.text and "20.00" not in catalog.text
    stone = next(a for a in item["attributes"] if a["key"] == "stone_type")
    assert stone["value"] == "Кук сарой"
    # Kategoriya nomi shablon sozlamasidan (kod emas).
    assert item["category"] == "granite" and item["category_name"] == "Гранитная плитка"
    assert (await client.get(f"{API}/public/{slug}/catalog/SECRET-1")).status_code == 404
    assert (await client.get(f"{API}/public/no-such-company/catalog")).status_code == 404
    profile = await client.get(f"{API}/public/{slug}")
    assert profile.json()["currency"] == "USD"
    assert "stone_tools" in profile.json()["modules"]


async def test_site_lead_creates_deal_with_utm_source_and_consent(
    client: httpx.AsyncClient, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    manager, _ = await add_staff(company, ["manager"], name="Menejer")
    owner, _ = await login_owner(client, company)
    account = await client.post(
        f"{API}/ad-accounts",
        headers=owner,
        json={"platform": "meta", "external_id": "act_1", "name": "Meta", "currency": "USD"},
    )
    campaign = await client.post(
        f"{API}/ad-campaigns",
        headers=owner,
        json={
            "ad_account_id": account.json()["id"],
            "external_id": "c-777",
            "name": "Bahor granit",
            "utm_campaign": "bahor_granit",
        },
    )
    assert campaign.status_code == 201, campaign.text
    assert campaign.json()["platform"] == "meta" and campaign.json()["source_id"]
    slug = await _slug(company)

    # Avval anonim tashrif (reklamadan), keyin to'g'ridan-to'g'ri qaytib forma to'ldiradi.
    visit = await client.post(
        f"{API}/public/{slug}/visits",
        json={
            "attribution": {
                "visitor_id": "v-abc",
                "utm_source": "instagram",
                "utm_campaign": "bahor_granit",
                "fbclid": "FB.CLICK.1",
            }
        },
    )
    assert visit.status_code == 202
    lead = await client.post(
        f"{API}/public/{slug}/leads",
        json={
            "kind": "price_request",
            "name": "Sardor",
            "phone": "+998 93 111 22 33",
            "message": "300 m² Ko'k saroy kerak",
            "attribution": {"visitor_id": "v-abc"},
            "consent": {"marketing": True},
        },
    )
    assert lead.status_code == 201, lead.text
    honeypot = await client.post(
        f"{API}/public/{slug}/leads",
        json={"kind": "callback", "name": "Bot", "phone": "+998900000001", "website": "spam"},
    )
    assert honeypot.status_code == 201
    no_contact = await client.post(
        f"{API}/public/{slug}/leads", json={"kind": "callback", "name": "X"}
    )
    assert no_contact.status_code == 422

    async with db_context(tenant_id=company.tenant_id) as session:
        deals = (await session.scalars(select(Deal))).all()
        contact = (await session.scalars(select(Contact))).one()
        touches = (await session.scalars(select(Touchpoint).order_by(Touchpoint.id))).all()
        consents = (await session.scalars(select(Consent))).all()
    assert len(deals) == 1  # bot tuzog'i hech narsa yaratmadi
    deal = deals[0]
    # Oxirgi to'g'ridan-to'g'ri bo'lmagan tegish — reklama kampaniyasi.
    assert str(deal.source_id) == campaign.json()["source_id"]
    assert deal.owner_id == manager.id
    assert contact.phone == "+998931112233" and contact.consent_marketing is True
    assert "300 m²" in (contact.notes or "")
    assert [t.is_direct for t in touches] == [False, True]
    assert all(t.contact_id == contact.id for t in touches)
    assert {c.purpose for c in consents} == {"processing", "marketing"}

    # Takroriy forma — yangi bitim ochilmaydi.
    await client.post(
        f"{API}/public/{slug}/leads",
        json={"kind": "sample_request", "name": "Sardor", "phone": "931112233"},
    )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert len((await session.scalars(select(Deal))).all()) == 1

    await outbox.relay_all(worker_engine)
    events = {e.event_type for e in (await _events(company))}
    assert {"lead.received", "deal.created"} <= events


async def _events(company: Company) -> list[Any]:
    from tests.helpers import outbox_events

    return await outbox_events(company.tenant_id)


async def test_qr_code_and_export_inquiry_route_to_export_pipeline(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    qr = await client.post(
        f"{API}/lead-sources",
        headers=owner,
        json={"code": "qr-stand-1", "name": "Stend QR", "kind": "qr", "channel": "exhibition"},
    )
    assert qr.status_code == 201
    slug = await _slug(company)
    await client.post(
        f"{API}/public/{slug}/leads",
        json={
            "kind": "export_inquiry",
            "name": "Mehmet",
            "email": "mehmet@example.test",
            "country": "TR",
            "lang": "tr",
            "attribution": {"source_code": "qr-stand-1"},
        },
    )
    deals = (await client.get(f"{API}/deals", headers=owner)).json()["items"]
    assert deals[0]["source_id"] == qr.json()["id"]
    assert deals[0]["market"] == "export"
    pipelines = {
        p["id"]: p for p in (await client.get(f"{API}/pipelines", headers=owner)).json()["items"]
    }
    assert pipelines[deals[0]["pipeline_id"]]["kind"] == "export"


async def test_rate_limit_on_public_leads(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from platform_api.main import app
    from platform_core.security import ratelimit

    # Oyna qat'iy (daqiqa bo'yicha): so'rovlar daqiqa chegarasiga tushib qolmasligi uchun vaqt muzlatiladi.
    frozen = 1_800_000_000.0
    monkeypatch.setattr(ratelimit, "time", SimpleNamespace(time=lambda: frozen))
    company = await make_company()
    slug = await _slug(company)
    statuses = []
    for i in range(12):
        response = await client.post(
            f"{API}/public/{slug}/leads",
            json={"kind": "callback", "name": f"N{i}", "phone": f"+9989000000{i:02d}"},
        )
        statuses.append(response.status_code)
    assert 429 in statuses
    app.state.rate_limiter.reset()


async def test_meta_ads_sync_and_conversions_api(
    client: httpx.AsyncClient, fake_http: FakeHttp, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    integration = await client.post(
        f"{API}/integrations",
        headers=owner,
        json={
            "kind": "meta_ads",
            "name": "Meta Ads",
            "settings": {"pixel_id": "PX1"},
            "secret": json.dumps({"access_token": "ads-token"}),
        },
    )
    account = await client.post(
        f"{API}/ad-accounts",
        headers=owner,
        json={
            "platform": "meta",
            "external_id": "act_99",
            "name": "Meta",
            "currency": "USD",
            "integration_id": integration.json()["id"],
        },
    )
    assert account.status_code == 201
    today = tenant_today(DEFAULT_TIMEZONE)  # sync_ads oynasi tenant zonasida
    fake_http.on(
        "/insights",
        {
            "data": [
                {
                    "campaign_id": "555",
                    "campaign_name": "Granit kuz",
                    "date_start": (today - timedelta(days=1)).isoformat(),
                    "impressions": "1000",
                    "clicks": "40",
                    "spend": "12.50",
                    "actions": [{"action_type": "lead", "value": "3"}],
                },
                {
                    "campaign_id": "555",
                    "campaign_name": "Granit kuz",
                    "date_start": today.isoformat(),
                    "impressions": "500",
                    "clicks": "10",
                    "spend": "7.25",
                },
            ]
        },
    )
    fake_http.on("/PX1/events", {"events_received": 1})
    async with db_context(tenant_id=company.tenant_id, engine=worker_engine) as session:
        assert await handlers.sync_ads(session, company.tenant_id) == 2
    async with db_context(tenant_id=company.tenant_id, engine=worker_engine) as session:
        assert await handlers.sync_ads(session, company.tenant_id) == 2  # takror — yangilanadi
    async with db_context(tenant_id=company.tenant_id) as session:
        spend = (await session.scalars(select(AdSpendDaily))).all()
        source = (
            await session.scalars(select(LeadSource).where(LeadSource.code == "ad-meta-555"))
        ).one()
    assert sum((s.spend for s in spend), Decimal(0)) == Decimal("19.75")
    assert len(spend) == 2 and source.name == "Granit kuz"

    deal = await client.post(f"{API}/deals", headers=owner, json={"title": "CAPI"})
    await outbox.relay_all(worker_engine)
    await outbox.relay_all(worker_engine)
    capi = fake_http.sent("/PX1/events")
    assert len(capi) == 1
    sent = json.loads(capi[0].content)["data"][0]
    assert sent["event_name"] == "Lead" and sent["event_id"].startswith(deal.json()["id"])
    assert "ph" not in sent["user_data"]  # shaxsiy ma'lumot ruxsatsiz yuborilmaydi
    async with db_context(tenant_id=company.tenant_id) as session:
        conversions = (await session.scalars(select(ConversionEvent))).all()
    assert [c.status for c in conversions] == ["sent"]


def test_http_client_logs_do_not_leak_tokens() -> None:
    """Telegram bot tokeni URL yo'lida bo'ladi: httpx so'rov loglari o'chirilgan bo'lishi shart."""
    import logging

    from platform_core.logging import configure_logging

    configure_logging()
    for name in ("httpx", "httpcore"):
        assert logging.getLogger(name).getEffectiveLevel() >= logging.WARNING


async def test_site_lead_with_product_and_quantity_gets_deal_item(
    client: httpx.AsyncClient,
) -> None:
    """Kalkulyator: mijoz tanlagan mahsulot va m² — bitimda qator va summa (voronka qiymati)."""
    company = await make_company()
    owner, _ = await login_owner(client, company)
    slug = await _slug(company)
    product = await client.post(
        f"{API}/products",
        headers=owner,
        json={"sku": "KS-3", "name": {"uz": "Ko'k saroy 3 sm"}, "unit_code": "m2"},
    )
    assert product.status_code == 201, product.text
    lists = (await client.get(f"{API}/price-lists", headers=owner)).json()["items"]
    default = next(p for p in lists if p["is_default"])
    price = await client.put(
        f"{API}/prices",
        headers=owner,
        json={"price_list_id": default["id"], "product_id": product.json()["id"], "amount": "28"},
    )
    assert price.status_code == 200, price.text

    lead = await client.post(
        f"{API}/public/{slug}/leads",
        json={
            "kind": "calculator",
            "name": "Kalkulyator Mijoz",
            "phone": "+998901119900",
            "product_skus": ["KS-3"],
            "quantity": "250",
        },
    )
    assert lead.status_code == 201, lead.text
    deals_list = (await client.get(f"{API}/deals", headers=owner)).json()["items"]
    deal = next(d for d in deals_list if d["title"].startswith("Kalkulyator Mijoz"))
    assert deal["title"] == "Kalkulyator Mijoz — Kalkulyator hisobi"
    assert Decimal(deal["amount"]) == Decimal("7000.00")
    items = (await client.get(f"{API}/deals/{deal['id']}/items", headers=owner)).json()
    assert [(i["quantity"], i["unit_price"]) for i in items] == [("250.000", "28.00")]

    # Bir nechta mahsulot yoki noto'g'ri hajm — qator qo'shilmaydi (o'ylab topmaymiz).
    await client.post(
        f"{API}/public/{slug}/leads",
        json={
            "kind": "price_request",
            "name": "Ikki Mahsulot",
            "phone": "+998901119901",
            "product_skus": ["KS-3", "BOSHQA"],
            "quantity": "abc",
        },
    )
    deals_list = (await client.get(f"{API}/deals", headers=owner)).json()["items"]
    other = next(d for d in deals_list if d["title"].startswith("Ikki Mahsulot"))
    assert Decimal(other["amount"]) == 0


async def test_site_leads_are_capped_per_company(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Ko'p IP'dan kelgan spam ham kompaniyaning soatlik chegarasidan oshmaydi."""
    from platform_core.config import get_settings

    monkeypatch.setattr(get_settings(), "public_leads_per_tenant_hour", 2)
    slug = await _slug(await make_company())
    body = {"kind": "callback", "name": "Sinov", "phone": "+998901112233"}
    statuses = [
        (await client.post(f"{API}/public/{slug}/leads", json=body)).status_code for _ in range(3)
    ]
    assert statuses == [201, 201, 429]
