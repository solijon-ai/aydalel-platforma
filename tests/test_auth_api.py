"""Kirish, sessiyalar va 2FA (CLAUDE.md 4.2)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text

from platform_core.config import get_settings
from platform_core.db.session import db_context
from platform_core.security import totp
from tests.conftest import ClientFactory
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
    prove_identity,
    unique_email,
)
from tests.test_security_units import make_init_data

ORIGIN = {"Origin": "http://testserver"}


def error_code(response: httpx.Response) -> str:
    return str(response.json()["error"]["code"])


def get_refresh_cookie(client: httpx.AsyncClient) -> str:
    return next(c.value for c in client.cookies.jar if c.name == "refresh_token" and c.value)


def set_refresh_cookie(client: httpx.AsyncClient, value: str) -> None:
    """Mijozdagi refresh tokenni almashtiradi (o'g'irlangan yoki eski tokenni taqlid qilish)."""
    client.cookies.clear()
    client.cookies.set("refresh_token", value)


# --- Parol bilan kirish ---


async def test_password_login_issues_tokens(client: httpx.AsyncClient) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])

    response = await login(client, email)
    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["mfa_setup_required"] is False
    assert body["tenant_id"] == str(company.tenant_id)

    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and "path=/api/v1/auth" in cookie
    assert "refresh_token" not in response.text  # refresh token faqat cookie'da

    me = await client.get(f"{API}/me", headers=bearer(response))
    assert me.status_code == 200
    assert me.json()["roles"] == ["manager"]
    assert me.json()["tenant"]["id"] == str(company.tenant_id)
    assert [a.new_values for a in await audit_actions(company.tenant_id, "auth.login")][-1] == {
        "method": "email",
        "new_device": False,
    }


async def test_wrong_password_and_unknown_login_look_the_same(client: httpx.AsyncClient) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    wrong = await login(client, email, password="notogri-parol-123")
    unknown = await login(client, unique_email("nobody"))
    malformed = await login(client, "bu-login-emas")
    for response in (wrong, unknown, malformed):
        assert response.status_code == 401
        assert error_code(response) == "auth.invalid_credentials"
    assert wrong.json() == unknown.json()


async def test_account_is_locked_after_repeated_failures(client: httpx.AsyncClient) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    limit = get_settings().login_max_failures

    for _ in range(limit):
        assert (await login(client, email, password="notogri-parol-123")).status_code == 401
    locked = await login(client, email)  # endi to'g'ri parol ham o'tmaydi
    assert locked.status_code == 429
    assert error_code(locked) == "auth.locked"

    # Egaga ogohlantirish uchun hodisa aynan bir marta chiqadi.
    events = await outbox_events(company.tenant_id, "security.bruteforce_suspected")
    assert len(events) == 1
    assert events[0].payload["ip"] == "127.0.0.1"


async def test_successful_login_resets_failure_counter(client: httpx.AsyncClient) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    for _ in range(get_settings().login_max_failures - 1):
        await login(client, email, password="notogri-parol-123")
    assert (await login(client, email)).status_code == 200
    assert (await login(client, email, password="notogri-parol-123")).status_code == 401
    assert (await login(client, email)).status_code == 200


async def test_requests_without_valid_token_are_rejected(client: httpx.AsyncClient) -> None:
    for headers in ({}, {"Authorization": "Bearer yaroqsiz"}, {"Authorization": "Basic abc"}):
        response = await client.get(f"{API}/me", headers=headers)
        assert response.status_code == 401
        assert error_code(response) == "auth.unauthorized"


async def test_error_messages_follow_accept_language(client: httpx.AsyncClient) -> None:
    messages = {}
    for lang in ("uz", "ru", "en"):
        response = await client.get(f"{API}/me", headers={"Accept-Language": lang})
        messages[lang] = response.json()["error"]["message"]
    assert len(set(messages.values())) == 3
    assert messages["en"] == "Sign in first."


# --- 2FA ---


async def test_owner_must_enable_2fa_before_doing_anything(client: httpx.AsyncClient) -> None:
    company = await make_company()
    response = await login(client, company.owner_email)
    assert response.json()["mfa_setup_required"] is True
    headers = bearer(response)

    blocked = await client.get(f"{API}/tenant", headers=headers)
    assert blocked.status_code == 403
    assert error_code(blocked) == "auth.mfa_setup_required"
    me = await client.get(f"{API}/me", headers=headers)
    assert me.json()["mfa_setup_required"] is True
    assert me.json()["permissions"] == {}

    too_early = await client.post(
        f"{API}/auth/2fa/enable", headers=headers, json={"code": "123456"}
    )
    assert error_code(too_early) == "auth.mfa_not_started"


async def test_wrong_code_while_enabling_2fa_keeps_the_session(client: httpx.AsyncClient) -> None:
    """Noto'g'ri kod 401 emas: aks holda panel foydalanuvchini QR ekranidan chiqarib yuboradi."""
    company = await make_company()
    headers = bearer(await login(client, company.owner_email))
    setup = await client.post(f"{API}/auth/2fa/setup", headers=headers)
    secret = parse_qs(urlparse(setup.json()["otpauth_uri"]).query)["secret"][0]

    wrong = await client.post(f"{API}/auth/2fa/enable", headers=headers, json={"code": "000000"})
    assert (wrong.status_code, error_code(wrong)) == (422, "auth.mfa_invalid")

    # Sessiya va kalit o'zgarmagan: o'sha QR bilan to'g'ri kod qabul qilinadi.
    right = await client.post(
        f"{API}/auth/2fa/enable", headers=headers, json={"code": totp.current_code(secret)}
    )
    assert right.status_code == 204, right.text


async def test_2fa_setup_then_login_requires_code(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    company = await make_company()
    headers, secret = await login_owner(client, company)

    # Joriy sessiya to'liq huquqli bo'ldi.
    assert (await client.get(f"{API}/tenant", headers=headers)).status_code == 200
    assert "tenant.manage" in (await client.get(f"{API}/me", headers=headers)).json()["permissions"]
    assert len(await audit_actions(company.tenant_id, "auth.mfa_enabled")) == 1

    # Sir bazada ochiq saqlanmaydi.
    async with db_context(account_id=company.owner_account_id) as session:
        stored = (await session.execute(text("SELECT totp_secret_enc FROM accounts"))).scalar_one()
    assert secret not in stored

    async with client_factory() as other:
        no_code = await login(other, company.owner_email)
        assert (no_code.status_code, error_code(no_code)) == (401, "auth.mfa_required")
        bad_code = await login(other, company.owner_email, totp_code="000 000")
        assert (bad_code.status_code, error_code(bad_code)) == (401, "auth.mfa_invalid")
        good = await login(other, company.owner_email, totp_code=totp.current_code(secret))
        assert good.status_code == 200
        assert good.json()["mfa_setup_required"] is False

    again = await client.post(f"{API}/auth/2fa/setup", headers=headers)
    assert error_code(again) == "auth.mfa_already_enabled"


async def test_wrong_2fa_codes_lock_the_account(client: httpx.AsyncClient) -> None:
    company = await make_company()
    await login_owner(client, company)
    for _ in range(get_settings().login_max_failures):
        assert error_code(await login(client, company.owner_email, totp_code="000000")) in {
            "auth.mfa_invalid",
            "auth.locked",
        }
    assert error_code(await login(client, company.owner_email, totp_code="000000")) == "auth.locked"


async def test_role_requiring_2fa_takes_effect_on_existing_session(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    """Xodimga 2FA talab qiladigan rol berilsa, ochiq sessiyasi ham darhol cheklanadi."""
    company = await make_company()
    member, email = await add_staff(company, ["manager"])
    staff_headers = await login_staff(client, email)
    assert (await client.get(f"{API}/tenant", headers=staff_headers)).status_code == 200

    async with client_factory() as owner_client:
        owner_headers, _ = await login_owner(owner_client, company)
        promoted = await owner_client.patch(
            f"{API}/members/{member.id}", headers=owner_headers, json={"roles": ["accountant"]}
        )
        assert promoted.status_code == 200

    blocked = await client.get(f"{API}/tenant", headers=staff_headers)
    assert (blocked.status_code, error_code(blocked)) == (403, "auth.mfa_setup_required")


# --- Sessiya: yangilash, chiqish ---


async def test_refresh_rotates_token_and_old_one_kills_session(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "refresh_reuse_grace_seconds", 0)
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    await login(client, email)
    stolen = get_refresh_cookie(client)

    refreshed = await client.post(f"{API}/auth/refresh", headers=ORIGIN)
    assert refreshed.status_code == 200
    fresh = get_refresh_cookie(client)
    assert fresh != stolen
    headers = bearer(refreshed)
    assert (await client.get(f"{API}/me", headers=headers)).status_code == 200

    # O'g'irlangan eski token ishlatildi: sessiya butunlay yopiladi.
    set_refresh_cookie(client, stolen)
    reuse = await client.post(f"{API}/auth/refresh", headers=ORIGIN)
    assert (reuse.status_code, error_code(reuse)) == (401, "auth.session_invalid")

    assert (await client.get(f"{API}/me", headers=headers)).status_code == 401
    set_refresh_cookie(client, fresh)
    assert (await client.post(f"{API}/auth/refresh", headers=ORIGIN)).status_code == 401
    assert len(await outbox_events(company.tenant_id, "security.refresh_token_reuse")) == 1
    revoked = await audit_actions(company.tenant_id, "auth.session_revoked")
    assert revoked[-1].new_values == {"reason": "refresh_token_reuse"}


async def test_concurrent_refresh_is_not_treated_as_theft(client: httpx.AsyncClient) -> None:
    """Ikki oyna bir vaqtda yangilasa (qisqa oraliqda), sessiya yopilmaydi."""
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    await login(client, email)
    old = get_refresh_cookie(client)
    first = await client.post(f"{API}/auth/refresh", headers=ORIGIN)
    fresh = get_refresh_cookie(client)

    set_refresh_cookie(client, old)
    second = await client.post(f"{API}/auth/refresh", headers=ORIGIN)
    assert (second.status_code, error_code(second)) == (409, "auth.refresh_race")

    set_refresh_cookie(client, fresh)
    assert (await client.get(f"{API}/me", headers=bearer(first))).status_code == 200
    assert (await client.post(f"{API}/auth/refresh", headers=ORIGIN)).status_code == 200


async def test_refresh_requires_cookie_and_trusted_origin(client: httpx.AsyncClient) -> None:
    missing = await client.post(f"{API}/auth/refresh", headers=ORIGIN)
    assert (missing.status_code, error_code(missing)) == (401, "auth.session_invalid")

    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    await login(client, email)
    foreign = await client.post(f"{API}/auth/refresh", headers={"Origin": "https://evil.example"})
    assert (foreign.status_code, error_code(foreign)) == (403, "auth.bad_origin")
    set_refresh_cookie(client, "yaroqsiz")
    assert (await client.post(f"{API}/auth/refresh", headers=ORIGIN)).status_code == 401


async def test_refresh_rejects_public_site_in_prod(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Ommaviy sayt (aydalel.uz) CORS ro'yxatida bo'lsa ham panel sessiyasini yangilay olmaydi."""
    settings = get_settings()
    monkeypatch.setattr(settings, "env", "prod")
    monkeypatch.setattr(settings, "auth_origins", [])
    monkeypatch.setattr(
        settings, "cors_origins", ["https://aydalel.uz", "https://panel.aydalel.uz"]
    )
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    await login(client, email)
    site = await client.post(
        f"{API}/auth/refresh",
        headers={"Origin": "https://aydalel.uz", "Sec-Fetch-Site": "same-site"},
    )
    assert (site.status_code, error_code(site)) == (403, "auth.bad_origin")
    cross = await client.post(f"{API}/auth/refresh", headers={"Sec-Fetch-Site": "cross-site"})
    assert (cross.status_code, error_code(cross)) == (403, "auth.bad_origin")
    # Panelning o'z domeni (API shu domen orqali) — qabul qilinadi
    own = await client.post(
        f"{API}/auth/refresh",
        headers={"Origin": "https://panel.aydalel.uz", "Host": "panel.aydalel.uz"},
    )
    assert own.status_code == 200, own.text


async def test_logout_invalidates_access_token_immediately(client: httpx.AsyncClient) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    headers = await login_staff(client, email)
    assert (await client.post(f"{API}/auth/logout", headers=ORIGIN)).status_code == 204
    assert (await client.get(f"{API}/me", headers=headers)).status_code == 401
    assert (await client.post(f"{API}/auth/refresh", headers=ORIGIN)).status_code == 401
    logouts = await audit_actions(company.tenant_id, "auth.logout")
    assert len(logouts) == 1
    # Jurnalda "Tizim" emas, aynan kirgan/chiqqan xodim ko'rinadi
    logins = await audit_actions(company.tenant_id, "auth.login")
    assert logins[-1].actor_membership_id is not None
    assert logouts[0].actor_membership_id == logins[-1].actor_membership_id


async def test_expired_session_cannot_be_refreshed(client: httpx.AsyncClient) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    headers = await login_staff(client, email)
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            text("UPDATE auth_sessions SET expires_at = :t"),
            {"t": datetime.now(UTC) - timedelta(minutes=1)},
        )
    assert (await client.post(f"{API}/auth/refresh", headers=ORIGIN)).status_code == 401
    assert (await client.get(f"{API}/me", headers=headers)).status_code == 401


async def test_new_device_login_emits_event(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    await login(client, email)
    assert await outbox_events(company.tenant_id, "auth.new_device_login") == []

    async with client_factory() as other:
        other.headers["User-Agent"] = "Boshqa-qurilma/1.0"
        await login(other, email)
    events = await outbox_events(company.tenant_id, "auth.new_device_login")
    assert len(events) == 1
    assert events[0].payload["user_agent"] == "Boshqa-qurilma/1.0"


async def test_password_change_revokes_other_sessions(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    headers = await login_staff(client, email)
    new_password = "Yangi-parol-67890"

    async with client_factory() as other:
        other_headers = await login_staff(other, email)
        wrong = await client.put(
            f"{API}/me/password",
            headers=headers,
            json={"current_password": "notogri", "new_password": new_password},
        )
        # 422: sessiya haqiqiy, faqat parol noto'g'ri (401 foydalanuvchini chiqarib yuborardi)
        assert wrong.status_code == 422
        weak = await client.put(
            f"{API}/me/password",
            headers=headers,
            json={"current_password": PASSWORD, "new_password": "qisqa"},
        )
        assert weak.status_code == 422
        changed = await client.put(
            f"{API}/me/password",
            headers=headers,
            json={"current_password": PASSWORD, "new_password": new_password},
        )
        assert changed.status_code == 204
        assert (await other.get(f"{API}/me", headers=other_headers)).status_code == 401

    assert (await client.get(f"{API}/me", headers=headers)).status_code == 200
    assert (await login(client, email)).status_code == 401
    assert (await login(client, email, password=new_password)).status_code == 200


# --- Bir nechta kompaniya ---


async def test_account_in_two_companies_must_choose(client: httpx.AsyncClient) -> None:
    first, second = await make_company("dealer_wholesale"), await make_company("services")
    _, email = await add_staff(first, ["marketer"])
    await add_staff(second, ["receptionist"], telegram_id=await prove_identity(email))

    ambiguous = await login(client, email)
    assert (ambiguous.status_code, error_code(ambiguous)) == (409, "auth.tenant_selection_required")
    offered = {t["id"] for t in ambiguous.json()["error"]["details"]["tenants"]}
    assert offered == {str(first.tenant_id), str(second.tenant_id)}

    for company, role in ((first, "marketer"), (second, "receptionist")):
        chosen = await login(client, email, tenant_id=company.tenant_id)
        me = (await client.get(f"{API}/me", headers=bearer(chosen))).json()
        assert me["tenant"]["id"] == str(company.tenant_id)
        assert me["roles"] == [role]

    stranger = await make_company()
    refused = await login(client, email, tenant_id=stranger.tenant_id)
    assert (refused.status_code, error_code(refused)) == (403, "auth.no_membership")


async def test_token_of_one_company_shows_only_that_company(client: httpx.AsyncClient) -> None:
    first, second = await make_company(), await make_company()
    _, email = await add_staff(first, ["sales_head"])
    await add_staff(second, ["sales_head"], telegram_id=await prove_identity(email))
    headers = bearer(await login(client, email, tenant_id=first.tenant_id))
    members = (await client.get(f"{API}/members", headers=headers)).json()["items"]
    assert first.owner_email in {m["email"] for m in members}
    assert second.owner_email not in {m["email"] for m in members}
    assert len({m["id"] for m in members}) == len(members) == 2


# --- Telegram ---


async def test_telegram_login_for_invited_member(client: httpx.AsyncClient) -> None:
    company = await make_company()
    telegram_id = uuid4().int % 10**12 + 10**6
    await add_staff(company, ["manager"], telegram_id=telegram_id)

    response = await client.post(
        f"{API}/auth/telegram", json={"init_data": make_init_data(telegram_id)}
    )
    assert response.status_code == 200
    me = await client.get(f"{API}/me", headers=bearer(response))
    assert me.json()["roles"] == ["manager"]


async def test_telegram_login_rejects_strangers_and_forgeries(client: httpx.AsyncClient) -> None:
    stranger = await client.post(
        f"{API}/auth/telegram", json={"init_data": make_init_data(uuid4().int % 10**12 + 10**6)}
    )
    assert (stranger.status_code, error_code(stranger)) == (403, "auth.no_membership")
    forged = await client.post(
        f"{API}/auth/telegram",
        json={"init_data": make_init_data(1, bot_token="999:BOSHQA-BOT")},
    )
    assert (forged.status_code, error_code(forged)) == (401, "auth.invalid_telegram_data")


# --- Cheklovlar ---


async def test_auth_endpoints_are_rate_limited(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "auth_rate_limit_per_minute", 3)
    statuses = [(await login(client, unique_email())).status_code for _ in range(5)]
    assert statuses[:3] == [401, 401, 401]
    assert statuses[3:] == [429, 429]


async def test_refresh_has_its_own_limit_separate_from_login(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Ofisda hamma bitta IP ortida: login limiti tugasa ham ishlayotganlar chiqarib yuborilmaydi."""
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    assert (await login(client, email)).status_code == 200
    monkeypatch.setattr(get_settings(), "auth_rate_limit_per_minute", 2)
    monkeypatch.setattr(get_settings(), "refresh_rate_limit_per_minute", 4)
    assert [(await login(client, unique_email())).status_code for _ in range(3)][-1] == 429
    refreshed = [
        (await client.post(f"{API}/auth/refresh", headers=ORIGIN)).status_code for _ in range(5)
    ]
    assert refreshed == [200, 200, 200, 200, 429]


async def test_validation_errors_do_not_echo_input(client: httpx.AsyncClient) -> None:
    response = await client.post(
        f"{API}/auth/login", json={"login": "a@b.uz", "password": "maxfiy-qiymat", "extra": 1}
    )
    assert response.status_code == 422
    assert error_code(response) == "validation.invalid"
    assert "maxfiy-qiymat" not in response.text
    assert response.json()["error"]["details"]["fields"] == [
        {"field": "extra", "type": "extra_forbidden"}
    ]


async def test_security_headers_are_set(client: httpx.AsyncClient) -> None:
    response = await client.get("/health", headers={"X-Request-ID": "sinov-request-1"})
    assert response.json() == {"status": "ok"}
    assert response.headers["x-request-id"] == "sinov-request-1"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["cache-control"] == "no-store"
    assert (await client.get("/health/ready")).json() == {"status": "ready"}
