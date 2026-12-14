"""3-qadam: yagona xabarlar oynasi, kanallar, webhooklar, staff_bot, SLA."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_connectors import meta, telegram
from platform_core.config import get_settings
from platform_core.db.session import db_context
from platform_core.models.crm import Approval, Deal, Notification
from platform_core.models.inbox import Conversation, Message, Secret
from platform_core.services import approvals, inbox, outbox
from tests.conftest import FakeHttp
from tests.helpers import API, Company, add_staff, login_owner, login_staff, make_company

BOT_TOKEN = "555000111:TEST-CLIENT-BOT-TOKEN"


async def _items(client: httpx.AsyncClient, path: str, headers: dict[str, str]) -> list[Any]:
    response = await client.get(f"{API}/{path}", headers=headers)
    assert response.status_code == 200, response.text
    return list(response.json()["items"])


async def _telegram_channel(
    client: httpx.AsyncClient, owner: dict[str, str], default_owner_id: UUID | None
) -> tuple[str, str]:
    integration = await client.post(
        f"{API}/integrations",
        headers=owner,
        json={
            "kind": "telegram_bot",
            "name": "Mijozlar boti",
            "secret": BOT_TOKEN,
            "settings": {"username": "aydalel_bot"},
        },
    )
    assert integration.status_code == 201, integration.text
    sources = {s["code"]: s for s in await _items(client, "lead-sources?limit=100", owner)}
    channel = await client.post(
        f"{API}/channels",
        headers=owner,
        json={
            "kind": "telegram",
            "name": "Telegram bot",
            "integration_id": integration.json()["id"],
            "source_id": sources["telegram"]["id"],
            "default_owner_id": str(default_owner_id) if default_owner_id else None,
        },
    )
    assert channel.status_code == 201, channel.text
    return integration.json()["id"], channel.json()["id"]


def _update(update_id: int, user_id: int, text: str, name: str = "Bobur") -> dict[str, Any]:
    return {
        "update_id": update_id,
        "message": {
            "message_id": update_id * 10,
            "date": int(datetime.now(UTC).timestamp()),
            "chat": {"id": user_id, "type": "private"},
            "from": {"id": user_id, "first_name": name, "is_bot": False},
            "text": text,
        },
    }


async def _post_update(
    client: httpx.AsyncClient,
    company: Company,
    channel_id: str,
    update: dict[str, Any],
    *,
    secret: str | None = None,
) -> httpx.Response:
    header = secret if secret is not None else telegram.webhook_secret(BOT_TOKEN, channel_id)
    return await client.post(
        f"{API}/webhooks/telegram/{company.tenant_id}/{channel_id}",
        json=update,
        headers={"X-Telegram-Bot-Api-Secret-Token": header},
    )


async def test_integration_secret_is_encrypted_and_never_returned(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    integration_id, _ = await _telegram_channel(client, owner, None)
    shown = await client.get(f"{API}/integrations/{integration_id}", headers=owner)
    assert shown.status_code == 200
    assert "secret" not in shown.json()
    assert BOT_TOKEN not in shown.text
    listed = await client.get(f"{API}/integrations", headers=owner)
    assert BOT_TOKEN not in listed.text
    async with db_context(tenant_id=company.tenant_id) as session:
        stored = (await session.scalars(select(Secret))).all()
    assert len(stored) == 1 and BOT_TOKEN not in stored[0].ciphertext

    leaky = await client.post(
        f"{API}/integrations",
        headers=owner,
        json={"kind": "meta_ads", "name": "x", "settings": {"access_token": "abc"}},
    )
    assert leaky.status_code == 422


async def test_telegram_inbound_creates_contact_deal_and_conversation(
    client_factory: Any, fake_http: FakeHttp, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    manager, manager_email = await add_staff(company, ["manager"], name="Menejer")
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        _, channel_id = await _telegram_channel(client, owner, manager.id)

        forged = await _post_update(
            client, company, channel_id, _update(1, 9001, "salom"), secret="x"
        )
        assert forged.status_code == 401
        missing = await client.post(
            f"{API}/webhooks/telegram/{company.tenant_id}/{channel_id}", json=_update(1, 9001, "x")
        )
        assert missing.status_code == 401

        first = await _post_update(
            client, company, channel_id, _update(1, 9001, "Assalomu alaykum, plitka narxi qancha?")
        )
        assert first.status_code == 200, first.text
        duplicate = await _post_update(
            client, company, channel_id, _update(1, 9001, "Assalomu alaykum, plitka narxi qancha?")
        )
        assert duplicate.status_code == 200
        second = await _post_update(client, company, channel_id, _update(2, 9001, "Здравствуйте"))
        assert second.status_code == 200

    async with db_context(tenant_id=company.tenant_id) as session:
        conversations = (await session.scalars(select(Conversation))).all()
        messages = (await session.scalars(select(Message).order_by(Message.id))).all()
        deals = (await session.scalars(select(Deal))).all()
    assert len(conversations) == 1 and len(messages) == 2
    conversation = conversations[0]
    assert conversation.assignee_id == manager.id
    assert conversation.language == "uz"
    assert messages[1].language == "ru"
    assert conversation.unread_count == 2 and conversation.awaiting_since is not None
    assert len(deals) == 1 and deals[0].owner_id == manager.id
    assert deals[0].source_id is not None
    assert conversation.deal_id == deals[0].id

    async with client_factory() as client:
        manager_headers = await login_staff(client, manager_email)
        visible = await _items(client, "conversations", manager_headers)
        assert [c["id"] for c in visible] == [str(conversation.id)]
        history = (
            await client.get(
                f"{API}/conversations/{conversation.id}/messages", headers=manager_headers
            )
        ).json()["items"]
        assert [m["direction"] for m in history] == ["in", "in"]
        contact = (
            await client.get(f"{API}/contacts/{conversation.contact_id}", headers=manager_headers)
        ).json()
        assert contact["full_name"] == "Bobur"

        reply = await client.post(
            f"{API}/conversations/{conversation.id}/messages",
            headers=manager_headers,
            json={"text": "Assalomu alaykum! Narxlarni yuboraman.", "translate": False},
        )
        assert reply.status_code == 201, reply.text
        assert reply.json()["status"] == "queued"
        assert reply.json()["response_seconds"] is not None

    await outbox.relay_all(worker_engine)
    sent = fake_http.sent("/sendMessage")
    assert len(sent) == 1
    body = json.loads(sent[0].content)
    assert body["chat_id"] == "9001" and "Narxlarni" in body["text"]
    async with db_context(tenant_id=company.tenant_id) as session:
        out = (await session.scalars(select(Message).where(Message.direction == "out"))).one()
        refreshed = await session.get(Conversation, conversation.id)
        deal = await session.get(Deal, deals[0].id)
    assert out.status == "sent" and out.external_id == "777"
    assert refreshed is not None and refreshed.awaiting_since is None
    assert deal is not None and deal.first_contact_at is not None


async def test_start_parameter_sets_lead_source(client_factory: Any) -> None:
    company = await make_company()
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        _, channel_id = await _telegram_channel(client, owner, None)
        sources = {s["code"]: s for s in await _items(client, "lead-sources?limit=100", owner)}
        await _post_update(client, company, channel_id, _update(5, 777, "/start exhibition"))
        deals = await _items(client, "deals", owner)
    assert deals[0]["source_id"] == sources["exhibition"]["id"]


async def test_sla_alerts_assignee_then_escalates(
    client_factory: Any,
) -> None:
    company = await make_company()
    head, _ = await add_staff(company, ["sales_head"], name="Rahbar")
    manager, _ = await add_staff(company, ["manager"], name="Menejer", reports_to_id=head.id)
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        settings_update = await client.patch(
            f"{API}/tenant/settings", headers=owner, json={"work_hours": None, "sla_minutes": 15}
        )
        assert settings_update.status_code == 200, settings_update.text
        bad = await client.patch(f"{API}/tenant/settings", headers=owner, json={"sla_minutes": "x"})
        assert bad.status_code == 422
        _, channel_id = await _telegram_channel(client, owner, manager.id)
        await _post_update(client, company, channel_id, _update(1, 4242, "narx?"))

    async with db_context(tenant_id=company.tenant_id) as session:
        conversation = (await session.scalars(select(Conversation))).one()
        conversation.awaiting_since = datetime.now(UTC) - timedelta(minutes=20)
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await inbox.check_sla(session, company.tenant_id) == 1
        assert await inbox.check_sla(session, company.tenant_id) == 0  # takror ogohlantirmaydi
    async with db_context(tenant_id=company.tenant_id) as session:
        conversation = (await session.scalars(select(Conversation))).one()
        conversation.awaiting_since = datetime.now(UTC) - timedelta(minutes=40)
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await inbox.check_sla(session, company.tenant_id) == 1
        notes = (
            await session.scalars(select(Notification).where(Notification.kind.like("inbox.sla_%")))
        ).all()
    by_level = {(n.kind, n.membership_id) for n in notes}
    assert ("inbox.sla_1", manager.id) in by_level
    assert ("inbox.sla_2", head.id) in by_level
    assert ("inbox.sla_2", company.owner_membership_id) in by_level


async def test_staff_bot_start_tasks_and_approval_buttons(
    client_factory: Any, fake_http: FakeHttp, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    director, _ = await add_staff(company, ["owner"], telegram_id=700001, name="Direktor TG")
    manager, _ = await add_staff(company, ["manager"], telegram_id=700002, name="Menejer TG")
    staff_secret = telegram.webhook_secret(
        get_settings().staff_bot_token.get_secret_value(), "staff"
    )

    async with client_factory() as client:
        forged = await client.post(
            f"{API}/webhooks/staff-bot", json={}, headers={"X-Telegram-Bot-Api-Secret-Token": "no"}
        )
        assert forged.status_code == 401
        start = await client.post(
            f"{API}/webhooks/staff-bot",
            json={
                "update_id": 1,
                "message": {
                    "message_id": 1,
                    "chat": {"id": 700002, "type": "private"},
                    "from": {"id": 700002},
                    "text": "/start",
                },
            },
            headers={"X-Telegram-Bot-Api-Secret-Token": staff_secret},
        )
        assert start.status_code == 200
        stranger = await client.post(
            f"{API}/webhooks/staff-bot",
            json={
                "update_id": 2,
                "message": {
                    "message_id": 2,
                    "chat": {"id": 1, "type": "private"},
                    "from": {"id": 1},
                    "text": "/start",
                },
            },
            headers={"X-Telegram-Bot-Api-Secret-Token": staff_secret},
        )
        assert stranger.status_code == 200
    texts = [json.loads(r.content)["text"] for r in fake_http.sent("/sendMessage")]
    assert any("Menejer TG" in t or company_name_in(t) for t in texts)
    assert any("Raqamni yuborish" in t for t in texts)  # ulanmagan: raqam so'raladi

    # Tasdiq so'rovi → direktorga tugmali xabar → tugma bosiladi → tasdiqlandi.
    async with db_context(tenant_id=company.tenant_id) as session:
        approval = await approvals.request(
            session,
            tenant_id=company.tenant_id,
            kind="discount",
            object_type="deal",
            object_id=company.tenant_id,
            requested_by=manager.id,
            reason="20% chegirma",
        )
    fake_http.requests.clear()
    await outbox.relay_all(worker_engine)
    to_director = [json.loads(r.content) for r in fake_http.sent("/sendMessage")]
    director_msgs = [m for m in to_director if m["chat_id"] == 700001]
    assert director_msgs, to_director
    buttons = director_msgs[0]["reply_markup"]["inline_keyboard"][0]
    assert buttons[0]["callback_data"] == f"ap:{approval.id}:y"

    async with client_factory() as client:
        pressed = await client.post(
            f"{API}/webhooks/staff-bot",
            json={
                "update_id": 3,
                "callback_query": {
                    "id": "cb1",
                    "from": {"id": 700001},
                    "data": f"ap:{approval.id}:y",
                    "message": {"message_id": 99, "chat": {"id": 700001, "type": "private"}},
                },
            },
            headers={"X-Telegram-Bot-Api-Secret-Token": staff_secret},
        )
        assert pressed.status_code == 200
    async with db_context(tenant_id=company.tenant_id) as session:
        decided = await session.get(Approval, approval.id)
    assert decided is not None and decided.status == "approved"
    assert decided.decided_by == director.id
    assert fake_http.sent("/answerCallbackQuery")
    assert fake_http.sent("/editMessageText")


def company_name_in(text_value: str) -> bool:
    return "Sinov" in text_value


async def test_meta_webhook_signature_and_instagram_dm(
    client_factory: Any, fake_http: FakeHttp, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    app_secret = "meta-app-secret-for-tests"
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        integration = (
            await client.post(
                f"{API}/integrations",
                headers=owner,
                json={
                    "kind": "instagram",
                    "name": "Instagram",
                    "secret": json.dumps({"access_token": "ig-token", "app_secret": app_secret}),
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
                "external_id": "1784",
            },
        )
        info = (
            await client.get(f"{API}/integrations/{integration['id']}/webhook", headers=owner)
        ).json()
        url = f"{API}/webhooks/meta/{company.tenant_id}/{integration['id']}"
        verified = await client.get(
            url,
            params={
                "hub.mode": "subscribe",
                "hub.verify_token": info["verify_token"],
                "hub.challenge": "12345",
            },
        )
        assert verified.status_code == 200 and verified.text == "12345"
        wrong = await client.get(
            url, params={"hub.mode": "subscribe", "hub.verify_token": "x", "hub.challenge": "1"}
        )
        assert wrong.status_code == 401

        payload = {
            "object": "instagram",
            "entry": [
                {
                    "id": "1784",
                    "messaging": [
                        {
                            "sender": {"id": "ig-user-1"},
                            "recipient": {"id": "1784"},
                            "timestamp": 1_700_000_000_000,
                            "message": {"mid": "m-1", "text": "Price for Black Diamond?"},
                        }
                    ],
                }
            ],
        }
        body = json.dumps(payload).encode()
        bad = await client.post(
            url,
            content=body,
            headers={"X-Hub-Signature-256": "sha256=00", "Content-Type": "application/json"},
        )
        assert bad.status_code == 401
        good = await client.post(
            url,
            content=body,
            headers={
                "X-Hub-Signature-256": meta.sign(app_secret, body),
                "Content-Type": "application/json",
            },
        )
        assert good.status_code == 200, good.text
        again = await client.post(
            url,
            content=body,
            headers={
                "X-Hub-Signature-256": meta.sign(app_secret, body),
                "Content-Type": "application/json",
            },
        )
        assert again.status_code == 200
        conversations = await _items(client, "conversations", owner)
        assert len(conversations) == 1 and conversations[0]["language"] == "en"

        fake_http.on("graph.facebook.com", {"message_id": "mid.out"})
        sent = await client.post(
            f"{API}/conversations/{conversations[0]['id']}/messages",
            headers=owner,
            json={"text": "Hello! 45 USD per m²."},
        )
        assert sent.status_code == 201
    await outbox.relay_all(worker_engine)
    graph = fake_http.sent("graph.facebook.com")
    assert len(graph) == 1
    assert json.loads(graph[0].content)["recipient"] == {"id": "ig-user-1"}
    # Token manzilda emas (loglarga tushmasin), faqat sarlavhada.
    assert "ig-token" not in str(graph[0].url)
    assert graph[0].headers["authorization"] == "Bearer ig-token"


async def test_inbox_isolation(client_factory: Any) -> None:
    a = await make_company()
    b = await make_company()
    async with client_factory() as client:
        owner_a, _ = await login_owner(client, a)
        _, channel_id = await _telegram_channel(client, owner_a, None)
        await _post_update(client, a, channel_id, _update(1, 111, "salom"))
    async with client_factory() as client:
        owner_b, _ = await login_owner(client, b)
        assert await _items(client, "conversations", owner_b) == []
        # B tenant URL'i bilan A kanaliga so'rov — kanal topilmaydi.
        cross = await _post_update(client, b, channel_id, _update(2, 111, "x"))
        assert cross.status_code == 401
    async with db_context(tenant_id=b.tenant_id) as session:
        count = (await session.execute(text("SELECT count(*) FROM messages"))).scalar_one()
    assert count == 0


async def test_staff_bot_ignores_repeated_update(client_factory: Any, fake_http: FakeHttp) -> None:
    """Telegram javob kechiksa yangilanishni qayta yuboradi: bot ikki marta javob bermaydi."""
    secret = telegram.webhook_secret(get_settings().staff_bot_token.get_secret_value(), "staff")
    update = {
        "update_id": 777,
        "message": {
            "message_id": 1,
            "chat": {"id": 5, "type": "private"},
            "from": {"id": 5},
            "text": "/start",
        },
    }
    async with client_factory() as client:
        for _ in range(2):
            response = await client.post(
                f"{API}/webhooks/staff-bot",
                json=update,
                headers={"X-Telegram-Bot-Api-Secret-Token": secret},
            )
            assert response.status_code == 200
    assert len(fake_http.sent("/sendMessage")) == 1
