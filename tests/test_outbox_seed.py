"""Domen hodisalari (outbox), demo ma'lumot va buyruqlar."""

from __future__ import annotations

from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from platform_core import seed
from platform_core.db.session import db_context
from platform_core.errors import Conflict, ValidationFailed
from platform_core.models import OutboxEvent
from platform_core.services import outbox, tenants
from platform_core.services.accounts import AccountLookup
from tests.helpers import API, bearer, login, make_company, outbox_events, prove_identity
from tests.test_auth_api import error_code

# --- Outbox ---


async def test_event_is_delivered_to_subscribers(worker_engine: AsyncEngine) -> None:
    company, other = await make_company(), await make_company("services")
    event_type = f"test.delivered.{uuid4().hex}"
    received: list[tuple[str, dict[str, object]]] = []

    @outbox.on(event_type)
    async def handler(session: AsyncSession, event: OutboxEvent) -> None:
        # Obunachi faqat o'sha tenant kontekstida ishlaydi: boshqa kompaniya ma'lumoti ko'rinmaydi.
        visible = (await session.execute(text("SELECT DISTINCT tenant_id FROM roles"))).scalars()
        assert visible.all() == [event.tenant_id]
        received.append((str(event.tenant_id), event.payload))

    for tenant_id, value in ((company.tenant_id, 1), (other.tenant_id, 2)):
        async with db_context(tenant_id=tenant_id) as session:
            await outbox.emit(
                session, tenant_id=tenant_id, event_type=event_type, payload={"n": value}
            )

    assert await outbox.relay_all(worker_engine) >= 2
    assert sorted(received) == sorted(
        [(str(company.tenant_id), {"n": 1}), (str(other.tenant_id), {"n": 2})]
    )
    delivered = await outbox_events(company.tenant_id, event_type)
    assert delivered[0].processed_at is not None and delivered[0].attempts == 0

    # Ikkinchi marta yetkazilmaydi.
    await outbox.relay_all(worker_engine)
    assert len(received) == 2


async def test_rolled_back_change_emits_nothing() -> None:
    company = await make_company()
    event_type = f"test.rollback.{uuid4().hex}"
    with pytest.raises(RuntimeError):
        async with db_context(tenant_id=company.tenant_id) as session:
            await outbox.emit(
                session, tenant_id=company.tenant_id, event_type=event_type, payload={}
            )
            raise RuntimeError("biznes amal muvaffaqiyatsiz")
    assert await outbox_events(company.tenant_id, event_type) == []


async def test_failing_subscriber_is_retried_and_does_not_block_others() -> None:
    company = await make_company()
    bad, good = f"test.bad.{uuid4().hex}", f"test.good.{uuid4().hex}"
    calls = {"bad": 0, "good": 0}

    @outbox.on(bad)
    async def failing(session: AsyncSession, event: OutboxEvent) -> None:
        calls["bad"] += 1
        await session.execute(text("UPDATE tenants SET name = 'yarim-ish'"))
        raise RuntimeError("tashqi tizim javob bermadi: maxfiy-token-123")

    @outbox.on(good)
    async def working(session: AsyncSession, event: OutboxEvent) -> None:
        calls["good"] += 1

    async with db_context(tenant_id=company.tenant_id) as session:
        for event_type in (bad, good):
            await outbox.emit(
                session, tenant_id=company.tenant_id, event_type=event_type, payload={}
            )
    for _ in range(2):
        async with db_context(tenant_id=company.tenant_id) as session:
            await outbox.process_pending(session, company.tenant_id)

    assert calls == {"bad": 2, "good": 1}
    failed = (await outbox_events(company.tenant_id, bad))[0]
    assert failed.processed_at is None and failed.attempts == 2
    # Xato matni (ichida sir bo'lishi mumkin) bazaga yozilmaydi, faqat turi.
    assert failed.last_error == "RuntimeError"
    assert (await outbox_events(company.tenant_id, good))[0].processed_at is not None
    # Xato bergan obunachining yarim ishi bekor qilingan.
    async with db_context(tenant_id=company.tenant_id) as session:
        name = (await session.execute(text("SELECT name FROM tenants"))).scalar_one()
    assert name != "yarim-ish"


async def test_event_without_subscribers_is_marked_processed() -> None:
    company = await make_company()
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await outbox.process_pending(session, company.tenant_id) >= 1
    assert all(e.processed_at for e in await outbox_events(company.tenant_id, "tenant.created"))


# --- Tenant ochish ---


async def test_provisioning_validates_input() -> None:
    company = await make_company()
    async with db_context(tenant_id=company.tenant_id) as session:
        slug = (await session.execute(text("SELECT slug FROM tenants"))).scalar_one()
    owner = AccountLookup.email("boshqa-egasi@example.test")

    with pytest.raises(Conflict, match="tenant.slug_taken"):
        await tenants.provision_tenant(
            name="Nusxa", slug=slug, template_key="services", owner=owner, owner_name="X"
        )
    with pytest.raises(ValidationFailed, match="validation.unknown_template"):
        await tenants.provision_tenant(
            name="X", slug=f"t-{uuid4().hex[:10]}", template_key="yoq", owner=owner, owner_name="X"
        )
    # Muvaffaqiyatsiz urinishdan yarim yaratilgan shaxs qolmagan.
    async with db_context(login_lookup=owner.key) as session:
        assert (await session.execute(text("SELECT count(*) FROM accounts"))).scalar_one() == 0


async def test_existing_person_can_own_second_company(client: httpx.AsyncClient) -> None:
    first = await make_company()
    second = await tenants.provision_tenant(
        name="Ikkinchi biznes",
        slug=f"t-{uuid4().hex[:14]}",
        template_key="services",
        owner=AccountLookup.email(first.owner_email),
        owner_name="Sinov Egasi",
    )
    assert second.owner_account_id == first.owner_account_id
    # Parolni birinchi kompaniya bergan: ikkinchisiga kiritmaydi (egasi Telegram orqali kiradi)
    only_first = await login(client, first.owner_email)
    assert only_first.json()["tenant_id"] == str(first.tenant_id)
    refused = await login(client, first.owner_email, tenant_id=second.tenant_id)
    assert error_code(refused) == "auth.password_not_for_tenant"
    # Telegram orqali kirib parolini o'zi yangilagach — ikkalasiga ham
    await prove_identity(first.owner_email)
    choose = await login(client, first.owner_email)
    assert error_code(choose) == "auth.tenant_selection_required"
    chosen = await login(client, first.owner_email, tenant_id=second.tenant_id)
    assert chosen.json()["tenant_id"] == str(second.tenant_id)


# --- Demo ma'lumot ---


async def test_seed_demo_creates_two_industries_and_is_idempotent(
    client: httpx.AsyncClient,
) -> None:
    first_run = await seed.seed_demo()
    assert len(first_run) == 2
    second_run = await seed.seed_demo()
    assert all("allaqachon bor" in line for line in second_run)

    password = "seed-demo-password-for-tests"
    dealer, school = seed.DEMO_TENANTS
    assert (dealer.template, school.template) == ("dealer_wholesale", "services")

    # Menejer kiradi va faqat o'zini ko'radi.
    manager = await login(client, "menejer1@aydalel-demo.test", password=password)
    headers = bearer(manager)
    me = (await client.get(f"{API}/me", headers=headers)).json()
    assert me["tenant"]["slug"] == "aydalel-demo"
    assert me["tenant"]["base_currency"] == "USD"
    assert "stone_tools" in me["tenant"]["enabled_modules"]
    assert me["permissions"]["members.read"] == "own"
    assert me["permissions"]["deals.read"] == "own"
    assert me["permissions"]["catalog.read"] == "all"
    assert "finance.view_margin" not in me["permissions"]
    items = (await client.get(f"{API}/members", headers=headers)).json()["items"]
    assert [m["display_name"] for m in items] == ["Menejer 1"]
    assert items[0]["reports_to_id"] is not None

    # Ikkala kompaniyada ishlaydigan marketolog tenant tanlashi kerak.
    shared = await login(client, "marketolog@demo.test", password=password)
    assert error_code(shared) == "auth.tenant_selection_required"
    in_school = await login(client, "marketolog@demo.test", password=password, tenant_id=school.id)
    school_me = (await client.get(f"{API}/me", headers=bearer(in_school))).json()
    assert school_me["tenant"]["slug"] == "oquv-markazi-demo"
    assert school_me["roles"] == ["receptionist"]
    assert "stone_tools" not in school_me["tenant"]["enabled_modules"]

    # Egasi 2FA sozlashi shart.
    owner = await login(client, "direktor@aydalel-demo.test", password=password)
    assert owner.json()["mfa_setup_required"] is True
