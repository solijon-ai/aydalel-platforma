"""7-qadam: video → sotuv, kalit so'z avtojavobi, hamkorlar (ball, keshbek, bot), retention."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import httpx
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_connectors import meta, telegram
from platform_core.db.session import db_context
from platform_core.models.crm import Contact, Deal, Task
from platform_core.models.inbox import Message
from platform_core.models.marketing import AutoreplyLog, CashbackLedger, Partner
from platform_core.services import outbox, retention
from platform_core.timeutil import DEFAULT_TIMEZONE, tenant_today
from tests.conftest import FakeHttp
from tests.helpers import API, Company, add_staff, login_owner, make_company


async def _items(client: httpx.AsyncClient, path: str, headers: dict[str, str]) -> list[Any]:
    response = await client.get(f"{API}/{path}", headers=headers)
    assert response.status_code == 200, response.text
    return list(response.json()["items"])


async def _slug(company: Company) -> str:
    from platform_core.models import Tenant

    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        return tenant.slug


async def _won(
    client: httpx.AsyncClient, headers: dict[str, str], deal_id: str, *, quantity: str = "100"
) -> None:
    products = await _items(client, "products?q=GR-3", headers)
    if products:
        product = products[0]
    else:
        product = (
            await client.post(
                f"{API}/products",
                headers=headers,
                json={"sku": "GR-3", "name": {"uz": "Granit 3"}, "unit_code": "m2"},
            )
        ).json()
        lists = {i["code"]: i for i in await _items(client, "price-lists", headers)}
        await client.put(
            f"{API}/prices",
            headers=headers,
            json={
                "price_list_id": lists["cash_usd"]["id"],
                "product_id": product["id"],
                "amount": "30",
            },
        )
    await client.post(
        f"{API}/deals/{deal_id}/items",
        headers=headers,
        json={"product_id": product["id"], "quantity": quantity},
    )
    deal = (await client.get(f"{API}/deals/{deal_id}", headers=headers)).json()
    stages = {
        s["code"]: s
        for s in await _items(client, f"pipeline-stages?pipeline_id={deal['pipeline_id']}", headers)
    }
    moved = await client.post(
        f"{API}/deals/{deal_id}/stage", headers=headers, json={"stage_id": stages["won"]["id"]}
    )
    assert moved.status_code == 200, moved.text


async def test_content_item_gets_source_and_revenue_is_attributed(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    content = await client.post(
        f"{API}/content-items",
        headers=owner,
        json={
            "platform": "instagram",
            "account_ref": "aydalel",
            "external_id": "media-1",
            "kind": "test",
            "hook_text": "Bitta zarba — qaysi biri sinadi?",
            "status": "published",
        },
    )
    assert content.status_code == 201, content.text
    source_id = content.json()["source_id"]
    assert source_id
    sources = {s["id"]: s for s in await _items(client, "lead-sources?limit=100", owner)}
    code = sources[source_id]["code"]
    slug = await _slug(company)
    await client.post(
        f"{API}/public/{slug}/leads",
        json={
            "kind": "price_request",
            "name": "Reels mijozi",
            "phone": "+998977770011",
            "attribution": {"source_code": code},
        },
    )
    deal = (await _items(client, "deals", owner))[0]
    assert deal["source_id"] == source_id
    await _won(client, owner, deal["id"])
    today = tenant_today(DEFAULT_TIMEZONE)  # server sanasi tenant zonasida
    await client.post(
        f"{API}/content-stats",
        headers=owner,
        json={
            "content_id": content.json()["id"],
            "day": today.isoformat(),
            "views": 5000,
            "retention_3s": "22.5",
            "direct_messages": 2,
        },
    )
    report = await client.get(
        f"{API}/analytics/content",
        headers=owner,
        params={
            "start": (today - timedelta(days=7)).isoformat(),
            "end": today.isoformat(),
        },
    )
    assert report.status_code == 200, report.text
    row = report.json()["items"][0]
    assert (row["leads"], row["won"], row["revenue"]) == (1, 1, "3000.00")
    codes = {f["code"] for f in report.json()["analysis"]["findings"]}
    assert {"weak_hook", "weak_cta"} <= codes
    assert report.json()["analysis"]["best_kind"] == "test"


async def test_keyword_autoreply_comment_once_per_client(
    client: httpx.AsyncClient, fake_http: FakeHttp, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    manager, _ = await add_staff(company, ["manager"])
    owner, _ = await login_owner(client, company)
    app_secret = "meta-secret"
    integration = (
        await client.post(
            f"{API}/integrations",
            headers=owner,
            json={
                "kind": "instagram",
                "name": "IG",
                "secret": json.dumps({"access_token": "tok", "app_secret": app_secret}),
            },
        )
    ).json()
    await client.post(
        f"{API}/channels",
        headers=owner,
        json={
            "kind": "instagram",
            "name": "IG",
            "integration_id": integration["id"],
            "external_id": "IG1",
        },
    )
    rules = await _items(client, "keyword-autoreplies", owner)
    assert [r["keyword"] for r in rules] == ["smeta"]  # shablondan

    def comment(comment_id: str, sender: str, text: str) -> bytes:
        return json.dumps(
            {
                "object": "instagram",
                "entry": [
                    {
                        "id": "IG1",
                        "changes": [
                            {
                                "field": "comments",
                                "value": {
                                    "id": comment_id,
                                    "text": text,
                                    "from": {"id": sender, "username": "usta_ali"},
                                    "media": {"id": "m1"},
                                },
                            }
                        ],
                    }
                ],
            }
        ).encode()

    url = f"{API}/webhooks/meta/{company.tenant_id}/{integration['id']}"
    for comment_id, text in (("c1", "SMETA kerak"), ("c2", "smeta")):
        body = comment(comment_id, "u-1", text)
        response = await client.post(
            url,
            content=body,
            headers={
                "X-Hub-Signature-256": meta.sign(app_secret, body),
                "Content-Type": "application/json",
            },
        )
        assert response.status_code == 200, response.text
    other = comment("c3", "u-2", "qancha turadi")
    await client.post(
        url,
        content=other,
        headers={
            "X-Hub-Signature-256": meta.sign(app_secret, other),
            "Content-Type": "application/json",
        },
    )

    async with db_context(tenant_id=company.tenant_id) as session:
        logs = (await session.scalars(select(AutoreplyLog))).all()
        bot_messages = (
            await session.scalars(select(Message).where(Message.author_kind == "bot"))
        ).all()
        tasks = (
            await session.scalars(select(Task).where(Task.rule_code.like("autoreply:%")))
        ).all()
        deals = (await session.scalars(select(Deal))).all()
    assert len(logs) == 1 and len(bot_messages) == 1  # bir mijozga bir marta
    assert "m²" in bot_messages[0].body and bot_messages[0].attachments[0]["comment_id"] == "c1"
    assert len(tasks) == 1 and tasks[0].assignee_id == manager.id
    assert len(deals) == 1

    fake_http.on("graph.facebook.com", {"message_id": "m-out"})
    await outbox.relay_all(worker_engine)
    sent = [json.loads(r.content) for r in fake_http.sent("/me/messages")]
    assert sent and sent[0]["recipient"] == {"comment_id": "c1"}


async def test_partner_code_points_cashback_and_payout(
    client_factory: Any, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        usta = (
            await client.post(
                f"{API}/contacts", headers=owner, json={"full_name": "Usta Bobur", "kind": "master"}
            )
        ).json()
        partner = await client.post(
            f"{API}/partners",
            headers=owner,
            json={"contact_id": usta["id"], "kind": "master", "code": "USTA-77"},
        )
        assert partner.status_code == 201, partner.text
        assert partner.json()["level"] == "silver"
        slug = await _slug(company)
        await client.post(
            f"{API}/public/{slug}/leads",
            json={
                "kind": "price_request",
                "name": "Mijoz",
                "phone": "+998901112299",
                "partner_code": "usta-77",
            },
        )
        deal = (await _items(client, "deals", owner))[0]
        assert deal["partner_id"] == partner.json()["id"]
        await _won(client, owner, deal["id"], quantity="200")
    await outbox.relay_all(worker_engine)
    await outbox.relay_all(worker_engine)
    async with client_factory() as client:
        refreshed = (
            await client.get(f"{API}/partners/{partner.json()['id']}", headers=owner)
        ).json()
        # 200 m² × 1 ball; keshbek silver 2% × 6000 = 120
        assert refreshed["points_balance"] == 200 and refreshed["cashback_balance"] == "120.00"
        deal_after = (await client.get(f"{API}/deals/{deal['id']}", headers=owner)).json()
        assert deal_after["cashback_amount"] == "120.00"
        assert Decimal(deal_after["profit_amount"]) == Decimal("6000") - Decimal("120")
        too_much = await client.post(
            f"{API}/partners/{partner.json()['id']}/payout", headers=owner, json={"amount": "500"}
        )
        assert too_much.status_code == 409
        paid = await client.post(
            f"{API}/partners/{partner.json()['id']}/payout",
            headers=owner,
            json={"amount": "100", "note": "Naqd"},
        )
        assert paid.json()["cashback_balance"] == "20.00"
        expenses = await _items(client, "expenses?category_code=cashback", owner)
        assert expenses and expenses[0]["amount"] == "100.00"
        board = (await client.get(f"{API}/partners-leaderboard", headers=owner)).json()
        assert board[0]["code"] == "USTA-77" and board[0]["points_year"] == 200
    # Takroriy hodisa — takror hisoblanmaydi.
    async with db_context(tenant_id=company.tenant_id) as session:
        from platform_core.models import OutboxEvent

        await session.execute(
            update(OutboxEvent)
            .where(OutboxEvent.event_type == "deal.won")
            .values(processed_at=None)
        )
    await outbox.relay_all(worker_engine)
    async with db_context(tenant_id=company.tenant_id) as session:
        accruals = (
            await session.scalars(select(CashbackLedger).where(CashbackLedger.kind == "accrual"))
        ).all()
        stored = await session.get(Partner, partner.json()["id"])
    assert len(accruals) == 1 and stored is not None and stored.points_balance == 200


async def test_partner_bot_links_code_and_shows_balance(
    client: httpx.AsyncClient, fake_http: FakeHttp
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    token = "888:PARTNER-BOT-TOKEN"
    integration = (
        await client.post(
            f"{API}/integrations",
            headers=owner,
            json={
                "kind": "telegram_bot",
                "name": "Hamkor bot",
                "secret": token,
                "settings": {"role": "partner"},
            },
        )
    ).json()
    usta = (await client.post(f"{API}/contacts", headers=owner, json={"full_name": "Usta"})).json()
    await client.post(
        f"{API}/partners",
        headers=owner,
        json={"contact_id": usta["id"], "kind": "master", "code": "USTA-1"},
    )
    url = f"{API}/webhooks/partner-bot/{company.tenant_id}/{integration['id']}"
    secret = telegram.webhook_secret(token, f"partner:{integration['id']}")

    def update(update_id: int, text: str) -> dict[str, Any]:
        return {
            "update_id": update_id,
            "message": {
                "message_id": update_id,
                "chat": {"id": 5005, "type": "private"},
                "from": {"id": 5005, "first_name": "Ali"},
                "text": text,
            },
        }

    forged = await client.post(
        url, json=update(1, "/start USTA-1"), headers={"X-Telegram-Bot-Api-Secret-Token": "x"}
    )
    assert forged.status_code == 401
    linked = await client.post(
        url, json=update(2, "/start USTA-1"), headers={"X-Telegram-Bot-Api-Secret-Token": secret}
    )
    assert linked.status_code == 200
    stranger = await client.post(
        url,
        json={
            **update(3, "/start NOPE"),
            "message": {
                **update(3, "/start NOPE")["message"],
                "from": {"id": 6006},
                "chat": {"id": 6006, "type": "private"},
            },
        },
        headers={"X-Telegram-Bot-Api-Secret-Token": secret},
    )
    assert stranger.status_code == 200
    texts = [json.loads(r.content)["text"] for r in fake_http.sent("/sendMessage")]
    assert any("USTA-1" in t for t in texts)
    assert len(texts) == 2


async def test_retention_marks_at_risk_and_creates_task(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    contact = (
        await client.post(
            f"{API}/contacts",
            headers=owner,
            json={"full_name": "Doimiy quruvchi", "phone": "+998935550000"},
        )
    ).json()
    first = (
        await client.post(
            f"{API}/deals", headers=owner, json={"title": "1", "contact_id": contact["id"]}
        )
    ).json()
    await _won(client, owner, first["id"])
    second = (
        await client.post(
            f"{API}/deals", headers=owner, json={"title": "2", "contact_id": contact["id"]}
        )
    ).json()
    await _won(client, owner, second["id"])
    now = datetime.now(UTC)
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Deal).where(Deal.id == first["id"]).values(won_at=now - timedelta(days=100))
        )
        await session.execute(
            update(Deal).where(Deal.id == second["id"]).values(won_at=now - timedelta(days=70))
        )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await retention.run(session, company.tenant_id) == 1
        assert await retention.run(session, company.tenant_id) == 0
    async with db_context(tenant_id=company.tenant_id) as session:
        stored = await session.get(Contact, contact["id"])
        tasks = (await session.scalars(select(Task).where(Task.kind == "retention"))).all()
    assert stored is not None
    # Oraliq 30 kun, oxirgi xariddan 70 kun > 45 (1,5 ×) → xavf ostida; 90 (3 ×) dan kam.
    assert stored.retention_status == "at_risk" and stored.purchase_count == 2
    assert stored.avg_interval_days == Decimal("30.00")
    assert stored.memory["usual_products"] == ["Granit 3"]
    assert len(tasks) == 1
    metrics = (await client.get(f"{API}/retention/metrics", headers=owner)).json()
    assert metrics["buyers"] == 1 and metrics["repeat_share"] == "1.0000"
    assert metrics["at_risk"]["count"] == 1
    audience = (await client.get(f"{API}/retention/audiences/buyers", headers=owner)).json()
    assert audience["count"] == 0  # rozilik yo'q — auditoriyaga tushmaydi
