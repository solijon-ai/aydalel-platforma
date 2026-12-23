"""8-qadam: tender radari (filtr, baho, smeta, qaror, natija), g'oliblar, ko'rgazmalar, eksport."""

from __future__ import annotations

import json
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from email.message import EmailMessage
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_connectors import email as email_connector
from platform_connectors import telegram
from platform_core.config import get_settings
from platform_core.db.session import db_context
from platform_core.models.crm import Contact, Notification, Task
from platform_core.models.radar import Event, Opportunity, SequenceEnrollment, Tender
from platform_core.schemas.radar import AwardItem, TenderItem
from platform_core.services import outbox, radar
from platform_core.timeutil import DEFAULT_TIMEZONE, tenant_today
from platform_workers import handlers
from tests.conftest import FakeHttp
from tests.helpers import API, Company, add_staff, login_owner, make_company


def _today() -> date:
    """Server biznes sanasi tenant zonasida (Toshkent) — testlar ham shu sanadan."""
    return tenant_today(DEFAULT_TIMEZONE)


async def _items(client: httpx.AsyncClient, path: str, headers: dict[str, str]) -> list[Any]:
    response = await client.get(f"{API}/{path}", headers=headers)
    assert response.status_code == 200, response.text
    return list(response.json()["items"])


async def _catalog(client: httpx.AsyncClient, owner: dict[str, str]) -> str:
    product = (
        await client.post(
            f"{API}/products",
            headers=owner,
            json={
                "sku": "BR-6",
                "name": {"uz": "Bruschatka granit 6 sm", "ru": "Брусчатка гранит 6 см"},
                "unit_code": "m2",
                "attributes": {"thickness_cm": 6},
            },
        )
    ).json()
    lists = {i["code"]: i for i in await _items(client, "price-lists", owner)}
    await client.put(
        f"{API}/prices",
        headers=owner,
        json={
            "price_list_id": lists["cash_usd"]["id"],
            "product_id": product["id"],
            "amount": "25",
        },
    )
    await client.put(
        f"{API}/prices",
        headers=owner,
        json={"price_list_id": lists["export"]["id"], "product_id": product["id"], "amount": "22"},
    )
    await client.post(
        f"{API}/product-costs",
        headers=owner,
        json={
            "product_id": product["id"],
            "cost_price": "15",
            "currency": "USD",
            "valid_from": "2020-01-01",
        },
    )
    await client.post(
        f"{API}/stock-batches",
        headers=owner,
        json={
            "product_id": product["id"],
            "batch_code": "B1",
            "quantity": "2000",
            "unit_code": "m2",
        },
    )
    return str(product["id"])


def _lot(external_id: str, title: str, **extra: Any) -> TenderItem:
    return TenderItem(
        external_id=external_id,
        title=title,
        customer_name="Navoiy shahar hokimligi",
        customer_inn="200000001",
        region="Navoiy viloyati",
        quantity_text=extra.pop("quantity_text", "1 200 m2"),
        amount=Decimal("450000000"),
        deadline_at=extra.pop("deadline_at", datetime.now(UTC) + timedelta(days=10)),
        **extra,
    )


async def _set_settings(tenant_id: UUID, **values: Any) -> None:
    from platform_core.models import Tenant

    async with db_context(tenant_id=tenant_id) as session:
        tenant = await session.get(Tenant, tenant_id)
        assert tenant is not None
        tenant.settings = {**(tenant.settings or {}), **values}


async def test_tender_filter_score_estimate_and_notification(
    client: httpx.AsyncClient, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    await _catalog(client, owner)
    filters = await _items(client, "tender-filters", owner)
    assert filters and "bruschatka" in filters[0]["keywords"]
    sources = await _items(client, "tender-sources", owner)
    assert {s["code"] for s in sources} >= {"xarid_uzex", "etender_uzex", "xt_xarid", "tender_mc"}
    # Ochiq API'si tekshirilgan manbalar yoqilgan, qolganlari operator ruxsatigacha o'chiq
    assert {s["code"] for s in sources if s["active"]} == {
        "etender_uzex",
        "tender_mc",
        "cooperation",
    }

    async with db_context(tenant_id=company.tenant_id) as session:
        matched = await radar.ingest(
            session,
            company.tenant_id,
            "xarid_uzex",
            [
                _lot("L-1", "Bruschatka yotqizish (granit), park obodonlashtirish"),
                _lot("L-2", "Keramik plitka yetkazib berish"),  # istisno so'z
                _lot("L-3", "Kompyuter xarid qilish"),
            ],
        )
        again = await radar.ingest(
            session, company.tenant_id, "xarid_uzex", [_lot("L-1", "Bruschatka yotqizish")]
        )
    assert matched == 1 and again == 0
    tenders = await _items(client, "tenders", owner)
    tender = tenders[0]
    assert tender["external_id"] == "L-1" and 1 <= tender["score"] <= 10
    assert tender["estimate"]["quantity"] == "1200"
    assert tender["estimate"]["our_total"] == "30000.00"
    assert tender["estimate"]["profit_estimate"] == "12000.00"
    assert tender["estimate"]["stock_enough"] is True
    # Xabar yakuniy baho (AI, bo'lmasa qoida) ma'lum bo'lgach — outbox orqali, bir marta
    assert tender["score"] >= 6
    await outbox.relay_all(worker_engine)
    await outbox.relay_all(worker_engine)
    async with db_context(tenant_id=company.tenant_id) as session:
        notes = (
            await session.scalars(select(Notification).where(Notification.kind == "tender.new"))
        ).all()
    assert [n.membership_id for n in notes] == [company.owner_membership_id]


async def test_low_score_tender_listed_but_not_announced(
    client: httpx.AsyncClient, worker_engine: AsyncEngine
) -> None:
    """Past baholi lot ro'yxatda bor, lekin xabar va "qaror kutayotgan" sonida yo'q."""
    company = await make_company()
    owner, _ = await login_owner(client, company)
    settings = (await client.get(f"{API}/tenant/settings", headers=owner)).json()
    assert settings["tender_min_score"] == 6
    async with db_context(tenant_id=company.tenant_id) as session:
        # Katalog yo'q, bitta kalit so'z: qoida bahosi past
        await radar.ingest(session, company.tenant_id, "etender_uzex", [_lot("W-1", "Bordyur")])
    await outbox.relay_all(worker_engine)
    async with db_context(tenant_id=company.tenant_id) as session:
        tender = (await session.scalars(select(Tender))).one()
        notes = (
            await session.scalars(select(Notification).where(Notification.kind == "tender.new"))
        ).all()
    assert tender.score < 6 and notes == []
    assert tender.summary["announced"] is False
    listed = await client.get(f"{API}/tenders?status=new", headers=owner)
    assert [t["external_id"] for t in listed.json()["items"]] == ["W-1"]
    decision = await client.get(f"{API}/tenders?status=new&score__gte=6", headers=owner)
    assert decision.json()["items"] == []
    # Chegara tenant sozlamasi: pasaytirilsa keyingi lotlar xabar bilan keladi
    changed = await client.patch(
        f"{API}/tenant/settings", headers=owner, json={"tender_min_score": 1}
    )
    assert changed.status_code == 200, changed.text
    async with db_context(tenant_id=company.tenant_id) as session:
        await radar.ingest(session, company.tenant_id, "etender_uzex", [_lot("W-2", "Bordyur")])
    await outbox.relay_all(worker_engine)
    async with db_context(tenant_id=company.tenant_id) as session:
        notes = (
            await session.scalars(select(Notification).where(Notification.kind == "tender.new"))
        ).all()
    assert len(notes) == 1 and "Bordyur" in notes[0].params["title"]


async def test_tender_to_contract_chain(client: httpx.AsyncClient) -> None:
    company = await make_company()
    head, _ = await add_staff(company, ["sales_head"])
    owner, _ = await login_owner(client, company)
    async with db_context(tenant_id=company.tenant_id) as session:
        await radar.ingest(
            session, company.tenant_id, "etender_uzex", [_lot("E-9", "Bordyur o'rnatish")]
        )
    tender = (await _items(client, "tenders", owner))[0]
    decided = await client.post(
        f"{API}/tenders/{tender['id']}/decision",
        headers=owner,
        json={"participate": True, "owner_id": str(head.id)},
    )
    assert decided.status_code == 200, decided.text
    data = decided.json()
    assert data["status"] == "participating" and data["deal_id"] and len(data["checklist"]) == 5
    deal = (await client.get(f"{API}/deals/{data['deal_id']}", headers=owner)).json()
    assert deal["tender_id"] == tender["id"] and deal["owner_id"] == str(head.id)
    pipelines = {p["id"]: p for p in await _items(client, "pipelines", owner)}
    assert pipelines[deal["pipeline_id"]]["kind"] == "tender"
    twice = await client.post(
        f"{API}/tenders/{tender['id']}/decision", headers=owner, json={"participate": False}
    )
    assert twice.status_code == 409

    early = await client.post(
        f"{API}/tenders/{tender['id']}/result", headers=owner, json={"status": "submitted"}
    )
    assert early.status_code == 409  # hujjatlar ro'yxati to'liq emas
    for index in range(5):
        await client.post(
            f"{API}/tenders/{tender['id']}/checklist",
            headers=owner,
            json={"index": index, "done": True},
        )
    submitted = await client.post(
        f"{API}/tenders/{tender['id']}/result",
        headers=owner,
        json={"status": "submitted", "our_price": "30000"},
    )
    assert submitted.json()["status"] == "submitted"
    won = await client.post(
        f"{API}/tenders/{tender['id']}/result",
        headers=owner,
        json={"status": "won", "reason": "Eng past narx"},
    )
    assert won.json()["status"] == "won"
    assert (await client.get(f"{API}/deals/{data['deal_id']}", headers=owner)).json()[
        "stage_kind"
    ] == "won"


async def test_staff_bot_tender_buttons(
    client: httpx.AsyncClient, fake_http: FakeHttp, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    await add_staff(company, ["owner"], telegram_id=810001, name="Direktor")
    await _set_settings(company.tenant_id, tender_min_score=1)
    async with db_context(tenant_id=company.tenant_id) as session:
        await radar.ingest(
            session, company.tenant_id, "xt_xarid", [_lot("X-1", "Granit plitka trotuar uchun")]
        )
    await outbox.relay_all(worker_engine)  # baho → xabar
    await outbox.relay_all(worker_engine)  # xabar → Telegram kartochkasi
    cards = [json.loads(r.content) for r in fake_http.sent("/sendMessage")]
    card = next(c for c in cards if c["chat_id"] == 810001)
    buttons = card["reply_markup"]["inline_keyboard"][0]
    assert buttons[0]["callback_data"].startswith("td:") and buttons[0]["callback_data"].endswith(
        ":y"
    )
    secret = telegram.webhook_secret(get_settings().staff_bot_token.get_secret_value(), "staff")
    pressed = await client.post(
        f"{API}/webhooks/staff-bot",
        json={
            "update_id": 9,
            "callback_query": {
                "id": "cb",
                "from": {"id": 810001},
                "data": buttons[1]["callback_data"],
                "message": {"message_id": 5, "chat": {"id": 810001, "type": "private"}},
            },
        },
        headers={"X-Telegram-Bot-Api-Secret-Token": secret},
    )
    assert pressed.status_code == 200
    async with db_context(tenant_id=company.tenant_id) as session:
        tender = (await session.scalars(select(Tender))).one()
    assert tender.status == "skipped"


async def test_awards_become_opportunities_and_competitor_analysis(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    await client.patch(f"{API}/tenant/settings", headers=owner, json={"own_inn": "300000003"})
    async with db_context(tenant_id=company.tenant_id) as session:
        added = await radar.ingest_awards(
            session,
            company.tenant_id,
            "xarid_uzex",
            [
                AwardItem(
                    tender_external_id="A1",
                    title="Obodonlashtirish 1",
                    winner_name="Tosh Qurilish MChJ",
                    winner_inn="100",
                    amount=Decimal("100"),
                ),
                AwardItem(
                    tender_external_id="A2",
                    title="Obodonlashtirish 2",
                    winner_name="Tosh Qurilish MChJ",
                    winner_inn="100",
                    amount=Decimal("300"),
                ),
                AwardItem(
                    tender_external_id="A3",
                    title="Bordyur",
                    winner_name="Biz",
                    winner_inn="300000003",
                    amount=Decimal("50"),
                ),
                # Filtrlarga aloqasi yo'q lot: arxivda bor, raqobatchi/imkoniyat emas
                AwardItem(
                    tender_external_id="A4",
                    title="Nasos uskunalarini yetkazib berish",
                    lot_number="26120000000004",
                    winner_name="Nasos Servis MChJ",
                    winner_inn="400",
                    amount=Decimal("900"),
                ),
            ],
        )
        again = await radar.ingest_awards(
            session,
            company.tenant_id,
            "xarid_uzex",
            [
                AwardItem(
                    tender_external_id="A1",
                    title="x",
                    winner_name="Tosh Qurilish MChJ",
                    winner_inn="100",
                )
            ],
        )
        opportunities = (await session.scalars(select(Opportunity))).all()
    assert (added, again) == (4, 0)
    assert len(opportunities) == 1 and opportunities[0].inn == "100"
    analysis = (await client.get(f"{API}/analytics/competitors", headers=owner)).json()
    top = analysis["competitors"][0]
    assert top["name"] == "Tosh Qurilish MChJ" and top["wins"] == 2 and top["total"] == "400.00"
    assert "Nasos Servis MChJ" not in {c["name"] for c in analysis["competitors"]}
    assert analysis["our_wins"] == 1 and analysis["own_inn_set"] is True
    archive = await _items(client, "tender-awards?matched=true", owner)
    assert "A4" not in {a["tender_external_id"] for a in archive}
    unrelated = await _items(client, "tender-awards?matched=false", owner)
    assert [(a["title"], a["lot_number"]) for a in unrelated] == [
        ("Nasos uskunalarini yetkazib berish", "26120000000004")
    ]


async def test_filter_change_rematches_awards_and_opportunities(
    client: httpx.AsyncClient, worker_engine: AsyncEngine
) -> None:
    """Filtr o'zgarsa g'oliblar qayta solishtiriladi: imkoniyatlar ham shunga moslashadi."""
    company = await make_company()
    owner, _ = await login_owner(client, company)
    async with db_context(tenant_id=company.tenant_id) as session:
        await radar.ingest_awards(
            session,
            company.tenant_id,
            "etender_uzex",
            [
                AwardItem(tender_external_id="P1", title="Nasos stansiyasi", winner_name="Suv"),
                AwardItem(tender_external_id="P2", title="Granit bordyur", winner_name="Tosh"),
            ],
        )
    names = {o["company_name"] for o in await _items(client, "opportunities", owner)}
    assert names == {"Tosh"}
    filters = await _items(client, "tender-filters", owner)
    # Granit filtri o'chiriladi, nasos filtri qo'shiladi
    off = await client.patch(
        f"{API}/tender-filters/{filters[0]['id']}", headers=owner, json={"active": False}
    )
    assert off.status_code == 200, off.text
    created = await client.post(
        f"{API}/tender-filters", headers=owner, json={"name": "Nasos", "keywords": ["nasos"]}
    )
    assert created.status_code == 201, created.text
    await outbox.relay_all(worker_engine)
    names = {o["company_name"] for o in await _items(client, "opportunities", owner)}
    assert names == {"Suv"}
    matched = await _items(client, "tender-awards?matched=true", owner)
    assert [a["winner_name"] for a in matched] == ["Suv"]


async def test_tender_collector_uses_source_mapping(fake_http: FakeHttp) -> None:
    company = await make_company()
    async with db_context(tenant_id=company.tenant_id) as session:
        from platform_core.models.radar import TenderSource

        source = (
            await session.scalars(select(TenderSource).where(TenderSource.code == "tender_mc"))
        ).one()
        await session.execute(
            update(TenderSource).where(TenderSource.code != "tender_mc").values(active=False)
        )
        source.active = True
        source.settings = {
            "list_url": "/api/lots",
            "items_path": "data.items",
            "delay_seconds": 1,
            "max_pages": 1,
            "fields": {
                "external_id": "id",
                "title": "name",
                "amount": "price",
                "region": "region.name",
                "deadline_at": "deadline",
                "quantity": "volume",
            },
            "url_template": "https://tender.mc.uz/lot/{id}",
        }
    fake_http.on(
        "tender.mc.uz/api/lots",
        {
            "data": {
                "items": [
                    {
                        "id": 77,
                        # Buyurtmachi turk klaviaturasida yozgan: "Yo'l granit bordyuri"
                        "name": "Yöl granit bordyurı",
                        "price": "1000",
                        "region": {"name": "Navoiy"},
                        "deadline": (datetime.now(UTC) + timedelta(days=5)).isoformat(),
                        "volume": "300 m2",
                    }
                ]
            }
        },
    )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.collect_tenders(session, company.tenant_id) == 1
        assert await handlers.collect_tenders(session, company.tenant_id) == 0  # oraliq o'tmagan
    async with db_context(tenant_id=company.tenant_id) as session:
        tender = (await session.scalars(select(Tender))).one()
    assert tender.url == "https://tender.mc.uz/lot/77" and tender.region == "Navoiy"
    assert tender.title == "Yo'l granit bordyuri"


def test_fix_uz_latin() -> None:
    from platform_core.textlang import fix_uz_latin

    assert fix_uz_latin("Yöl bordyurı") == "Yo'l bordyuri"
    assert fix_uz_latin("Ğallaorol Şahar üy") == "G'allaorol Shahar uy"
    assert fix_uz_latin("ŞAHAR ÇIROQLARI") == "SHAHAR CHIROQLARI"
    # O'zbek lotin va kirill matnga tegilmaydi
    assert fix_uz_latin("Yo‘l bordyuri") == "Yo‘l bordyuri"
    assert fix_uz_latin("Тошкент вилояти") == "Тошкент вилояти"
    # Lotin so'z ichidagi kirill "Е": ko'zga bir xil, lekin hudud filtri topmaydi
    assert fix_uz_latin("TOSHK\u0415NT SHAHAR") == "TOSHKENT SHAHAR"
    # Kirill so'zga tushib qolgan lotin "T" — so'z lotinlashtirilmaydi
    assert fix_uz_latin("\u041c\u041e\u0421T") == "\u041c\u041e\u0421T"


async def test_failing_source_alerts_once_per_streak_and_keeps_partial_pages(
    fake_http: FakeHttp,
) -> None:
    """Ishlamay qolgan yig'uvchi: egaga bitta ogohlantirish (har xatoda emas); olingan sahifalar
    saqlanadi; xato matnida tarmoq xatosi turi (tashxis uchun)."""
    from platform_core.models.radar import TenderSource

    company = await make_company()
    async with db_context(tenant_id=company.tenant_id) as session:
        sources = {s.code: s for s in (await session.scalars(select(TenderSource))).all()}
        sources["etender_uzex"].active = False
        sources["cooperation"].active = False
        mc = sources["tender_mc"]
        mc.settings = {**mc.settings, "delay_seconds": 1, "max_pages": 2}

    def lots(request: httpx.Request) -> httpx.Response:
        if request.url.params.get("page") == "2":
            raise httpx.ConnectTimeout("timeout", request=request)
        row = {
            "id": 501,
            "name": "Granit bordyur",
            "unique_name": "26-501",
            "start_price": "1000",
            "placement_term": (datetime.now(UTC) + timedelta(days=9)).strftime("%Y-%m-%d %H:%M:%S"),
        }
        return httpx.Response(200, json={"result": {"data": [row]}})

    fake_http.on("apisitender.mc.uz/api/tenders", lots)
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.collect_tenders(session, company.tenant_id) == 1
        source = (
            await session.scalars(select(TenderSource).where(TenderSource.code == "tender_mc"))
        ).one()
        assert source.error_count == 1 and "[ConnectTimeout]" in (source.last_error or "")
        assert source.last_success_at is None
        for _ in range(6):
            await radar.source_failed(session, source, "tenders: unavailable")
        alerts = (
            await session.scalars(
                select(Notification).where(Notification.kind == "radar.source_failed")
            )
        ).all()
        assert len(alerts) == 1  # 7 ta xato — bitta ogohlantirish
        await radar.source_succeeded(session, source)
        for _ in range(3):
            await radar.source_failed(session, source, "tenders: unavailable")
        alerts = (
            await session.scalars(
                select(Notification).where(Notification.kind == "radar.source_failed")
            )
        ).all()
    assert len(alerts) == 2  # yangi xatolar seriyasi — yana bir marta


async def test_tender_collector_post_from_to_and_tashkent_time(fake_http: FakeHttp) -> None:
    """etender.uzex.uz: shablondagi tayyor sozlama — POST, From/To sahifalash, Toshkent vaqti."""
    from platform_core.models.radar import TenderAward, TenderSource

    company = await make_company()
    async with db_context(tenant_id=company.tenant_id) as session:
        sources = {s.code: s for s in (await session.scalars(select(TenderSource))).all()}
        etender = sources["etender_uzex"]
        assert etender.active and etender.base_url == "https://apietender.uzex.uz"
        assert not sources["xarid_uzex"].active and not sources["xt_xarid"].active
        etender.settings = {**etender.settings, "delay_seconds": 1}
        sources["tender_mc"].active = False
        sources["cooperation"].active = False

    deadline_day = _today() + timedelta(days=10)
    bodies: list[dict[str, Any]] = []

    def trade_list(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        bodies.append(body)
        rows = [
            {
                "id": 9001,
                "display_no": "26-111",
                "name": "Granit plitka yetkazib berish",
                "seller_name": "Navoiy shahar hokimligi",
                "seller_tin": "200000001",
                "region_name": "Navoiy viloyati",
                "cost": 150000000.5,
                "currency_codeabc": "UZS",
                "start_date": "2026-11-24T10:00:00",
                "end_date": f"{deadline_day}T18:00:00",
            }
        ]
        return httpx.Response(200, json=rows if body["From"] == 1 else [])

    fake_http.on("apietender.uzex.uz/api/common/TradeList", trade_list)
    fake_http.on(
        "apietender.uzex.uz/api/common/DealsList",
        [
            {
                "trade_id": 8001,
                "display_no": "26-099",
                "category_name": "Granit bordyur yetkazib berish",
                "provider_name": "Tosh Qurilish MChJ",
                "provider_inn": "300000002",
                "deal_cost": 90000000,
                "deal_date": "2026-11-20T12:00:00",
                "participants_count": 3,
            }
        ],
    )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.collect_tenders(session, company.tenant_id) == 1

    sent = fake_http.sent("api/common/TradeList")
    assert all(r.method == "POST" for r in sent)
    assert bodies[0] == {"System_Id": 0, "From": 1, "To": 50}
    assert bodies[1] == {"System_Id": 0, "From": 51, "To": 100}
    deals = fake_http.sent("api/common/DealsList")
    assert deals[0].method == "POST" and json.loads(deals[0].content)["To"] == 100

    async with db_context(tenant_id=company.tenant_id) as session:
        tender = (await session.scalars(select(Tender))).one()
        award = (await session.scalars(select(TenderAward))).one()
    assert tender.url == "https://etender.uzex.uz/lot/9001" and tender.lot_number == "26-111"
    # 18:00 Toshkent = 13:00 UTC
    assert tender.deadline_at == datetime.combine(deadline_day, time(13), tzinfo=UTC)
    assert award.winner_name == "Tosh Qurilish MChJ"
    # Nomi — lot nomi, raqami alohida
    assert (award.title, award.lot_number, award.matched) == (
        "Granit bordyur yetkazib berish",
        "26-099",
        True,
    )


COOPERATION = "cabinet.cooperation.uz/api"


async def _only_cooperation(company: Company, **changes: Any) -> None:
    """Faqat cooperation.uz manbasi yoqilgan (shablondagi tayyor sozlama bilan)."""
    from platform_core.models.radar import TenderSource

    async with db_context(tenant_id=company.tenant_id) as session:
        for source in (await session.scalars(select(TenderSource))).all():
            source.active = source.code == "cooperation"
            if source.active:
                source.settings = {**source.settings, **changes}


def _name(text: str) -> dict[str, str]:
    return {"uz": text, "ru": text, "en": "", "cyrl": ""}


def _plan(guid: str, title: str, day: date, **product: Any) -> dict[str, Any]:
    """Portal javobidagi xarid rejasi (haqiqiy tuzilish, tashkilot nomi o'ylab topilgan)."""
    return {
        "guid": guid,
        "companyName": _name("Navoiy yo'l xizmati DM"),
        "name": _name(title),
        "tin": "200000001",
        "year": day.year,
        "month": day.month,
        # Portal: uzilmas bo'shliq va lotin so'z ichida kirill "Е"
        "supplyRegion": _name("TOSHK\u0415NT\u00a0VILOYATI"),
        "products": [
            {
                "productName": {"uz": "Granit bordyur", "ru": "Бордюр гранитный"},
                "quantity": 7160.0,
                "price": 132000.0,
                "enktCode": "23.99.19.190-00020",
                "properties": [
                    {"propertyName": {"ru": "Форма"}, "valueName": {"uz": "To'g'ri"}},
                    {"propertyName": {"ru": "Единица измерения"}, "valueName": {"uz": "M^2"}},
                ],
                **product,
            }
        ],
    }


@pytest.fixture
def no_delay(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    """Portalga so'rovlar orasidagi kutish testda kutilmaydi, lekin yozib boriladi."""
    from platform_connectors import tenders as tender_connector

    waits: list[float] = []

    async def sleep(seconds: float) -> None:
        waits.append(seconds)

    monkeypatch.setattr(tender_connector.asyncio, "sleep", sleep)
    return waits


async def test_cooperation_lists_and_purchase_plans(
    fake_http: FakeHttp, no_delay: list[float]
) -> None:
    """cooperation.uz: bir manbada bir nechta ro'yxat; xarid rejalari filtr so'zlari bilan
    portal qidiruvi orqali; summa = miqdor × narx, muddat = reja oyining oxiri."""
    company = await make_company()
    await _only_cooperation(company)
    today = _today()
    past = today.replace(day=1) - timedelta(days=1)
    lot = {
        "id": 243,
        "lotNumber": "AL1",
        "name": _name("Granit plitka"),
        "companyName": _name("Maktab"),
        "region": _name("NAVOIY VILOYATI"),
        "startPrice": 1100000,
        "beginDate": f"{today}T10:00:00.1",
        "endDate": f"{today + timedelta(days=5)}T10:53:05.895",
    }
    tender = {
        "id": 7,
        "number": "T-7",
        "name": _name("Granit bruschatka"),
        "companyName": "Hokimlik",
        "companyTin": 200000002,
        "regionName": _name("Navoiy viloyati"),
        "startPrice": 5000000,
        "endDate": f"{today + timedelta(days=9)}T18:00:00",
    }

    def plans(request: httpx.Request) -> httpx.Response:
        rows = {
            "гранит": [
                _plan("a", "Гранит бордюр", today),
                _plan("old", "Гранит", past),
                _plan("typo", "Гранит", today, quantity=1_000_000, price=1_471_350),
                _plan("open", "Гранит", today, quantity=0),
            ],
            "бордюр": [_plan("a", "Гранит бордюр", today)],
        }.get(request.url.params["productName"], [])
        return httpx.Response(200, json={"data": rows})

    fake_http.on(f"{COOPERATION}/", {"data": []})
    fake_http.on(f"{COOPERATION}/tender/public", {"data": [tender]})
    fake_http.on(f"{COOPERATION}/auction/public/lots", {"data": [lot]})
    fake_http.on(f"{COOPERATION}/local-auction/public/lots", {"data": [lot]})
    fake_http.on(f"{COOPERATION}/schedule-plan/", plans)
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.collect_tenders(session, company.tenant_id) == 6

    searches = fake_http.sent("/schedule-plan/")
    words = [r.url.params["productName"] for r in searches]
    assert "granit" in words and "гранит" in words and len(words) == len(set(words)) <= 20
    assert searches[0].url.params["pageIndex"] == "1"
    assert searches[0].url.params["pageSize"] == "50"
    # Yumshoq tezlik: har so'rovdan keyin kutiladi
    assert len(no_delay) == len(fake_http.sent(COOPERATION)) and min(no_delay) >= 3

    async with db_context(tenant_id=company.tenant_id) as session:
        lots = {t.external_id: t for t in (await session.scalars(select(Tender))).all()}
    # Turli ro'yxatlardagi bir xil ID (243) aralashmaydi; o'tgan oy rejasi olinmaydi
    assert set(lots) == {
        "tender:7",
        "auction:243",
        "local-auction:243",
        "plan:a",
        "plan:typo",
        "plan:open",
    }
    assert lots["auction:243"].url == "https://new.cooperation.uz/auction/243"
    assert lots["tender:7"].customer_name == "Hokimlik"
    assert lots["tender:7"].customer_inn == "200000002" and lots["tender:7"].lot_number == "T-7"
    plan = lots["plan:a"]
    assert plan.title == "Xarid rejasi: Гранит бордюр"
    assert plan.amount == Decimal("945120000") and plan.quantity_text == "7 160 M²"
    assert plan.description == "Granit bordyur — 7 160 M² × 132 000 UZS"
    assert plan.region == "TOSHKENT VILOYATI" and plan.ikpu_codes == ["23.99.19.190-00020"]
    assert plan.score >= 6  # tovar kodi mos — egaga xabar boradi
    local = plan.deadline_at.astimezone(ZoneInfo(DEFAULT_TIMEZONE)) if plan.deadline_at else None
    assert local is not None and (local + timedelta(seconds=1)).day == 1
    assert (local.year, local.month, local.hour) == (today.year, today.month, 23)
    # Xato kiritilgan trillionlik summa va miqdori yozilmagan reja: summa noma'lum, taxmin yo'q
    assert lots["plan:typo"].amount is None and lots["plan:open"].amount is None
    assert lots["plan:open"].description == "Granit bordyur — 132 000 UZS / M²"


async def test_cooperation_partial_failures(fake_http: FakeHttp, no_delay: list[float]) -> None:
    """Bitta ro'yxat manzili o'zgarsa qolganlari olinadi; portal javob bermasa to'xtaladi; format
    o'zgarsa jimgina "lot yo'q" emas, xato ko'rinadi."""
    from platform_connectors import http as connector_http
    from platform_connectors import tenders as tender_connector
    from platform_core.models.radar import TenderSource

    company = await make_company()
    await _only_cooperation(company)
    async with db_context(tenant_id=company.tenant_id) as session:
        source = (
            await session.scalars(select(TenderSource).where(TenderSource.code == "cooperation"))
        ).one()
        base_url, settings = source.base_url, source.settings

    fake_http.on(f"{COOPERATION}/", {"data": []})
    fake_http.on(f"{COOPERATION}/tender/public", lambda _r: httpx.Response(404))
    fake_http.on(
        f"{COOPERATION}/schedule-plan/", {"data": [_plan("a", "Granit bordyur", _today())]}
    )
    with pytest.raises(tender_connector.PartialCollect) as partial:
        await tender_connector.collect(base_url, settings, ["granit", "Granit ", "ab"])
    assert partial.value.status == 404
    assert [i.external_id for i in partial.value.items] == ["plan:a"]
    assert len(fake_http.sent("/schedule-plan/")) == 1  # takror va juda qisqa so'z qidirilmaydi

    fake_http.on(f"{COOPERATION}/tender/public", {"data": [{"raqam": 1, "nomi": "Granit"}]})
    with pytest.raises(tender_connector.PartialCollect) as changed:
        await tender_connector.collect(base_url, settings, ["granit"])
    assert changed.value.code == "unexpected_format"

    fake_http.requests.clear()
    fake_http.on(f"{COOPERATION}/", lambda _r: httpx.Response(503))
    with pytest.raises(connector_http.ConnectorError):
        await tender_connector.collect(base_url, settings, ["granit"])
    assert {r.url.path for r in fake_http.requests} == {"/api/tender/public"}


async def test_reapply_template_updates_only_untouched_filters() -> None:
    """Hech kim tahrirlamagan shablon filtri yangilanadi, tenant o'zgartirgani qoladi."""
    from platform_core.models.radar import TenderFilter
    from platform_core.services import tenants

    company = await make_company()
    async with db_context(tenant_id=company.tenant_id) as session:
        rule = (await session.scalars(select(TenderFilter))).one()
        name, codes = rule.name, list(rule.ikpu_codes)
        assert codes
        # Eski shablondan yaratilgan, tegilmagan filtr
        await session.delete(rule)
        await session.flush()
        session.add(TenderFilter(tenant_id=company.tenant_id, name=name, keywords=["granit"]))
    await tenants.reapply_template(company.tenant_id)
    async with db_context(tenant_id=company.tenant_id) as session:
        rule = (await session.scalars(select(TenderFilter))).one()
        assert rule.ikpu_codes == codes and "гранит" in rule.keywords
        rule.keywords = ["marmar"]
        rule.ikpu_codes = []
    await tenants.reapply_template(company.tenant_id)
    async with db_context(tenant_id=company.tenant_id) as session:
        rule = (await session.scalars(select(TenderFilter))).one()
    assert rule.keywords == ["marmar"] and rule.ikpu_codes == []


async def test_reapply_template_fills_unconfigured_sources_only() -> None:
    from platform_core.models.radar import TenderSource
    from platform_core.services import tenants

    company = await make_company()
    async with db_context(tenant_id=company.tenant_id) as session:
        sources = {s.code: s for s in (await session.scalars(select(TenderSource))).all()}
        # Eski tenant: manbalar sozlanmagan holda yaratilgan
        sources["tender_mc"].settings = {}
        sources["tender_mc"].active = False
        sources["tender_mc"].base_url = "https://tender.mc.uz"
        # Tenant o'zi sozlagan manba
        sources["etender_uzex"].settings = {"list_url": "/custom"}
    await tenants.reapply_template(company.tenant_id)
    async with db_context(tenant_id=company.tenant_id) as session:
        sources = {s.code: s for s in (await session.scalars(select(TenderSource))).all()}
    assert sources["tender_mc"].active
    assert sources["tender_mc"].base_url == "https://apisitender.mc.uz"
    assert sources["tender_mc"].settings["items_path"] == "result.data"
    assert sources["etender_uzex"].settings == {"list_url": "/custom"}
    assert not sources["xarid_uzex"].active


async def test_tender_reminders_and_event_leads(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    async with db_context(tenant_id=company.tenant_id) as session:
        await radar.ingest(
            session,
            company.tenant_id,
            "xarid_uzex",
            [_lot("R-1", "Bruschatka", deadline_at=None)],
        )
    tender = (await _items(client, "tenders", owner))[0]
    await client.post(
        f"{API}/tenders/{tender['id']}/decision", headers=owner, json={"participate": True}
    )
    async with db_context(tenant_id=company.tenant_id) as session:
        stored = await session.get(Tender, tender["id"])
        assert stored is not None
        # Muddat — tenant zonasida 3 kun keyin tushda: kun farqi soatga bog'liq emas.
        stored.deadline_at = datetime.combine(
            _today() + timedelta(days=3), time(12), ZoneInfo(DEFAULT_TIMEZONE)
        )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await radar.reminders(session, company.tenant_id) == 1
        assert await radar.reminders(session, company.tenant_id) == 0
    event = await client.post(
        f"{API}/events",
        headers=owner,
        json={
            "name": "Sinov ko'rgazmasi",
            "city": "Verona",
            "country": "IT",
            "starts_on": (_today() + timedelta(days=90)).isoformat(),
        },
    )
    assert event.status_code == 201 and event.json()["source_id"]
    async with db_context(tenant_id=company.tenant_id) as session:
        # Shablon taqvimidagi ko'rgazmalar (sanasi bugungi kunga bog'liq) sinovga aralashmasin
        await session.execute(
            update(Event)
            .where(Event.id != UUID(event.json()["id"]))
            .values(deleted_at=datetime.now(UTC))
        )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await radar.event_reminders(session, company.tenant_id) == 1
        assert await radar.event_reminders(session, company.tenant_id) == 0
        tasks = (await session.scalars(select(Task).where(Task.related_type == "event"))).all()
        notes = (
            await session.scalars(select(Notification).where(Notification.kind == "event.reminder"))
        ).all()
    assert len(tasks) == 1
    # Direktorga (radar.manage) panel/Telegram xabari — bir marta, ko'rgazma nomi va kun bilan
    assert [n.membership_id for n in notes] == [company.owner_membership_id]
    assert notes[0].params["days"] == "90" and notes[0].link == "/radar/events"
    lead = await client.post(
        f"{API}/events/{event.json()['id']}/leads",
        headers=owner,
        json={
            "full_name": "Marco Rossi",
            "email": "marco@example.test",
            "country": "IT",
            "consent_marketing": True,
        },
    )
    assert lead.status_code == 201, lead.text
    deal = (await client.get(f"{API}/deals/{lead.json()['deal_id']}", headers=owner)).json()
    assert deal["market"] == "export" and deal["source_id"] == event.json()["source_id"]


async def test_export_price_documents_and_fx_control(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    product_id = await _catalog(client, owner)
    price = await client.post(
        f"{API}/export/price",
        headers=owner,
        json={"product_id": product_id, "area_m2": "500", "destination_country": "TR"},
    )
    assert price.status_code == 200, price.text
    data = price.json()
    # 500 m² × 6 sm × 2,7 t/m³ = 81 t → 25 t konteyner chegarasi: 4 konteyner.
    assert data["containers"] == 4
    assert data["components_per_m2"]["factory"] == "22.00"
    fca = next(v for v in data["variants"] if v["code"] == "FCA")
    assert fca["per_m2"] == "23.50"  # 22 + 1,5 qadoqlash
    contact = (
        await client.post(
            f"{API}/contacts", headers=owner, json={"full_name": "Importer", "country": "TR"}
        )
    ).json()
    deal = (
        await client.post(
            f"{API}/deals",
            headers=owner,
            json={"title": "TR", "contact_id": contact["id"], "market": "export"},
        )
    ).json()
    await client.post(
        f"{API}/deals/{deal['id']}/items",
        headers=owner,
        json={"product_id": product_id, "quantity": "500"},
    )
    shipment = await client.post(
        f"{API}/export-shipments",
        headers=owner,
        json={
            "deal_id": deal["id"],
            "destination_country": "TR",
            "incoterm": "CIF",
            "etd": (_today() - timedelta(days=173)).isoformat(),
        },
    )
    assert shipment.status_code == 201, shipment.text
    assert shipment.json()["fx_due_date"] == (_today() + timedelta(days=7)).isoformat()
    doc = await client.post(
        f"{API}/export-shipments/{shipment.json()['id']}/documents",
        headers=owner,
        json={"kind": "proforma"},
    )
    assert doc.status_code == 201, doc.text
    assert doc.json()["number"].startswith("PI-") and doc.json()["data"]["certificates"]
    html_doc = await client.get(
        f"{API}/export-documents/{doc.json()['id']}/document", headers=owner
    )
    assert "PROFORMA INVOICE" in html_doc.text
    from platform_core.services import export

    async with db_context(tenant_id=company.tenant_id) as session:
        assert await export.fx_receipt_control(session, company.tenant_id) == 1


async def test_outbound_sequence_requires_consent_and_unsubscribe(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    await client.post(
        f"{API}/integrations",
        headers=owner,
        json={
            "kind": "smtp",
            "name": "Pochta",
            "secret": "smtp-pass",
            "settings": {
                "host": "smtp.example.test",
                "port": 587,
                "username": "sales@example.test",
                "from_address": "sales@example.test",
            },
        },
    )
    sequence = (
        await client.post(
            f"{API}/email-sequences",
            headers=owner,
            json={
                "name": "Importyorlar",
                "steps": [
                    {
                        "delay_days": 0,
                        "subject": {"en": "Granite from Uzbekistan, {name}"},
                        "body": {"en": "Hello {name}!"},
                    },
                    {"delay_days": 3, "subject": {"en": "Samples"}, "body": {"en": "Free samples"}},
                ],
            },
        )
    ).json()
    no_consent = (
        await client.post(
            f"{API}/contacts",
            headers=owner,
            json={"full_name": "Hans", "email": "hans@example.test"},
        )
    ).json()
    refused = await client.post(
        f"{API}/email-sequences/enroll",
        headers=owner,
        json={"sequence_id": sequence["id"], "contact_id": no_consent["id"]},
    )
    assert refused.status_code == 409
    contact = (
        await client.post(
            f"{API}/contacts",
            headers=owner,
            json={
                "full_name": "Ayse",
                "email": "ayse@example.test",
                "consent_marketing": True,
                "language": "en",
            },
        )
    ).json()
    enrolled = await client.post(
        f"{API}/email-sequences/enroll",
        headers=owner,
        json={"sequence_id": sequence["id"], "contact_id": contact["id"]},
    )
    assert enrolled.status_code == 201, enrolled.text

    sent: list[EmailMessage] = []
    email_connector.set_sender(lambda config, password, message: sent.append(message))
    try:
        async with db_context(tenant_id=company.tenant_id) as session:
            assert await handlers.send_sequences(session, company.tenant_id) == 1
            assert (
                await handlers.send_sequences(session, company.tenant_id) == 0
            )  # keyingi qadam 3 kundan keyin
    finally:
        email_connector.set_sender(None)
    assert (
        sent[0]["To"] == "ayse@example.test"
        and sent[0]["Subject"] == "Granite from Uzbekistan, Ayse"
    )
    link = sent[0]["List-Unsubscribe"].strip("<>")
    token = link.rsplit("/", 1)[-1]
    response = await client.get(f"{API}/public/unsubscribe/{token}")
    assert response.status_code == 200
    assert (await client.get(f"{API}/public/unsubscribe/bad-token")).status_code == 404
    async with db_context(tenant_id=company.tenant_id) as session:
        stored = await session.get(Contact, contact["id"])
        enrollment = (await session.scalars(select(SequenceEnrollment))).one()
    assert stored is not None and stored.consent_marketing is False
    assert enrollment.status == "unsubscribed"
    _ = Company


async def test_template_seeds_exhibition_calendar_once() -> None:
    """Shablondagi ko'rgazmalar yangi kompaniyaga tushadi; o'chirilgani qayta qo'llashda qaytmaydi."""
    company = await make_company()
    async with db_context(tenant_id=company.tenant_id) as session:
        names = set((await session.scalars(select(Event.name))).all())
        assert {"Marmomac 2027", "Xiamen International Stone Fair 2027", "UzBuild 2027"} <= names
        await session.execute(
            update(Event).where(Event.name == "Marmomac 2027").values(deleted_at=datetime.now(UTC))
        )
    from platform_core.services import tenants

    await tenants.reapply_template(company.tenant_id)
    async with db_context(tenant_id=company.tenant_id) as session:
        marmomac = (await session.scalars(select(Event).where(Event.name == "Marmomac 2027"))).all()
    assert len(marmomac) == 1 and marmomac[0].deleted_at is not None


@pytest.mark.parametrize(
    "url",
    [
        "http://tender.mc.uz/api",  # https emas
        "https://storage:8888/platform/tenants/",  # ichki konteyner nomi
        "https://api:8000/api/v1/me",
        "https://169.254.169.254/latest/meta-data/",  # bulut metadata
        "https://127.0.0.1/x",
        "https://10.0.0.5/x",
        "https://[::1]/x",
        "https://user:pass@tender.mc.uz/x",
        "https://minio.internal/x",
    ],
)
async def test_tender_fetch_refuses_internal_urls(fake_http: FakeHttp, url: str) -> None:
    """SSRF: kompaniya kiritgan tender manzili ichki tarmoqqa so'rov yubora olmaydi."""
    from platform_connectors import http as connector_http
    from platform_connectors import tenders as tender_connector

    with pytest.raises(connector_http.ConnectorError) as err:
        await tender_connector.collect(url, {"list_url": "/lots", "max_pages": 1})
    assert err.value.code == "unsafe_url"


# --- Oraliq server (chet el IP'larini yopgan portal) ---------------------------------------


async def test_tender_proxy_only_for_marked_sources(
    fake_http: FakeHttp, no_delay: list[float], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Oraliq server faqat `via_proxy: true` manbada ishlatiladi; boshqalari to'g'ridan-to'g'ri."""
    from platform_connectors import http as connector_http
    from platform_connectors import tenders as tender_connector

    used: list[str | None] = []
    original = connector_http.client

    def client(timeout: float = 20.0, proxy: httpx.Proxy | None = None) -> httpx.AsyncClient:
        used.append(str(proxy.url) if proxy else None)
        return original(timeout, proxy)

    monkeypatch.setattr(connector_http, "client", client)
    fake_http.on("tender.example.com", {"data": []})
    base = "https://tender.example.com"
    config = {"list_url": "/lots", "max_pages": 1, "items_path": "data", "awards_url": "/won"}
    relay = "http://203.0.113.7:3128"

    await tender_connector.collect(base, config, (), relay)
    assert used == [None, None]
    used.clear()
    await tender_connector.collect(base, {**config, "via_proxy": True}, (), relay)
    assert used == [relay, relay]  # lotlar ham, g'oliblar ham
    used.clear()
    await tender_connector.collect(base, {**config, "via_proxy": True})
    assert used == [None, None]


@pytest.mark.parametrize(
    "url", ["relay:3128", "ftp://u:secret@relay", "http://", "http://relay:port"]
)
async def test_bad_proxy_url_is_reported_without_secret(url: str) -> None:
    from platform_connectors import http as connector_http

    with pytest.raises(connector_http.ConnectorError) as err:
        await connector_http.request("tenders", "GET", "https://tender.example.com", proxy=url)
    assert err.value.code == "bad_proxy"
    assert "secret" not in str(err.value)


async def test_request_really_goes_through_proxy() -> None:
    """Haqiqiy mahalliy proksi: so'rov portalga emas, oraliq serverga boradi."""
    import asyncio

    from platform_connectors import http as connector_http

    seen: list[str] = []

    async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        head = await reader.readuntil(b"\r\n\r\n")
        seen.append(head.split(b"\r\n", 1)[0].decode())
        writer.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}")
        await writer.drain()
        writer.close()

    server = await asyncio.start_server(handle, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    try:
        response = await connector_http.request(
            "tenders", "GET", "http://portal.invalid/lots", proxy=f"http://127.0.0.1:{port}"
        )
    finally:
        server.close()
    assert response.status_code == 200
    assert seen == ["GET http://portal.invalid/lots HTTP/1.1"]


async def test_reapply_template_adds_only_via_proxy_to_configured_source() -> None:
    """Oldin sozlangan cooperation.uz manbasiga faqat `via_proxy` qo'shiladi, qolgani o'zgarmaydi."""
    from platform_core.models.radar import TenderSource
    from platform_core.services import radar

    company = await make_company()

    async def seed(**row: Any) -> tuple[int, dict[str, Any]]:
        async with db_context(tenant_id=company.tenant_id) as session:
            source = (
                await session.scalars(
                    select(TenderSource).where(TenderSource.code == "cooperation")
                )
            ).one()
            source.settings = row["settings"]
            source.base_url = row["base_url"]
            await session.flush()
            template = radar._SourceRow(
                code="cooperation",
                name="cooperation.uz",
                base_url="https://cabinet.cooperation.uz/api",
                settings={"via_proxy": True, "list_url": "/yangi"},
            )
            changed = await radar.sources_seed(session, company.tenant_id, [template])
            return changed, dict(source.settings)

    own = {"list_url": "/o'zimniki"}
    url = "https://cabinet.cooperation.uz/api"
    assert await seed(settings=own, base_url=url) == (1, {**own, "via_proxy": True})
    off = {**own, "via_proxy": False}
    assert await seed(settings=off, base_url=url) == (0, off)
    assert await seed(settings=own, base_url="https://boshqa.uz") == (0, own)
