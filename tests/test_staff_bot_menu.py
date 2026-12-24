"""Xodimlar boti: Mini App menyu tugmasi, buyruqlar ro'yxati, /start va /app javoblari, `bot-setup`."""

from __future__ import annotations

import json
from uuid import uuid4

import httpx
import pytest

from platform_connectors import telegram
from platform_core import cli
from platform_core.config import get_settings
from platform_core.services import platform_settings, staff_bot
from tests.conftest import FakeHttp
from tests.helpers import add_staff, make_company

TMA = "https://tma.example.uz"
HOOK = "https://api.example.uz/api/v1/webhooks/staff-bot"


def _body(request: httpx.Request) -> dict[str, object]:
    data: dict[str, object] = json.loads(request.content)
    return data


async def test_configure_sets_webhook_menu_button_and_commands(fake_http: FakeHttp) -> None:
    bot = telegram.TelegramBot("123456:" + "a" * 35)
    setup = await telegram.configure_staff_bot(
        bot, webhook_url=HOOK, secret_token="s3cret", tma_url=TMA
    )
    assert setup == telegram.StaffBotSetup(
        webhook="set", menu_button="set", commands="set", profile="set"
    )

    webhook = _body(fake_http.sent("/setWebhook")[-1])
    assert webhook["url"] == HOOK

    menu = _body(fake_http.sent("/setChatMenuButton")[-1])
    assert menu == {
        "menu_button": {"type": "web_app", "text": "Ilovani ochish", "web_app": {"url": TMA}}
    }

    commands = [_body(r) for r in fake_http.sent("/setMyCommands")]
    # standart ro'yxat + uz, ru, en
    assert [c.get("language_code") for c in commands] == [None, "uz", "ru", "en", "zh"]
    for payload in commands:
        names = [item["command"] for item in payload["commands"]]  # type: ignore[union-attr]
        assert names == ["start", "app", "tasks"]
        assert all(item["description"] for item in payload["commands"])  # type: ignore[union-attr]
    ru = next(c for c in commands if c.get("language_code") == "ru")
    assert {"command": "app", "description": "Открыть приложение"} in ru["commands"]  # type: ignore[operator]

    # Profil: "xodimlar uchun, mijozlar uchun emas" — mijozlar boti bilan chalkashmasin
    descriptions = [_body(r) for r in fake_http.sent("/setMyDescription")]
    shorts = [_body(r) for r in fake_http.sent("/setMyShortDescription")]
    assert [d.get("language_code") for d in descriptions] == [None, "uz", "ru", "en", "zh"]
    assert len(shorts) == 5
    assert "Mijozlar uchun emas" in str(descriptions[0]["description"])
    assert all(len(str(s["short_description"])) <= 120 for s in shorts)


async def test_menu_and_commands_failure_does_not_break_webhook(fake_http: FakeHttp) -> None:
    rejected = httpx.Response(400, json={"ok": False, "error_code": 400})
    fake_http.on("/setChatMenuButton", lambda _req: rejected)
    fake_http.on("/setMyCommands", lambda _req: rejected)
    setup = await telegram.configure_staff_bot(
        telegram.TelegramBot("123456:" + "b" * 35),
        webhook_url=HOOK,
        secret_token="s3cret",
        tma_url=TMA,
    )
    assert setup == telegram.StaffBotSetup(
        webhook="set", menu_button="failed", commands="failed", profile="set"
    )
    assert fake_http.sent("/setWebhook")


@pytest.mark.parametrize("tma_url", [None, "", "http://tma.example.uz", "https://"])
async def test_menu_button_needs_https_mini_app_url(
    fake_http: FakeHttp, tma_url: str | None
) -> None:
    setup = await telegram.configure_staff_bot(
        telegram.TelegramBot("123456:" + "c" * 35),
        webhook_url=None,
        secret_token="s3cret",
        tma_url=tma_url,
    )
    assert (setup.webhook, setup.menu_button, setup.commands) == ("skipped", "skipped", "set")
    assert not fake_http.sent("/setChatMenuButton")
    assert not fake_http.sent("/setWebhook")


def _message(telegram_id: int, text: str) -> dict[str, object]:
    return {
        "update_id": 1,
        "message": {
            "message_id": 1,
            "chat": {"id": telegram_id, "type": "private"},
            "from": {"id": telegram_id},
            "text": text,
        },
    }


async def test_start_and_app_reply_with_mini_app_button() -> None:
    company = await make_company()
    telegram_id = uuid4().int % 10**12 + 10**6
    await add_staff(company, ["manager"], telegram_id=telegram_id, name="Menyu Sinov")

    start = await staff_bot.handle_update(_message(telegram_id, "/start"), tma_url=TMA)
    assert len(start) == 1
    assert "Menyu Sinov" in start[0].text
    assert start[0].buttons == [[staff_bot.BotButton("Ilovani ochish", web_app_url=TMA)]]

    app = await staff_bot.handle_update(
        _message(telegram_id, "/app@aydalel_staff_bot"), tma_url=TMA
    )
    assert len(app) == 1
    assert app[0].text == "Ilovani ochish uchun tugmani bosing:"
    assert app[0].buttons == [[staff_bot.BotButton("Ilovani ochish", web_app_url=TMA)]]

    # Mini App manzili sozlanmagan — /app oddiy salomlashuvga qaytadi (bo'sh tugma yo'q)
    plain = await staff_bot.handle_update(_message(telegram_id, "/app"))
    assert plain[0].buttons == []
    assert "Menyu Sinov" in plain[0].text


async def test_cli_bot_setup_reinstalls_everything(
    fake_http: FakeHttp, monkeypatch: pytest.MonkeyPatch
) -> None:
    platform_settings.invalidate()
    token = await platform_settings.get("staff_bot_token")
    assert token, "testlarda STAFF_BOT_TOKEN .env'da bo'lishi kerak"
    monkeypatch.setattr(get_settings(), "public_api_url", "https://api.example.uz/")
    monkeypatch.setattr(get_settings(), "tma_url", TMA)

    report, code = await cli._bot_setup()
    assert code == 0, report
    assert "webhook: set" in report
    assert "menyu tugmasi (Mini App): set" in report
    assert "profil tavsifi (xodimlar uchun): set" in report
    assert token not in report
    assert _body(fake_http.sent("/setWebhook")[-1])["url"] == HOOK
    assert fake_http.sent("/setChatMenuButton")
    assert len(fake_http.sent("/setMyCommands")) == 5

    # Telegram webhookni rad etsa — xato kodi bilan tugaydi (CI/deploy skripti sezadi)
    fake_http.on("/setWebhook", lambda _req: httpx.Response(400, json={"ok": False}))
    report, code = await cli._bot_setup()
    assert code == 1
    assert "webhook: failed" in report


async def test_cli_bot_setup_without_public_url_fails_softly(
    fake_http: FakeHttp, monkeypatch: pytest.MonkeyPatch
) -> None:
    platform_settings.invalidate()
    monkeypatch.setattr(get_settings(), "public_api_url", "")
    monkeypatch.setattr(get_settings(), "tma_url", TMA)
    report, code = await cli._bot_setup()
    assert code == 1
    assert "PUBLIC_API_URL" in report
    assert not fake_http.sent("/setWebhook")
    # menyu tugmasi va buyruqlar baribir o'rnatiladi
    assert fake_http.sent("/setChatMenuButton")
