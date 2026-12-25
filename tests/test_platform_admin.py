"""Platforma sozlamalari (super admin): kim kira oladi, sir qanday saqlanadi, kim ishlatadi."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import delete, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_core import cli
from platform_core.config import get_settings
from platform_core.db.session import db_context
from platform_core.models.platform import PlatformAdmin, PlatformSetting
from platform_core.services import ai, platform_settings
from tests.conftest import ClientFactory, FakeHttp
from tests.helpers import (
    API,
    Company,
    add_staff,
    audit_actions,
    login_owner,
    login_staff,
    make_company,
    prove_identity,
)
from tests.test_auth_api import error_code
from tests.test_security_units import make_init_data

LLM_KEY = "sk-ant-test-PANEL-key-not-real-0123456789"
BOT_TOKEN = "9876543210:PANEL-TEST-TOKEN-NOT-REAL-000000000"


async def _grant(owner_engine: AsyncEngine, account_id: UUID) -> None:
    """Serverdagi CLI qiladigan ish: jadval egasi nomidan tayinlash."""
    async with db_context(engine=owner_engine) as session:
        session.add(PlatformAdmin(account_id=account_id, note="test"))


@pytest.fixture(autouse=True)
async def _clean(owner_engine: AsyncEngine) -> AsyncIterator[None]:
    """Sozlamalar platforma bo'yicha umumiy — har testdan keyin tozalanadi (boshqa testlar
    `.env`dagi bot tokeniga tayanadi)."""
    platform_settings.invalidate()
    yield
    async with db_context(engine=owner_engine) as session:
        admins = (await session.scalars(select(PlatformAdmin.account_id))).all()
    for account_id in admins:
        async with db_context(account_id=account_id) as session:
            await session.execute(delete(PlatformSetting))
    async with db_context(engine=owner_engine) as session:
        await session.execute(delete(PlatformAdmin))
    platform_settings.invalidate()


async def _admin(
    client: httpx.AsyncClient, owner_engine: AsyncEngine
) -> tuple[Company, dict[str, str]]:
    company = await make_company()
    headers, _ = await login_owner(client, company)  # 2FA yoqiladi
    await _grant(owner_engine, company.owner_account_id)
    return company, headers


async def test_only_platform_admin_with_2fa_gets_in(
    client: httpx.AsyncClient, client_factory: ClientFactory, owner_engine: AsyncEngine
) -> None:
    # Kompaniya egasi — platforma admini emas
    company = await make_company()
    headers, _ = await login_owner(client, company)
    assert (await client.get(f"{API}/me", headers=headers)).json()["platform_admin"] is False
    for method, path in (
        ("GET", "/platform/settings"),
        ("PUT", "/platform/settings/llm_api_key"),
        ("DELETE", "/platform/settings/llm_api_key"),
    ):
        denied = await client.request(method, f"{API}{path}", headers=headers, json={"value": "x"})
        assert (denied.status_code, error_code(denied)) == (403, "platform.admin_required")
    assert (await audit_actions(company.tenant_id, "access.denied"))[-1].object_id == (
        "platform.admin"
    )

    # Platforma admini, lekin 2FA yoqilmagan — baribir yo'q
    member, email = await add_staff(company, ["manager"])
    async with db_context(tenant_id=company.tenant_id) as session:
        account_id = await session.scalar(
            text("SELECT account_id FROM memberships WHERE id = :id"), {"id": member.id}
        )
    await _grant(owner_engine, account_id)
    async with client_factory() as weak:
        weak_headers = await login_staff(weak, email)
        assert (await weak.get(f"{API}/me", headers=weak_headers)).json()["platform_admin"] is True
        no_mfa = await weak.get(f"{API}/platform/settings", headers=weak_headers)
        assert (no_mfa.status_code, error_code(no_mfa)) == (403, "platform.admin_required")

    # Tayinlangan va 2FA yoqilgan
    await _grant(owner_engine, company.owner_account_id)
    ok = await client.get(f"{API}/platform/settings", headers=headers)
    assert ok.status_code == 200, ok.text
    assert {i["key"] for i in ok.json()["items"]} == {
        "llm_api_key",
        "staff_bot_token",
        "staff_bot_username",
    }
    assert (await client.get(f"{API}/me", headers=headers)).json()["platform_admin"] is True


async def test_llm_key_is_encrypted_never_returned_and_used_by_ai(
    client: httpx.AsyncClient, owner_engine: AsyncEngine
) -> None:
    company, headers = await _admin(client, owner_engine)

    bad = await client.put(
        f"{API}/platform/settings/llm_api_key", headers=headers, json={"value": "juda qisqa"}
    )
    assert (bad.status_code, error_code(bad)) == (422, "platform.bad_llm_api_key")
    unknown = await client.put(
        f"{API}/platform/settings/master_key", headers=headers, json={"value": LLM_KEY}
    )
    assert unknown.status_code == 422

    saved = await client.put(
        f"{API}/platform/settings/llm_api_key", headers=headers, json={"value": f"  {LLM_KEY} "}
    )
    assert saved.status_code == 200, saved.text
    assert LLM_KEY not in saved.text
    item = next(i for i in saved.json()["items"] if i["key"] == "llm_api_key")
    assert (item["source"], item["is_set"], item["value"]) == ("panel", True, None)
    assert item["updated_at"] is not None
    listed = await client.get(f"{API}/platform/settings", headers=headers)
    assert LLM_KEY not in listed.text

    # Bazada ochiq ko'rinishda yo'q
    async with db_context() as session:
        row = await session.get(PlatformSetting, "llm_api_key")
        assert row is not None and row.value is None
        assert row.ciphertext is not None and LLM_KEY not in row.ciphertext
    # Auditda faqat kalit nomi
    entry = (await audit_actions(company.tenant_id, "platform.setting_updated"))[-1]
    assert entry.object_id == "llm_api_key"
    assert LLM_KEY not in str(entry.new_values)
    # AI shu kalitni oladi (tenant o'z ulanishini bermagan)
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await ai.credentials(session, company.tenant_id) == (LLM_KEY, None)

    cleared = await client.delete(f"{API}/platform/settings/llm_api_key", headers=headers)
    assert cleared.status_code == 200
    item = next(i for i in cleared.json()["items"] if i["key"] == "llm_api_key")
    env_key = get_settings().llm_api_key.get_secret_value()
    assert item["source"] == ("env" if env_key else "none")
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await ai.credentials(session, company.tenant_id) == (
            (env_key, None) if env_key else None
        )
    assert (await audit_actions(company.tenant_id, "platform.setting_cleared"))[-1].object_id == (
        "llm_api_key"
    )


async def test_bot_token_is_checked_with_telegram_and_switches_login(
    client: httpx.AsyncClient,
    client_factory: ClientFactory,
    owner_engine: AsyncEngine,
    fake_http: FakeHttp,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    company, headers = await _admin(client, owner_engine)
    telegram_id = uuid4().int % 10**12 + 10**6
    await add_staff(company, ["manager"], telegram_id=telegram_id)
    monkeypatch.setattr(get_settings(), "public_api_url", "https://api.example.uz/")
    monkeypatch.setattr(get_settings(), "tma_url", "https://tma.example.uz")

    # Telegram rad etgan token saqlanmaydi
    fake_http.on("/getMe", lambda _req: httpx.Response(401, json={"ok": False, "error_code": 401}))
    rejected = await client.put(
        f"{API}/platform/settings/staff_bot_token", headers=headers, json={"value": BOT_TOKEN}
    )
    assert (rejected.status_code, error_code(rejected)) == (409, "platform.bot_token_rejected")
    async with db_context() as session:
        assert await session.get(PlatformSetting, "staff_bot_token") is None

    fake_http.on("/getMe", {"ok": True, "result": {"id": 42, "username": "panel_staff_bot"}})
    saved = await client.put(
        f"{API}/platform/settings/staff_bot_token", headers=headers, json={"value": BOT_TOKEN}
    )
    assert saved.status_code == 200, saved.text
    assert BOT_TOKEN not in saved.text
    body = saved.json()
    assert body["webhook"] == "set"
    assert body["staff_webhook_url"] == "https://api.example.uz/api/v1/webhooks/staff-bot"
    items = {i["key"]: i for i in body["items"]}
    assert items["staff_bot_token"]["source"] == "panel"
    assert items["staff_bot_username"]["value"] == "panel_staff_bot"
    webhook = fake_http.sent("/setWebhook")[-1]
    assert BOT_TOKEN in str(webhook.url)
    assert b"https://api.example.uz/api/v1/webhooks/staff-bot" in webhook.content
    # Mini App bot menyusidagi tugmadan ham ochiladi
    menu = fake_http.sent("/setChatMenuButton")[-1]
    assert BOT_TOKEN in str(menu.url)
    assert b"https://tma.example.uz" in menu.content

    # Mini App'ga kirish endi yangi bot imzosi bilan; eski (.env) token imzosi o'tmaydi
    async with client_factory() as member:
        new = await member.post(
            f"{API}/auth/telegram",
            json={"init_data": make_init_data(telegram_id, bot_token=BOT_TOKEN)},
        )
        assert new.status_code == 200, new.text
    async with client_factory() as member:
        old = await member.post(
            f"{API}/auth/telegram", json={"init_data": make_init_data(telegram_id)}
        )
        assert old.status_code == 401
    # "Telegram'ni ulash" havolasi yangi bot nomi bilan
    link = await client.post(f"{API}/me/telegram-link", headers=headers)
    assert link.json()["url"].startswith("https://t.me/panel_staff_bot?start=")

    # Olib tashlansa — `.env`dagi bot qaytadi, bot nomi ham tozalanadi
    cleared = await client.delete(f"{API}/platform/settings/staff_bot_token", headers=headers)
    assert cleared.status_code == 200
    items = {i["key"]: i for i in cleared.json()["items"]}
    assert items["staff_bot_token"]["source"] == "env"
    assert items["staff_bot_username"]["source"] != "panel"
    async with client_factory() as member:
        again = await member.post(
            f"{API}/auth/telegram", json={"init_data": make_init_data(telegram_id)}
        )
        assert again.status_code == 200, again.text


async def test_database_refuses_writes_from_non_admins(
    client: httpx.AsyncClient, owner_engine: AsyncEngine
) -> None:
    """Ilova xatosi yoki SQL in'eksiyasi bo'lsa ham: admin bo'lmagan sessiya yoza olmaydi."""
    company = await make_company()
    with pytest.raises(DBAPIError):
        async with db_context(
            tenant_id=company.tenant_id, account_id=company.owner_account_id
        ) as session:
            session.add(PlatformSetting(key="staff_bot_username", value="yovuz_bot"))
    # O'zini admin qilib tayinlay olmaydi (ilova roliga yozish huquqi berilmagan)
    with pytest.raises(DBAPIError):
        async with db_context(account_id=company.owner_account_id) as session:
            session.add(PlatformAdmin(account_id=company.owner_account_id))
    # Boshqa adminlar ro'yxatini ham ko'rmaydi
    other, _ = await _admin(client, owner_engine)
    async with db_context(account_id=company.owner_account_id) as session:
        assert (await session.scalars(select(PlatformAdmin))).all() == []
    assert other.owner_account_id != company.owner_account_id


async def test_broken_ciphertext_fails_closed(
    client: httpx.AsyncClient, owner_engine: AsyncEngine
) -> None:
    """Shifr ochilmasa qiymat bo'sh hisoblanadi — `.env`dagi tokenga jimgina qaytmaydi."""
    company, headers = await _admin(client, owner_engine)
    async with db_context(account_id=company.owner_account_id) as session:
        session.add(PlatformSetting(key="staff_bot_token", ciphertext="buzilgan-qiymat"))
    platform_settings.invalidate()
    assert await platform_settings.get("staff_bot_token") == ""
    listed = await client.get(f"{API}/platform/settings", headers=headers)
    item = next(i for i in listed.json()["items"] if i["key"] == "staff_bot_token")
    assert (item["source"], item["is_set"]) == ("none", False)


async def _cli(*argv: str) -> str:
    """CLI buyrug'i (asosiy kirish nuqtasi `asyncio.run` ishlatadi — testda to'g'ridan-to'g'ri)."""
    return await cli._platform_admin(cli._parser().parse_args(["platform-admin", *argv]))


async def test_cli_grants_and_revokes_platform_admin(owner_engine: AsyncEngine) -> None:
    company = await make_company()
    email = company.owner_email

    assert "topilmadi" in await _cli("--email", "yoq@example.uz")
    async with db_context(engine=owner_engine) as session:
        assert (await session.scalars(select(PlatformAdmin))).all() == []

    # Egasida 2FA hali yoqilmagan — tayinlanadi, lekin ogohlantiradi
    assert "2FA yoqilmagan" in await _cli("--email", email, "--note", "sinov")
    await _cli("--email", email)  # takror — xato emas
    async with db_context(engine=owner_engine) as session:
        rows = (await session.scalars(select(PlatformAdmin))).all()
        assert [(r.account_id, r.note) for r in rows] == [(company.owner_account_id, "sinov")]

    assert "olindi" in await _cli("--email", email, "--revoke")
    async with db_context(engine=owner_engine) as session:
        assert (await session.scalars(select(PlatformAdmin))).all() == []


async def test_cli_alert_reaches_only_platform_admins_with_verified_telegram(
    owner_engine: AsyncEngine, fake_http: FakeHttp
) -> None:
    """Server ogohlantirishi (notify.sh → `cli alert`): panelda saqlangan xodimlar boti orqali,
    faqat Telegram'i tasdiqlangan platforma adminlariga; oddiy kompaniya egasiga bormaydi."""
    token = await platform_settings.get("staff_bot_token")
    assert token, "testlarda STAFF_BOT_TOKEN .env'da bo'lishi kerak"

    # Admin yo'q — yuborilmaydi, xato kodi bilan (log ogohlantirishi qoladi)
    report, code = await cli._alert("Disk 90%")
    assert code == 1 and "platforma admini yo'q" in report
    assert not fake_http.sent("/sendMessage")

    admin = await make_company()
    bystander = await make_company()
    await prove_identity(bystander.owner_email)  # Telegram'i bor, lekin admin emas
    await _grant(owner_engine, admin.owner_account_id)
    # Admin, lekin Telegram'i ulanmagan — hali ham hech kimga
    report, code = await cli._alert("Disk 90%")
    assert code == 1 and not fake_http.sent("/sendMessage")

    admin_tg = await prove_identity(admin.owner_email)
    report, code = await cli._alert("  XATO: api <down> & qayta ishga tushmadi  ")
    assert code == 0, report
    assert report == "Ogohlantirish yuborildi: 1/1"
    sent = [json.loads(r.content) for r in fake_http.sent("/sendMessage")]
    assert [(m["chat_id"], m["text"]) for m in sent] == [
        (admin_tg, "XATO: api <down> & qayta ishga tushmadi")
    ]
    assert "parse_mode" not in sent[0]  # log matni HTML sifatida buzilmasin
    assert token not in report

    # Telegram rad etsa — xato kodi (notify.sh logga yozib qo'yadi)
    fake_http.on("/sendMessage", lambda _req: httpx.Response(403, json={"ok": False}))
    report, code = await cli._alert("Disk 90%")
    assert (report, code) == ("Ogohlantirish yuborildi: 0/1", 1)
    assert (await cli._alert("   "))[1] == 2


async def test_tenant_admin_cannot_reset_platform_admins_password(
    client: httpx.AsyncClient, owner_engine: AsyncEngine
) -> None:
    """Kompaniya egasi platforma admini bo'lgan xodimining parolini almashtirib, platformaga
    yo'l ocha olmaydi."""
    company = await make_company()
    headers, _ = await login_owner(client, company)
    member, _ = await add_staff(company, ["manager"])
    await _grant(owner_engine, member.account_id)
    denied = await client.post(
        f"{API}/members/{member.id}/password",
        headers=headers,
        json={"password": "Platformaga-yol-1"},
    )
    assert (denied.status_code, error_code(denied)) == (409, "members.password_shared")


async def test_platform_admin_lists_companies_and_sets_their_plan(
    client: httpx.AsyncClient, client_factory: ClientFactory, owner_engine: AsyncEngine
) -> None:
    _, headers = await _admin(client, owner_engine)
    other = await make_company()
    await add_staff(other, ["manager"])

    listed = await client.get(f"{API}/platform/tenants", headers=headers)
    assert listed.status_code == 200, listed.text
    row = next(t for t in listed.json() if t["id"] == str(other.tenant_id))
    # Faqat boshqaruv ma'lumoti: nom, shablon, xodimlar soni, tarif
    assert set(row) == {"id", "slug", "name", "template_key", "status", "created_at", "billing"}
    assert row["billing"]["seats_used"] == 2 and row["billing"]["status"] == "unlimited"

    unknown_plan = await client.put(
        f"{API}/platform/tenants/{other.tenant_id}/subscription",
        headers=headers,
        json={"plan_code": "yoq-tarif"},
    )
    assert unknown_plan.status_code == 404
    unknown_tenant = await client.put(
        f"{API}/platform/tenants/{uuid4()}/subscription",
        headers=headers,
        json={"plan_code": "business"},
    )
    assert unknown_tenant.status_code == 404

    # Kompaniya egasi tarif so'radi — admin tasdiqlaydi
    async with client_factory() as theirs:
        their_headers, _ = await login_owner(theirs, other)
        asked = await theirs.post(
            f"{API}/billing/plan-request", headers=their_headers, json={"plan_code": "business"}
        )
        assert asked.status_code == 200, asked.text
        pending = await client.get(f"{API}/platform/tenants", headers=headers)
        row = next(t for t in pending.json() if t["id"] == str(other.tenant_id))
        assert row["billing"]["requested_plan"]["plan_code"] == "business"

        done = await client.put(
            f"{API}/platform/tenants/{other.tenant_id}/subscription",
            headers=headers,
            json={"plan_code": "business", "status": "active"},
        )
        assert done.status_code == 200, done.text
        assert done.json()["billing"]["plan"]["code"] == "business"
        assert done.json()["billing"]["status"] == "active"
        assert done.json()["billing"].get("requested_plan") is None
        # Kompaniyaning o'zida ham ko'rinadi va uning auditiga yozilgan
        mine = await theirs.get(f"{API}/billing", headers=their_headers)
        assert mine.json()["plan"]["code"] == "business"
        # Kompaniya egasi boshqalar ro'yxatini ko'ra olmaydi
        assert (
            await theirs.get(f"{API}/platform/tenants", headers=their_headers)
        ).status_code == 403
    entry = (await audit_actions(other.tenant_id, "billing.subscription_set"))[-1]
    assert entry.new_values == {"plan_code": "business", "status": "active", "by": "platform"}
    assert entry.actor_membership_id is None and entry.actor_account_id is not None

    # Obunani olib tashlash — cheklovsiz rejim
    removed = await client.put(
        f"{API}/platform/tenants/{other.tenant_id}/subscription",
        headers=headers,
        json={"plan_code": None},
    )
    assert removed.status_code == 200, removed.text
    assert removed.json()["billing"]["status"] == "unlimited"


async def test_only_platform_admin_session_sees_other_tenants_in_database(
    client: httpx.AsyncClient, owner_engine: AsyncEngine
) -> None:
    """Yangi policy faqat platforma admini uchun: oddiy egasi boshqa kompaniya qatorini ko'rmaydi."""
    from platform_core.models import Tenant

    mine, _ = await _admin(client, owner_engine)
    other = await make_company()
    async with db_context(tenant_id=other.tenant_id, account_id=other.owner_account_id) as session:
        seen = set((await session.scalars(select(Tenant.id))).all())
        assert mine.tenant_id not in seen
    async with db_context(tenant_id=mine.tenant_id, account_id=mine.owner_account_id) as session:
        seen = set((await session.scalars(select(Tenant.id))).all())
        assert {mine.tenant_id, other.tenant_id} <= seen
