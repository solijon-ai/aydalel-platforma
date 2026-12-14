"""Xavfsizlikni kuchaytirish: parol terish qulfi (hisob + IP), 2FA sozlash/o'chirishni egallab
olishdan himoya, ommaviy o'qish nazorati, AI limitlari va byudjeti, ixtiyoriy Sentry."""

from __future__ import annotations

import json
import sys
import types
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_connectors import llm
from platform_core.config import get_settings
from platform_core.context import RequestContext, set_request_context
from platform_core.db.session import db_context
from platform_core.errors import RateLimited
from platform_core.models.crm import Notification
from platform_core.schemas.ai import LlmResult
from platform_core.security import totp
from platform_core.security.ratelimit import MemoryRateLimiter
from platform_core.services import ai_budget, outbox, read_guard
from platform_core.services import auth as auth_service
from tests.conftest import ClientFactory, FakeHttp
from tests.helpers import (
    API,
    PASSWORD,
    add_staff,
    audit_actions,
    bearer,
    login,
    login_owner,
    login_staff,
    make_company,
    outbox_events,
)


def error_code(response: httpx.Response) -> str:
    return str(response.json()["error"]["code"])


def _set(monkeypatch: pytest.MonkeyPatch, **values: Any) -> None:
    """Sozlamani test ichida o'zgartirish (monkeypatch test oxirida tiklaydi)."""
    for key, value in values.items():
        monkeypatch.setattr(get_settings(), key, value)


@pytest.fixture
def from_ip() -> Iterator[Any]:
    def use(ip: str) -> None:
        set_request_context(RequestContext(ip=ip, user_agent="pytest"))

    yield use
    set_request_context(RequestContext())


async def _attempt(email: str, password: str) -> str:
    try:
        await auth_service.login_with_password(email, password)
    except RateLimited as exc:
        return exc.code
    except Exception as exc:
        return getattr(exc, "code", type(exc).__name__)
    return "ok"


# --- 1. Parol terish: qulf (hisob + IP), egasini boshqa IP'dan bloklab bo'lmaydi ---


async def test_attacker_ip_lockout_does_not_lock_real_user(from_ip: Any) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    limit = get_settings().login_max_failures

    from_ip("203.0.113.7")  # hujumchi
    for _ in range(limit):
        assert await _attempt(email, "notogri-parol-123") == "auth.invalid_credentials"
    assert await _attempt(email, PASSWORD) == "auth.locked"  # hujumchi IP'si qulflangan

    from_ip("198.51.100.20")  # haqiqiy foydalanuvchi boshqa IP'dan
    assert await _attempt(email, PASSWORD) == "ok"

    # "5+ noto'g'ri parol → egaga ogohlantirish" qoidasi saqlangan (bir marta).
    events = await outbox_events(company.tenant_id, "security.bruteforce_suspected")
    assert [e.payload["ip"] for e in events] == ["203.0.113.7"]


async def test_account_wide_threshold_backs_off_only_untrusted_ips(
    from_ip: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _set(monkeypatch, login_max_failures=5, login_account_max_failures=8)
    company = await make_company()
    _, email = await add_staff(company, ["manager"])

    from_ip("192.0.2.10")  # foydalanuvchi odatiy IP'si (ishonchli bo'ladi)
    assert await _attempt(email, PASSWORD) == "ok"

    for ip in ("203.0.113.1", "203.0.113.2"):  # tarqatilgan hujum: har IP chegaradan past
        from_ip(ip)
        for _ in range(4):
            assert await _attempt(email, "notogri-parol-123") == "auth.invalid_credentials"

    from_ip("203.0.113.3")  # yangi (ishonchsiz) IP: qisqa kutish
    assert await _attempt(email, PASSWORD) == "auth.locked"
    from_ip("192.0.2.10")  # ishonchli IP: kira oladi
    assert await _attempt(email, PASSWORD) == "ok"

    events = await outbox_events(company.tenant_id, "security.bruteforce_suspected")
    assert [e.payload.get("scope") for e in events] == ["account"]


async def test_account_wide_backoff_expires(from_ip: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    _set(monkeypatch, login_account_max_failures=3, login_account_backoff_seconds=0)
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    for ip in ("203.0.113.11", "203.0.113.12", "203.0.113.13"):
        from_ip(ip)
        await _attempt(email, "notogri-parol-123")
    from_ip("203.0.113.14")
    assert await _attempt(email, PASSWORD) == "ok"


# --- 2. 2FA: qayta tasdiqlash, muddat, o'chirish, xabarnoma ---


def _secret(response: httpx.Response) -> str:
    return parse_qs(urlparse(response.json()["otpauth_uri"]).query)["secret"][0]


async def test_mfa_setup_requires_reauthentication(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    company = await make_company()
    headers = bearer(await login(client, company.owner_email))
    _set(monkeypatch, mfa_fresh_login_minutes=-1)  # sessiya "eski"

    stale = await client.post(f"{API}/auth/2fa/setup", headers=headers)
    assert stale.status_code == 403 and error_code(stale) == "auth.reauth_required"

    wrong = await client.post(
        f"{API}/auth/2fa/setup", headers=headers, json={"current_password": "notogri-parol"}
    )
    assert wrong.status_code == 422 and error_code(wrong) == "auth.invalid_credentials"

    ok = await client.post(
        f"{API}/auth/2fa/setup", headers=headers, json={"current_password": PASSWORD}
    )
    assert ok.status_code == 200, ok.text
    assert await audit_actions(company.tenant_id, "auth.mfa_setup_started")


async def test_reauth_password_guessing_is_throttled(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    company = await make_company()
    headers = bearer(await login(client, company.owner_email))
    for _ in range(get_settings().login_max_failures):
        r = await client.post(
            f"{API}/auth/2fa/setup", headers=headers, json={"current_password": "yomon-parol"}
        )
        assert r.status_code == 422
    locked = await client.post(
        f"{API}/auth/2fa/setup", headers=headers, json={"current_password": PASSWORD}
    )
    assert locked.status_code == 429 and error_code(locked) == "auth.locked"


async def test_pending_mfa_secret_expires(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    company = await make_company()
    headers = bearer(await login(client, company.owner_email))
    setup = await client.post(f"{API}/auth/2fa/setup", headers=headers)
    assert setup.status_code == 200
    _set(monkeypatch, mfa_pending_ttl_minutes=-1)
    expired = await client.post(
        f"{API}/auth/2fa/enable",
        headers=headers,
        json={"code": totp.current_code(_secret(setup))},
    )
    assert expired.status_code == 409 and error_code(expired) == "auth.mfa_setup_expired"


async def test_mfa_enable_and_disable_notify_owner_and_subject(
    client: httpx.AsyncClient, fake_http: FakeHttp, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    member, email = await add_staff(company, ["manager"])  # 2FA majburiy emas
    headers = await login_staff(client, email)
    setup = await client.post(f"{API}/auth/2fa/setup", headers=headers)
    secret = _secret(setup)
    enabled = await client.post(
        f"{API}/auth/2fa/enable", headers=headers, json={"code": totp.current_code(secret)}
    )
    assert enabled.status_code == 204, enabled.text

    wrong = await client.post(f"{API}/auth/2fa/disable", headers=headers, json={"code": "000000"})
    assert wrong.status_code == 422 and error_code(wrong) == "auth.mfa_invalid"
    disabled = await client.post(
        f"{API}/auth/2fa/disable", headers=headers, json={"code": totp.current_code(secret)}
    )
    assert disabled.status_code == 204, disabled.text

    assert await audit_actions(company.tenant_id, "auth.mfa_enabled")
    assert await audit_actions(company.tenant_id, "auth.mfa_disabled")
    events = await outbox_events(company.tenant_id)
    kinds = [e.event_type for e in events]
    assert "security.mfa_enabled" in kinds and "security.mfa_disabled" in kinds

    await outbox.relay_all(worker_engine)
    async with db_context(tenant_id=company.tenant_id) as session:
        notified = (
            await session.scalars(
                select(Notification.membership_id).where(
                    Notification.kind == "security.mfa_disabled"
                )
            )
        ).all()
    assert set(notified) == {company.owner_membership_id, member.id}


async def test_mfa_cannot_be_disabled_for_roles_requiring_it(client: httpx.AsyncClient) -> None:
    company = await make_company()
    headers, secret = await login_owner(client, company)
    response = await client.post(
        f"{API}/auth/2fa/disable",
        headers=headers,
        json={"code": totp.current_code(secret), "current_password": PASSWORD},
    )
    assert response.status_code == 409 and error_code(response) == "auth.mfa_required_by_role"


# --- 3. Ommaviy o'qish ---


async def test_bulk_reading_alerts_owner_then_blocks(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    _set(monkeypatch, bulk_read_alert_rows=3, bulk_read_block_rows=5, bulk_read_night_alert_rows=0)
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    headers = await login_staff(client, email)  # members.read: own → 1 qator

    for _ in range(5):
        assert (await client.get(f"{API}/members", headers=headers)).status_code == 200
    blocked = await client.get(f"{API}/members", headers=headers)
    assert blocked.status_code == 429 and error_code(blocked) == "security.bulk_read_blocked"

    # Ogohlantirish oynada bir marta, audit 429 bo'lsa ham saqlanadi.
    assert len(await audit_actions(company.tenant_id, "security.bulk_read")) == 1
    events = await outbox_events(company.tenant_id, "security.bulk_read")
    assert len(events) == 1 and events[0].payload["rows"] >= 3


async def test_owner_is_not_blocked_but_audited(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    _set(monkeypatch, bulk_read_alert_rows=1, bulk_read_block_rows=1, bulk_read_night_alert_rows=0)
    company = await make_company()
    await add_staff(company, ["manager"])
    headers, _ = await login_owner(client, company)
    for _ in range(3):
        assert (await client.get(f"{API}/members", headers=headers)).status_code == 200
    assert len(await audit_actions(company.tenant_id, "security.bulk_read")) == 1


async def test_night_mass_viewing_is_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    _set(monkeypatch, bulk_read_alert_rows=0, bulk_read_block_rows=0, bulk_read_night_alert_rows=2)
    company = await make_company()

    async def always_night(_principal: Any) -> bool:
        return True

    monkeypatch.setattr(read_guard, "_night_now", always_night)
    from tests.helpers import owner_principal

    principal = await owner_principal(company)
    limiter = MemoryRateLimiter()
    await read_guard.track_rows_read(limiter, principal, 1, path="/x")
    await read_guard.track_rows_read(limiter, principal, 1, path="/x")
    await read_guard.track_rows_read(limiter, principal, 5, path="/x")
    assert len(await outbox_events(company.tenant_id, "security.night_bulk_read")) == 1


def test_night_window_in_tenant_timezone() -> None:
    # 18:30 UTC = 23:30 Toshkent (tun), 10:00 UTC = 15:00 (kun).
    assert read_guard.is_night(datetime(2026, 1, 1, 18, 30, tzinfo=UTC), "Asia/Tashkent", 22, 6)
    assert not read_guard.is_night(datetime(2026, 1, 1, 10, 0, tzinfo=UTC), "Asia/Tashkent", 22, 6)
    assert read_guard.is_night(datetime(2026, 1, 1, 0, 30, tzinfo=UTC), "Asia/Tashkent", 22, 6)


async def test_page_size_is_capped(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    company = await make_company()
    await add_staff(company, ["manager"])
    headers, _ = await login_owner(client, company)
    too_big = await client.get(f"{API}/contacts", headers=headers, params={"limit": 1000})
    assert too_big.status_code == 422
    _set(monkeypatch, list_max_page_size=1)
    page = await client.get(f"{API}/members", headers=headers, params={"limit": 200})
    assert page.status_code == 200
    assert len(page.json()["items"]) == 1 and page.json()["next_cursor"]


async def test_sliding_window_counter() -> None:
    limiter = MemoryRateLimiter()
    assert await limiter.add("k", 5, window_seconds=3600) >= 5
    assert await limiter.add("k", 5, window_seconds=3600) >= 10
    assert await limiter.add("other", 1, window_seconds=3600) == 1


# --- 4. AI limitlari va kunlik byudjet ---


class _FakeLlm:
    def __init__(self) -> None:
        self.calls = 0

    async def __call__(self, *, system: str, user: str, schema: Any, effort: str) -> LlmResult:
        self.calls += 1
        return LlmResult(json.dumps({}), {}, False, "end_turn", "claude-opus-5-5", 100, 50, 10)


@pytest.fixture
def fake_llm() -> Iterator[_FakeLlm]:
    fake = _FakeLlm()
    llm.set_backend(fake)
    yield fake
    llm.set_backend(None)


async def test_ai_ask_is_rate_limited_per_user(
    client: httpx.AsyncClient, fake_llm: _FakeLlm, monkeypatch: pytest.MonkeyPatch
) -> None:
    _set(monkeypatch, ai_rate_limit_per_user_per_minute=2)
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    headers = await login_staff(client, email)
    body = {"question": "Bugungi vazifalarim?"}
    for _ in range(2):
        assert (await client.post(f"{API}/ai/ask", headers=headers, json=body)).status_code == 200
    limited = await client.post(f"{API}/ai/ask", headers=headers, json=body)
    assert limited.status_code == 429 and error_code(limited) == "ai.rate_limited"
    assert fake_llm.calls == 2

    # Boshqa xodim o'z limitiga ega.
    _, other = await add_staff(company, ["manager"])
    other_headers = await login_staff(client, other)
    assert (await client.post(f"{API}/ai/ask", headers=other_headers, json=body)).status_code == 200


async def test_ai_ask_is_rate_limited_per_tenant(
    client: httpx.AsyncClient, fake_llm: _FakeLlm, monkeypatch: pytest.MonkeyPatch
) -> None:
    _set(monkeypatch, ai_rate_limit_per_tenant_per_minute=1)
    company = await make_company()
    body = {"question": "Bugungi vazifalarim?"}
    codes = []
    for _ in range(2):
        _, email = await add_staff(company, ["manager"])
        headers = await login_staff(client, email)
        codes.append((await client.post(f"{API}/ai/ask", headers=headers, json=body)).status_code)
    assert codes == [200, 429]


async def test_daily_ai_budget_blocks_api_and_workers(
    client: httpx.AsyncClient, fake_llm: _FakeLlm, monkeypatch: pytest.MonkeyPatch
) -> None:
    _set(monkeypatch, ai_daily_calls_per_tenant=1)
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    headers = await login_staff(client, email)
    body = {"question": "Bugungi vazifalarim?"}
    assert (await client.post(f"{API}/ai/ask", headers=headers, json=body)).status_code == 200
    over = await client.post(f"{API}/ai/ask", headers=headers, json=body)
    assert over.status_code == 429 and error_code(over) == "ai.budget_exceeded"

    from platform_workers import handlers

    async with db_context(tenant_id=company.tenant_id) as session:
        usage = await ai_budget.usage_today(session, company.tenant_id)
        assert usage.calls == 1 and usage.tokens == 150 and usage.exceeded
        result = await handlers._complete(
            session, company.tenant_id, system="s", user="u", schema={}, effort="low"
        )
    assert result is None and fake_llm.calls == 1


def test_tenant_can_only_lower_ai_budget() -> None:
    assert ai_budget._limit(100, 10) == 10
    assert ai_budget._limit(100, 1000) == 100
    assert ai_budget._limit(100, None) == 100
    assert ai_budget._limit(0, 50) == 50


# --- 5. Sentry (ixtiyoriy) ---


def test_sentry_is_noop_without_dsn_or_sdk(monkeypatch: pytest.MonkeyPatch) -> None:
    from platform_core import observability

    _set(monkeypatch, sentry_dsn=SecretStr(""))
    assert observability.init_sentry("api") is False
    _set(monkeypatch, sentry_dsn=SecretStr("https://k@sentry.example.test/1"))
    monkeypatch.setitem(sys.modules, "sentry_sdk", None)  # o'rnatilmagan
    assert observability.init_sentry("api") is False


def test_sentry_init_scrubs_personal_data(monkeypatch: pytest.MonkeyPatch) -> None:
    from platform_core import observability

    captured: dict[str, Any] = {}
    fake = types.ModuleType("sentry_sdk")
    fake.init = lambda **kwargs: captured.update(kwargs)  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "sentry_sdk", fake)
    _set(monkeypatch, sentry_dsn=SecretStr("https://k@sentry.example.test/1"))

    assert observability.init_sentry("workers") is True
    assert captured["send_default_pii"] is False
    event = {
        "message": "Mijoz +998 90 123 45 67 va ali@example.uz yozdi, 2026-12-05 10:00",
        "request": {"url": "https://api/x?phone=998901234567", "data": {"p": 1}, "headers": {}},
        "user": {"id": "m1", "email": "ali@example.uz", "ip_address": "1.2.3.4"},
        "extra": {"token": "sir", "note": "tel 998901234567"},
        "exception": {"values": [{"stacktrace": {"frames": [{"vars": {"password": "x"}}]}}]},
    }
    out = captured["before_send"](event, None)
    text = json.dumps(out)
    assert "123 45 67" not in text and "ali@example.uz" not in text
    assert "998901234567" not in text and "sir" not in out["extra"]["token"]
    assert "2026-12-05 10:00" in out["message"]
    assert "data" not in out["request"] and "headers" not in out["request"]
    assert out["user"] == {"id": "m1"}
    assert out["exception"]["values"][0]["stacktrace"]["frames"][0]["vars"]["password"] == "***"


# --- Kalitlarni tasdiqlash, bir martalik 2FA kodi, yangi kirish talabi ---


async def test_totp_code_is_accepted_only_once(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    """Yelkadan ko'rilgan yoki ushlab qolingan kod bilan ikkinchi marta kirib bo'lmaydi."""
    company = await make_company()
    _, secret = await login_owner(client, company)
    code = totp.current_code(secret)
    async with client_factory() as first:
        assert (await login(first, company.owner_email, totp_code=code)).status_code == 200
    async with client_factory() as second:
        replay = await login(second, company.owner_email, totp_code=code)
        assert (replay.status_code, error_code(replay)) == (401, "auth.mfa_invalid")


async def test_telegram_login_proves_the_telegram_id(client: httpx.AsyncClient) -> None:
    """Admin yozgan Telegram ID egasi kirmaguncha tasdiqlanmagan: boshqa kompaniya bu shaxsni
    biriktira olmaydi. Telegram orqali kirgach — biriktiradi."""
    from platform_core.errors import Conflict
    from tests.test_security_units import make_init_data

    first, second = await make_company(), await make_company()
    telegram_id = 800_000_000_000 + uuid4().int % 10**9
    await add_staff(first, ["manager"], telegram_id=telegram_id)
    with pytest.raises(Conflict) as err:
        await add_staff(second, ["manager"], telegram_id=telegram_id)
    assert err.value.code == "members.identity_unverified"

    signed_in = await client.post(
        f"{API}/auth/telegram", json={"init_data": make_init_data(telegram_id)}
    )
    assert signed_in.status_code == 200, signed_in.text
    await add_staff(second, ["manager"], telegram_id=telegram_id)


async def test_first_password_and_telegram_relink_need_fresh_login(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """O'g'irlangan qisqa token bilan Telegram'li hisobga doimiy parol qo'yib yoki boshqa
    Telegram ulab bo'lmaydi. Telegram orqali kirgan shaxsning o'zi qo'ygan parol — umumiy."""
    from tests.test_security_units import make_init_data

    company = await make_company()
    telegram_id = 810_000_000_000 + uuid4().int % 10**9
    await add_staff(company, ["manager"], telegram_id=telegram_id, password=None)
    headers = bearer(
        await client.post(f"{API}/auth/telegram", json={"init_data": make_init_data(telegram_id)})
    )
    new_password = "Ozim-qoygan-parol-77"
    # Profil "parol o'rnatish" formasini ko'rsatadi (hozirgi parol so'ralmaydi)
    assert (await client.get(f"{API}/me", headers=headers)).json()["has_password"] is False

    _set(monkeypatch, mfa_fresh_login_minutes=-1)  # sessiya "eski"
    stale = await client.put(
        f"{API}/me/password", headers=headers, json={"new_password": new_password}
    )
    assert (stale.status_code, error_code(stale)) == (403, "auth.reauth_required")
    relink = await client.post(f"{API}/me/telegram-link", headers=headers)
    assert (relink.status_code, error_code(relink)) == (403, "auth.reauth_required")

    monkeypatch.undo()
    fresh = await client.put(
        f"{API}/me/password", headers=headers, json={"new_password": new_password}
    )
    assert fresh.status_code == 204, fresh.text
    assert (await client.get(f"{API}/me", headers=headers)).json()["has_password"] is True
    async with db_context(login_lookup=f"tg:{telegram_id}") as session:
        from platform_core.models import Account

        account = await session.scalar(select(Account).where(Account.telegram_id == telegram_id))
        assert account is not None
        assert account.password_origin == "proven"
