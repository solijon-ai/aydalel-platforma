"""Email bilan qo'shilgan xodim Telegram'ni o'zi ulaydi va Mini App'ga kira oladi."""

from __future__ import annotations

import json
import time
from typing import Any
from uuid import uuid4

from platform_connectors import telegram
from platform_core.config import get_settings
from platform_core.services import accounts
from tests.conftest import FakeHttp
from tests.helpers import API, add_staff, bearer, login_owner, login_staff, make_company
from tests.test_security_units import make_init_data


def _start(telegram_id: int, text: str, update_id: int = 1) -> dict[str, Any]:
    return {
        "update_id": update_id,
        "message": {
            "message_id": update_id,
            "chat": {"id": telegram_id, "type": "private"},
            "from": {"id": telegram_id, "language_code": "uz"},
            "text": text,
        },
    }


def _secret() -> dict[str, str]:
    token = get_settings().staff_bot_token.get_secret_value()
    return {"X-Telegram-Bot-Api-Secret-Token": telegram.webhook_secret(token, "staff")}


def test_link_token_roundtrip_and_tampering() -> None:
    account_id = uuid4()
    token, _ = accounts.telegram_link_token(account_id)
    assert len(token) <= 64
    assert token.replace("_", "").replace("-", "").isalnum()
    assert accounts.parse_telegram_link_token(token) == account_id
    # Boshqa shaxsning ID si bilan almashtirilgan havola ishlamaydi.
    forged = token[:5] + uuid4().hex + token[37:]
    assert accounts.parse_telegram_link_token(forged) is None
    assert accounts.parse_telegram_link_token(token[:-1] + "0") in (None, account_id)
    assert accounts.parse_telegram_link_token("link_xyz") is None
    expired, _ = accounts.telegram_link_token(account_id, now=time.time() - 3600)
    assert accounts.parse_telegram_link_token(expired) is None


async def test_email_member_links_telegram_and_logs_in(
    client_factory: Any, fake_http: FakeHttp
) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"], name="Email Menejer")
    telegram_id = uuid4().int % 10**12 + 10**6

    async with client_factory() as client:
        headers = await login_staff(client, email)
        me = (await client.get(f"{API}/me", headers=headers)).json()
        assert me["telegram_linked"] is False
        # Ulanmaguncha Mini App kirishi yo'q.
        before = await client.post(
            f"{API}/auth/telegram", json={"init_data": make_init_data(telegram_id)}
        )
        assert before.status_code in (401, 403, 404)

        link = (await client.post(f"{API}/me/telegram-link", headers=headers)).json()
        start = link["start_parameter"]
        response = await client.post(
            f"{API}/webhooks/staff-bot",
            json=_start(telegram_id, f"/start {start}"),
            headers=_secret(),
        )
        assert response.status_code == 200

        after = await client.post(
            f"{API}/auth/telegram", json={"init_data": make_init_data(telegram_id)}
        )
        assert after.status_code == 200
        assert (await client.get(f"{API}/me", headers=bearer(after))).json()["roles"] == ["manager"]
        assert (await client.get(f"{API}/me", headers=headers)).json()["telegram_linked"] is True

        # Shu Telegram boshqa shaxsga ulanmaydi.
        _, other_email = await add_staff(company, ["manager"], name="Ikkinchi")
        other = await login_staff(client, other_email)
        other_link = (await client.post(f"{API}/me/telegram-link", headers=other)).json()
        await client.post(
            f"{API}/webhooks/staff-bot",
            json=_start(telegram_id, f"/start {other_link['start_parameter']}", 2),
            headers=_secret(),
        )
        assert (await client.get(f"{API}/me", headers=other)).json()["telegram_linked"] is False

        # Buzilgan havola.
        await client.post(
            f"{API}/webhooks/staff-bot",
            json=_start(telegram_id + 1, "/start link_" + "0" * 50, 3),
            headers=_secret(),
        )

    texts = [json.loads(r.content)["text"] for r in fake_http.sent("/sendMessage")]
    assert any("Email Menejer" in t for t in texts)
    assert any("boshqa foydalanuvchiga ulangan" in t for t in texts)
    assert any("muddati o'tgan" in t for t in texts)


def _contact(
    telegram_id: int, phone: str, owner_id: int | None = None, update_id: int = 1
) -> dict[str, Any]:
    """ "Raqamni yuborish" tugmasi: Telegram kontaktni (raqam + kimniki) yuboradi."""
    return {
        "update_id": update_id,
        "message": {
            "message_id": update_id,
            "chat": {"id": telegram_id, "type": "private"},
            "from": {"id": telegram_id, "language_code": "uz"},
            "contact": {
                "phone_number": phone,
                "first_name": "Sinov",
                "user_id": telegram_id if owner_id is None else owner_id,
            },
        },
    }


async def test_staff_links_telegram_by_sharing_own_phone(
    client_factory: Any, fake_http: FakeHttp
) -> None:
    company = await make_company()
    phone = f"+99890{uuid4().int % 10**7:07d}"
    telegram_id = uuid4().int % 10**12 + 10**6
    stranger = telegram_id + 7

    async with client_factory() as client:
        headers, _ = await login_owner(client, company)
        added = await client.post(
            f"{API}/members",
            headers=headers,
            json={"display_name": "Raqamli Menejer", "phone": phone, "roles": ["manager"]},
        )
        assert added.status_code == 201, added.text

        async def send(update: dict[str, Any]) -> None:
            response = await client.post(
                f"{API}/webhooks/staff-bot", json=update, headers=_secret()
            )
            assert response.status_code == 200

        # Ulanmagan odamga /start — "Raqamni yuborish" tugmasi
        await send(_start(telegram_id, "/start"))
        first = json.loads(fake_http.sent("/sendMessage")[-1].content)
        assert first["reply_markup"]["keyboard"][0][0]["request_contact"] is True

        # Birovning kontaktini ulashib, uning hisobiga kirib bo'lmaydi
        await send(_contact(stranger, phone, owner_id=telegram_id, update_id=2))
        # Ro'yxatda yo'q raqam
        await send(_contact(stranger, "+998901110000", update_id=3))
        denied = await client.post(
            f"{API}/auth/telegram", json={"init_data": make_init_data(stranger)}
        )
        assert denied.status_code in (401, 403, 404)

        # O'z raqami (Telegram "+"siz yuboradi) — ulanadi va Mini App'ga kiradi
        await send(_contact(telegram_id, phone.lstrip("+"), update_id=4))
        linked = await client.post(
            f"{API}/auth/telegram", json={"init_data": make_init_data(telegram_id)}
        )
        assert linked.status_code == 200, linked.text
        me = (await client.get(f"{API}/me", headers=bearer(linked))).json()
        assert me["roles"] == ["manager"]

        # Qayta yuborsa ham zarari yo'q; boshqa Telegram shu raqam bilan hisobni egallay olmaydi
        await send(_contact(telegram_id, phone, update_id=5))
        await send(_contact(stranger, phone, update_id=6))
        still = await client.post(
            f"{API}/auth/telegram", json={"init_data": make_init_data(stranger)}
        )
        assert still.status_code in (401, 403, 404)

    replies = [json.loads(r.content) for r in fake_http.sent("/sendMessage")]
    texts = [r["text"] for r in replies]
    assert any("o'zingizning raqamingizni" in t for t in texts)
    assert any("ro'yxatida topilmadi" in t for t in texts)
    assert any("Telegram hisobingiz ulandi" in t for t in texts)
    assert any("Raqamli Menejer" in t for t in texts)
    assert any("boshqa Telegram ulangan" in t for t in texts)
    done = next(r for r in replies if "hisobingiz ulandi" in r["text"])
    assert done["reply_markup"] == {"remove_keyboard": True}
