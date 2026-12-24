"""«Mening hovlim»: zona → o'lcham → mahsulot → smeta → bitim (CLAUDE.md 7.18)."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from urllib.parse import urlencode
from uuid import UUID

import httpx
import pytest
from sqlalchemy import select

from platform_core.config import get_settings
from platform_core.db.session import db_context
from platform_core.models import Tenant
from platform_core.models.ads import Touchpoint
from platform_core.models.crm import Contact, Deal, DealItem, Price, PriceList, Product, Task
from platform_core.schemas.yard import YardZoneIn
from platform_core.security.telegram import sign_init_data
from platform_core.services.yard import measure, quantity_for
from tests.conftest import FakeHttp
from tests.helpers import API, Company, audit_actions, login_owner, make_company, outbox_events

BOT_TOKEN = "555000333:TEST-YARD-BOT-TOKEN"
SITE = "https://sayt.example.uz"
PHONE = "+998 90 765 43 21"


async def _slug(company: Company) -> str:
    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        return tenant.slug


async def _catalog(company: Company) -> None:
    """Granit plitka (m², 3 sm), bruschatka (m², 6 sm), bordyur (metr), zinapoya (metr),
    narxsiz plitka va saytda ko'rinmaydigan mahsulot."""
    async with db_context(tenant_id=company.tenant_id) as session:
        price_list = await session.scalar(
            select(PriceList).where(
                PriceList.tenant_id == company.tenant_id, PriceList.code == "cash_usd"
            )
        )
        assert price_list is not None
        rows: list[tuple[str, str, str, dict[str, Any], str | None, bool]] = [
            ("KS-3", "granite", "m2", {"thickness_cm": 3}, "32.00", True),
            ("BR-6", "paving", "m2", {"thickness_cm": 6}, "25.00", True),
            ("BD-10", "curb", "m", {}, "8.00", True),
            ("ST-3", "steps", "m", {"thickness_cm": 3}, "40.00", True),
            ("NP-2", "granite", "m2", {"thickness_cm": 2}, None, True),
            ("HIDDEN", "granite", "m2", {"thickness_cm": 3}, "1.00", False),
        ]
        for sku, category, unit, attributes, price, public in rows:
            product = Product(
                tenant_id=company.tenant_id,
                sku=sku,
                name={"uz": f"Tosh {sku}", "ru": f"Камень {sku}"},
                category=category,
                unit_code=unit,
                attributes=attributes,
                is_public=public,
            )
            session.add(product)
            await session.flush()
            if price is not None:
                session.add(
                    Price(
                        tenant_id=company.tenant_id,
                        price_list_id=price_list.id,
                        product_id=product.id,
                        amount=Decimal(price),
                        currency="USD",
                    )
                )


async def _ready() -> tuple[Company, str]:
    company = await make_company()
    await _catalog(company)
    return company, await _slug(company)


def _submit_body(**extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "lang": "uz",
        "zones": [
            {"code": "path", "sku": "KS-3", "length_m": "8", "width_m": "6"},
            {"code": "border", "sku": "BD-10", "length_m": "25"},
        ],
        "name": "Jasur",
        "phone": PHONE,
        "city": "Navoiy",
        "attribution": {"utm_source": "telegram", "utm_medium": "client_bot"},
    }
    body.update(extra)
    return body


# --- Sof hisob -------------------------------------------------------------------------------------


def test_measure_and_quantity_rules() -> None:
    zone = YardZoneIn(code="path", length_m=Decimal("8"), width_m=Decimal("6"))
    assert measure("area", zone) == (Decimal("48"), None, None)
    assert measure("area", YardZoneIn(code="path", length_m=Decimal("8"))) == (None, None, None)
    steps = YardZoneIn(code="s", count=10, width_m=Decimal("1.2"), depth_m=Decimal("0.35"))
    area, length, count = measure("steps", steps)
    assert (area, length, count) == (Decimal("4.200"), Decimal("12.0"), 10)
    assert measure("steps", YardZoneIn(code="s", count=10)) == (None, None, 10)
    # Zaxira: m² va metr — 0,01 ga yuqoriga, dona — butun songa yuqoriga.
    assert quantity_for("area", Decimal("48"), None, None, Decimal("5")) == Decimal("50.40")
    assert quantity_for("area", Decimal("10.001"), None, None, Decimal("0")) == Decimal("10.01")
    assert quantity_for("count", None, None, 10, Decimal("5")) == Decimal("11")
    assert quantity_for("length", Decimal("4"), None, None, Decimal("0")) is None


# --- Ochiq API -------------------------------------------------------------------------------------


async def test_config_lists_zones_and_matching_products(client: httpx.AsyncClient) -> None:
    _, slug = await _ready()
    response = await client.get(f"{API}/public/{slug}/yard", params={"lang": "ru"})
    assert response.status_code == 200, response.text
    body = response.json()
    zones = {z["code"]: z for z in body["zones"]}
    assert list(zones) == ["path", "parking", "terrace", "stairs", "facade", "border", "floor"]
    assert zones["path"]["name"] == "Дорожки во дворе" and zones["path"]["kind"] == "area"
    assert [p["sku"] for p in zones["path"]["products"]] == ["KS-3", "BR-6", "NP-2"]
    assert [p["sku"] for p in zones["border"]["products"]] == ["BD-10"]
    # Zinapoya: pog'ona (metr) mahsuloti ham, m² plitka ham mos.
    assert {p["sku"] for p in zones["stairs"]["products"]} == {"KS-3", "ST-3", "NP-2"}
    granite = zones["terrace"]["products"][0]
    assert granite["sku"] == "KS-3" and granite["thickness_cm"] == "3"
    assert granite["price_from"] == {"USD": "32.00"} and granite["name"] == "Камень KS-3"
    assert granite["unit"] == "м²"
    assert all(p["sku"] != "HIDDEN" for z in body["zones"] for p in z["products"])
    assert body["waste_pct"] == "0" and body["measure_visit"] is True


async def test_estimate_quantities_prices_weight_and_truck(client: httpx.AsyncClient) -> None:
    company, slug = await _ready()
    response = await client.post(
        f"{API}/public/{slug}/yard/estimate",
        json={
            "lang": "uz",
            "zones": [
                {"code": "path", "sku": "KS-3", "length_m": "8", "width_m": "6"},
                {"code": "border", "sku": "BD-10", "length_m": "25"},
                {"code": "stairs", "sku": "ST-3", "count": 10, "width_m": "1.2"},
            ],
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    path, border, stairs = body["zones"]
    assert path["area_m2"] == "48.00" and path["quantity"] == "48.00" and path["unit"] == "m²"
    assert path["total"] == {"USD": "1536.00"} and path["weight_kg"] == "3888.00"
    assert border["quantity"] == "25.00" and border["total"] == {"USD": "200.00"}
    assert border["weight_kg"] is None
    assert stairs["length_m"] == "12.00" and stairs["total"] == {"USD": "480.00"}
    assert body["totals"] == {"USD": "2216.00"} and body["price_partial"] is False
    assert body["weight_kg"] == "3888.00" and body["weight_partial"] is True
    assert body["pallets"] == 3 and body["vehicle"] == "isuzu" and body["vehicles_needed"] == 1

    # Texnolog tasdiqlagan zaxira foizi sozlamadan olinadi.
    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        planner = dict(tenant.settings["yard_planner"])
        tenant.settings = {**tenant.settings, "yard_planner": {**planner, "waste_pct": 5}}
    waste = await client.post(
        f"{API}/public/{slug}/yard/estimate",
        json={"zones": [{"code": "path", "sku": "KS-3", "area_m2": "48"}]},
    )
    assert waste.json()["zones"][0]["quantity"] == "50.40"
    assert waste.json()["waste_pct"] == "5"


async def test_estimate_partial_prices_and_validation(client: httpx.AsyncClient) -> None:
    _, slug = await _ready()
    url = f"{API}/public/{slug}/yard/estimate"
    partial = await client.post(
        url,
        json={
            "zones": [
                {"code": "path", "sku": "KS-3", "area_m2": "10"},
                {"code": "terrace", "sku": "NP-2", "area_m2": "5"},
                {"code": "facade", "area_m2": "7"},
            ]
        },
    )
    assert partial.status_code == 200, partial.text
    body = partial.json()
    assert body["totals"] == {"USD": "320.00"} and body["price_partial"] is True
    terrace, facade = body["zones"][1], body["zones"][2]
    assert terrace["quantity"] == "5.00" and terrace["total"] == {}
    assert facade["sku"] is None and facade["quantity"] is None and facade["area_m2"] == "7.00"

    async def code(zones: list[dict[str, Any]]) -> str:
        response = await client.post(url, json={"zones": zones})
        assert response.status_code == 422, response.text
        return str(response.json()["error"]["code"])

    assert await code([{"code": "pool", "area_m2": "3"}]) == "yard.unknown_zone"
    assert await code([{"code": "path", "sku": "BD-10", "area_m2": "3"}]) == "yard.unknown_product"
    assert await code([{"code": "path", "sku": "HIDDEN", "area_m2": "3"}]) == "yard.unknown_product"
    assert (
        await code([{"code": "path", "area_m2": "3"}, {"code": "path", "area_m2": "4"}])
        == "yard.duplicate_zone"
    )
    negative = await client.post(url, json={"zones": [{"code": "path", "area_m2": "-1"}]})
    assert negative.status_code == 422


async def test_submit_creates_deal_items_tasks_and_audit(client: httpx.AsyncClient) -> None:
    company, slug = await _ready()
    response = await client.post(
        f"{API}/public/{slug}/yard/submit", json=_submit_body(measure_visit=True)
    )
    assert response.status_code == 201, response.text
    assert response.json()["pdf_sent"] is False
    async with db_context(tenant_id=company.tenant_id) as session:
        deal = (await session.scalars(select(Deal))).one()
        items = (await session.scalars(select(DealItem).order_by(DealItem.total.desc()))).all()
        contact = (await session.scalars(select(Contact))).one()
        task_rows = (await session.scalars(select(Task).where(Task.deal_id == deal.id))).all()
        touch = (await session.scalars(select(Touchpoint))).one()
    assert [(i.description, i.quantity) for i in items] == [
        ("Tosh KS-3", Decimal("48.00")),
        ("Tosh BD-10", Decimal("25.00")),
    ]
    assert deal.amount == Decimal("1736.00") and deal.source_id is not None
    assert touch.utm_source == "telegram" and touch.deal_id == deal.id
    assert contact.city == "Navoiy"
    notes = contact.notes or ""
    assert "Hovli yo'lagi" in notes and "8 × 6 m = 48 m²" in notes and "BD-10" in notes
    assert "Mijoz bepul o'lchab berishni so'radi" in notes
    # Yangi bitimga qo'ng'iroq vazifasini kompaniya qoidasi beradi (`deal.created`) — takror yo'q.
    kinds = sorted(t.kind for t in task_rows if t.title.startswith(("Hovli", "Bepul")))
    assert kinds == ["visit"]
    visit = next(t for t in task_rows if t.kind == "visit")
    assert visit.priority == "high" and "Tosh KS-3" in (visit.description or "")
    assert await outbox_events(company.tenant_id, "deal.created")
    audit = await audit_actions(company.tenant_id, "yard_project.submitted")
    assert len(audit) == 1
    assert await outbox_events(company.tenant_id, "yard_project.submitted")
    assert await outbox_events(company.tenant_id, "lead.received")


async def test_submit_requires_size_unless_measuring_visit(client: httpx.AsyncClient) -> None:
    company, slug = await _ready()
    url = f"{API}/public/{slug}/yard/submit"
    no_size = _submit_body(zones=[{"code": "terrace", "sku": "KS-3"}])
    response = await client.post(url, json=no_size)
    assert response.status_code == 422 and response.json()["error"]["code"] == "yard.size_required"
    measured = await client.post(url, json={**no_size, "measure_visit": True})
    assert measured.status_code == 201, measured.text
    no_consent = await client.post(
        url, json=_submit_body(consent={"processing": False, "marketing": False})
    )
    assert no_consent.status_code == 422
    assert no_consent.json()["error"]["code"] == "yard.consent_required"
    async with db_context(tenant_id=company.tenant_id) as session:
        assert (await session.scalars(select(DealItem))).all() == []
        assert len((await session.scalars(select(Deal))).all()) == 1


async def test_existing_deal_items_are_not_changed(client: httpx.AsyncClient) -> None:
    company, slug = await _ready()
    url = f"{API}/public/{slug}/yard/submit"
    assert (await client.post(url, json=_submit_body())).status_code == 201
    again = _submit_body(zones=[{"code": "parking", "sku": "BR-6", "area_m2": "30"}])
    assert (await client.post(url, json=again)).status_code == 201
    async with db_context(tenant_id=company.tenant_id) as session:
        deals = (await session.scalars(select(Deal))).all()
        items = (await session.scalars(select(DealItem))).all()
        calls = (
            await session.scalars(
                select(Task).where(Task.kind == "call", Task.title.like("Hovli%"))
            )
        ).all()
    assert len(deals) == 1 and len(items) == 2  # ochiq bitim qatorlariga qo'shilmadi
    # Yangi bitim ochilmadi (qoida ishlamaydi) — menejer yangi loyiha haqida vazifa oldi.
    assert len(calls) == 1 and "BR-6" in (calls[0].description or "")


async def test_honeypot_saves_nothing(client: httpx.AsyncClient) -> None:
    company, slug = await _ready()
    response = await client.post(
        f"{API}/public/{slug}/yard/submit", json=_submit_body(website="http://spam")
    )
    assert response.status_code == 201 and response.json()["reference"]
    async with db_context(tenant_id=company.tenant_id) as session:
        assert (await session.scalars(select(Deal))).all() == []
        assert (await session.scalars(select(Contact))).all() == []


async def _channel(
    client: httpx.AsyncClient, company: Company, owner: dict[str, str] | None = None
) -> str:
    if owner is None:
        owner, _ = await login_owner(client, company)
    integration = await client.post(
        f"{API}/integrations",
        headers=owner,
        json={"kind": "telegram_bot", "name": "Mijozlar boti", "secret": BOT_TOKEN},
    )
    assert integration.status_code == 201, integration.text
    channel = await client.post(
        f"{API}/channels",
        headers=owner,
        json={"kind": "telegram", "name": "Bot", "integration_id": integration.json()["id"]},
    )
    assert channel.status_code == 201, channel.text
    return str(channel.json()["id"])


def _init_data(user_id: int, token: str = BOT_TOKEN) -> str:
    fields = {
        "auth_date": str(int(datetime.now(UTC).timestamp())),
        "query_id": "AAE-yard",
        "user": json.dumps({"id": user_id, "first_name": "Jasur", "username": "jasur_uz"}),
    }
    return urlencode({**fields, "hash": sign_init_data(fields, token)})


async def test_telegram_submit_sends_estimate_pdf_to_chat(
    client: httpx.AsyncClient, fake_http: FakeHttp
) -> None:
    company, slug = await _ready()
    channel_id = await _channel(client, company)
    url = f"{API}/public/{slug}/yard/submit"
    signed = _submit_body(telegram={"init_data": _init_data(777001), "channel_id": channel_id})
    response = await client.post(url, json=signed)
    assert response.status_code == 201, response.text
    assert response.json()["pdf_sent"] is True
    sent = fake_http.sent("sendDocument")
    assert len(sent) == 1
    assert b"%PDF" in sent[0].content and b"777001" in sent[0].content
    assert BOT_TOKEN.encode() not in response.content
    async with db_context(tenant_id=company.tenant_id) as session:
        contact = (await session.scalars(select(Contact))).one()
    assert "Telegram: @jasur_uz (ID 777001)" in (contact.notes or "")

    # Boshqa token bilan imzolangan (soxta) initData: so'rov qabul qilinadi, PDF ketmaydi.
    forged = _submit_body(
        telegram={"init_data": _init_data(777002, "999:OTHER"), "channel_id": channel_id}
    )
    response = await client.post(url, json=forged)
    assert response.status_code == 201 and response.json()["pdf_sent"] is False
    assert len(fake_http.sent("sendDocument")) == 1


async def test_other_templates_have_no_yard(client: httpx.AsyncClient) -> None:
    company = await make_company("services")
    slug = await _slug(company)
    assert (await client.get(f"{API}/public/{slug}/yard")).status_code == 404
    estimate = await client.post(
        f"{API}/public/{slug}/yard/estimate", json={"zones": [{"code": "path", "area_m2": "1"}]}
    )
    assert estimate.status_code == 404
    submit = await client.post(f"{API}/public/{slug}/yard/submit", json=_submit_body())
    assert submit.status_code == 404


async def test_tenant_isolation(client: httpx.AsyncClient) -> None:
    a, slug_a = await _ready()
    b = await make_company()
    async with db_context(tenant_id=b.tenant_id) as session:
        session.add(
            Product(
                tenant_id=b.tenant_id,
                sku="B-ONLY",
                name={"uz": "B tosh"},
                category="granite",
                unit_code="m2",
            )
        )
    config = (await client.get(f"{API}/public/{slug_a}/yard")).json()
    assert all(p["sku"] != "B-ONLY" for z in config["zones"] for p in z["products"])
    foreign = await client.post(
        f"{API}/public/{slug_a}/yard/estimate",
        json={"zones": [{"code": "path", "sku": "B-ONLY", "area_m2": "3"}]},
    )
    assert foreign.status_code == 422
    assert (
        await client.post(f"{API}/public/{slug_a}/yard/submit", json=_submit_body())
    ).status_code == 201
    async with db_context(tenant_id=b.tenant_id) as session:
        assert (await session.scalars(select(Deal))).all() == []
    async with db_context(tenant_id=a.tenant_id) as session:
        assert len((await session.scalars(select(Deal))).all()) == 1


# --- Mijozlar boti ---------------------------------------------------------------------------------


def _buttons(reply: dict[str, Any]) -> list[dict[str, Any]]:
    return [b for row in reply.get("reply_markup", {}).get("inline_keyboard", []) for b in row]


async def _say(
    client: httpx.AsyncClient, company: Company, channel_id: str, fake: FakeHttp, text: str
) -> dict[str, Any]:
    from platform_connectors import telegram

    before = len(fake.sent("sendMessage"))
    update = {
        "update_id": int(datetime.now(UTC).timestamp() * 1000) % 10**9,
        "message": {
            "message_id": 1,
            "date": int(datetime.now(UTC).timestamp()),
            "chat": {"id": 4242, "type": "private"},
            "from": {"id": 4242, "first_name": "Mehmon", "language_code": "ru"},
            "text": text,
        },
    }
    response = await client.post(
        f"{API}/webhooks/telegram/{company.tenant_id}/{channel_id}",
        json=update,
        headers={"X-Telegram-Bot-Api-Secret-Token": telegram.webhook_secret(BOT_TOKEN, channel_id)},
    )
    assert response.status_code == 200, response.text
    sent = fake.sent("sendMessage")[before:]
    assert len(sent) == 1
    return dict(json.loads(sent[0].content))


async def test_client_bot_opens_yard_mini_app(
    client: httpx.AsyncClient, fake_http: FakeHttp, monkeypatch: pytest.MonkeyPatch
) -> None:
    company, _ = await _ready()
    channel_id = await _channel(client, company)
    monkeypatch.setattr(get_settings(), "site_url", SITE + "/")
    reply = await _say(client, company, channel_id, fake_http, "/project")
    (button,) = _buttons(reply)
    assert button["text"] == "🏡 Мой двор"
    assert button["web_app"]["url"].startswith(
        f"{SITE}/ru/hovli?ch={channel_id}&utm_source=telegram"
    )
    # Bazada yo'q odam kabinet buyrug'ini bossa ham — loyiha tugmasi bor (so'rov yo'qolmasin).
    unknown = await _say(client, company, channel_id, fake_http, "/orders")
    assert [b["web_app"]["url"] for b in _buttons(unknown)] == [button["web_app"]["url"]]

    monkeypatch.setattr(get_settings(), "site_url", "http://insecure.example.uz")
    off = await _say(client, company, channel_id, fake_http, "/project")
    assert _buttons(off) == [] and "недоступен" in off["text"]


async def test_connecting_bot_sets_yard_menu_button(
    client: httpx.AsyncClient, fake_http: FakeHttp, monkeypatch: pytest.MonkeyPatch
) -> None:
    company, _ = await _ready()
    owner, _ = await login_owner(client, company)
    channel_id = await _channel(client, company, owner)
    monkeypatch.setattr(get_settings(), "public_api_url", "https://api.example.uz")
    monkeypatch.setattr(get_settings(), "site_url", SITE)
    response = await client.post(f"{API}/channels/{channel_id}/connect", headers=owner)
    assert response.status_code == 200, response.text
    (menu,) = fake_http.sent("setChatMenuButton")
    button = json.loads(menu.content)["menu_button"]
    assert button["text"] == "Mening hovlim"
    assert button["web_app"]["url"].startswith(f"{SITE}/uz/hovli?ch={UUID(channel_id)}")
    # Mijozlar boti profili: kompaniya nomi bilan va "/" buyruqlari (/project bilan)
    commands = [json.loads(r.content) for r in fake_http.sent("setMyCommands")]
    assert [c.get("language_code") for c in commands] == [None, "uz", "ru", "en", "zh"]
    names = [item["command"] for item in commands[0]["commands"]]
    assert names == ["start", "menu", "orders", "docs", "debt", "manager", "project"]
    (description, *_rest) = [json.loads(r.content) for r in fake_http.sent("setMyDescription")]
    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
    assert tenant is not None and tenant.name in description["description"]
    assert "Mening hovlim" in description["description"]
    shorts = [json.loads(r.content) for r in fake_http.sent("setMyShortDescription")]
    assert len(shorts) == 5 and all(len(s["short_description"]) <= 120 for s in shorts)


async def test_client_bot_without_yard_gets_plain_menu(
    client: httpx.AsyncClient, fake_http: FakeHttp, monkeypatch: pytest.MonkeyPatch
) -> None:
    company = await make_company("services")  # «Mening hovlim» yo'q shablon
    owner, _ = await login_owner(client, company)
    channel_id = await _channel(client, company, owner)
    monkeypatch.setattr(get_settings(), "public_api_url", "https://api.example.uz")
    response = await client.post(f"{API}/channels/{channel_id}/connect", headers=owner)
    assert response.status_code == 200, response.text
    (menu,) = fake_http.sent("setChatMenuButton")
    assert json.loads(menu.content)["menu_button"] == {"type": "commands"}
    commands = json.loads(fake_http.sent("setMyCommands")[0].content)["commands"]
    assert "project" not in [item["command"] for item in commands]
    (description, *_rest) = [json.loads(r.content) for r in fake_http.sent("setMyDescription")]
    assert "Mening hovlim" not in description["description"]


# --- Saytdan botga yo'naltirish --------------------------------------------------------------------


async def test_connected_bot_is_offered_on_the_site(
    client: httpx.AsyncClient, fake_http: FakeHttp, monkeypatch: pytest.MonkeyPatch
) -> None:
    company, slug = await _ready()
    before = (await client.get(f"{API}/public/{slug}", params={"lang": "uz"})).json()
    assert before["client_bot"] is None and before["yard"] is True
    owner, _ = await login_owner(client, company)
    channel_id = await _channel(client, company, owner)
    monkeypatch.setattr(get_settings(), "public_api_url", "https://api.example.uz")
    connect = await client.post(f"{API}/channels/{channel_id}/connect", headers=owner)
    assert connect.status_code == 200, connect.text
    after = (await client.get(f"{API}/public/{slug}", params={"lang": "uz"})).json()
    assert after["client_bot"] == "test_bot"  # FakeHttp getMe javobi
    services = await make_company("services")
    other = (await client.get(f"{API}/public/{await _slug(services)}")).json()
    assert other["client_bot"] is None and other["yard"] is False


async def test_start_from_site_welcomes_and_records_site_source(
    client: httpx.AsyncClient, fake_http: FakeHttp, monkeypatch: pytest.MonkeyPatch
) -> None:
    from platform_core.models.crm import LeadSource

    company, _ = await _ready()
    channel_id = await _channel(client, company)
    monkeypatch.setattr(get_settings(), "site_url", SITE)
    visitor = "0193f0a27b1c7d4e9f00123456789abc"
    async with db_context(tenant_id=company.tenant_id) as session:
        # Avvalgi anonim tashrif (Instagram reklamasidan saytga) — bot orqali mijozga bog'lanadi.
        session.add(
            Touchpoint(
                tenant_id=company.tenant_id,
                visitor_id=visitor,
                channel="instagram",
                utm_source="instagram",
                occurred_at=datetime.now(UTC),
            )
        )
    reply = await _say(client, company, channel_id, fake_http, f"/start site-yard-{visitor}")
    assert "Добро пожаловать" in reply["text"]
    (button,) = _buttons(reply)
    assert button["text"] == "🏡 Мой двор"
    url = button["web_app"]["url"]
    assert url.startswith(f"{SITE}/ru/hovli?ch={channel_id}&")
    assert "utm_source=site&utm_medium=telegram_bot&utm_campaign=yard" in url
    async with db_context(tenant_id=company.tenant_id) as session:
        contact = (await session.scalars(select(Contact))).one()
        touches = (await session.scalars(select(Touchpoint))).all()
        site = await session.scalar(select(LeadSource).where(LeadSource.code == "site"))
    assert site is not None and contact.source_id == site.id
    assert {t.contact_id for t in touches} == {contact.id}
    bot_touch = next(t for t in touches if t.utm_medium == "telegram_bot")
    assert (bot_touch.utm_source, bot_touch.utm_campaign) == ("site", "yard")
    assert bot_touch.source_id == site.id and bot_touch.visitor_id == visitor

    # Oddiy /start ham javobsiz qolmaydi; manba — Telegram bot.
    plain = await _say(client, company, channel_id, fake_http, "/start")
    (again,) = _buttons(plain)
    assert "utm_source=telegram&utm_medium=client_bot" in again["web_app"]["url"]
    # Soxta parametr sayt manbasi bo'lib yozilmaydi.
    await _say(client, company, channel_id, fake_http, "/start site-../../x")
    async with db_context(tenant_id=company.tenant_id) as session:
        site_touches = (
            await session.scalars(select(Touchpoint).where(Touchpoint.utm_medium == "telegram_bot"))
        ).all()
    assert len(site_touches) == 1
