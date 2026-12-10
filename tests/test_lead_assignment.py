"""Mas'ulsiz so'rovlar (7.17), keyingi qadam majburiyligi va mijoz ismi formati."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

import httpx
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_core.db.session import db_context
from platform_core.models import Tenant
from platform_core.models.crm import Deal, Notification, Task
from platform_core.services import assignment, deals, outbox
from platform_core.services.contacts import capitalize_name
from tests.helpers import API, Company, add_staff, login_owner, make_company


async def _system_deal(company: Company, title: str) -> UUID:
    async with db_context(tenant_id=company.tenant_id) as session:
        owner = await assignment.pick_owner(session, company.tenant_id)
        deal = await deals.create_system_deal(
            session,
            tenant_id=company.tenant_id,
            title=title,
            contact=None,
            source_id=None,
            owner_id=owner,
        )
        return deal.id


async def _notifications(company: Company, kind: str) -> list[Notification]:
    async with db_context(tenant_id=company.tenant_id) as session:
        return list(
            (await session.scalars(select(Notification).where(Notification.kind == kind))).all()
        )


async def test_unassigned_lead_alerts_head_once_then_auto_assigned(
    worker_engine: AsyncEngine,
) -> None:
    company = await make_company()
    head, _ = await add_staff(company, ["sales_head"])
    await add_staff(company, ["marketer"])
    deal_id = await _system_deal(company, "Saytdan so'rov")

    await outbox.relay_all(worker_engine)
    await outbox.relay_all(worker_engine)
    alerts = await _notifications(company, "sales.lead_unassigned")
    assert [n.membership_id for n in alerts] == [head.id]
    assert alerts[0].link == f"/deals/{deal_id}"

    # Menejer hali yo'q — hech kimga biriktirilmaydi
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await assignment.assign_unowned(session, company.tenant_id) == 0

    manager, _ = await add_staff(company, ["manager"])
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await assignment.assign_unowned(session, company.tenant_id) == 1
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await assignment.assign_unowned(session, company.tenant_id) == 0
        deal = await session.get(Deal, deal_id)
        assert deal is not None and deal.owner_id == manager.id
        # "Yangi so'rovga bog'laning" vazifasi ham yangi mas'ulga o'tadi
        open_tasks = (
            await session.scalars(
                select(Task).where(Task.deal_id == deal_id, Task.status == "open")
            )
        ).all()
        assert open_tasks and all(t.assignee_id == manager.id for t in open_tasks)
    assigned = await _notifications(company, "sales.lead_assigned")
    assert [n.membership_id for n in assigned] == [manager.id]

    # Menejer bor — keyingi so'rov darhol unga, rahbarga ogohlantirish ketmaydi
    await _system_deal(company, "Ikkinchi so'rov")
    await outbox.relay_all(worker_engine)
    assert len(await _notifications(company, "sales.lead_unassigned")) == 1


async def test_auto_assign_respects_window_and_setting() -> None:
    company = await make_company()
    old_id = await _system_deal(company, "Eski so'rov")
    fresh_id = await _system_deal(company, "Yangi so'rov")
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Deal)
            .where(Deal.id == old_id)
            .values(created_at=datetime.now(UTC) - timedelta(days=30))
        )
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        tenant.settings = {**(tenant.settings or {}), "auto_assign_unowned_days": 0}
    await add_staff(company, ["manager"])
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await assignment.assign_unowned(session, company.tenant_id) == 0
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        tenant.settings = {**(tenant.settings or {}), "auto_assign_unowned_days": 14}
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await assignment.assign_unowned(session, company.tenant_id) == 1
        old = await session.get(Deal, old_id)
        fresh = await session.get(Deal, fresh_id)
        assert old is not None and old.owner_id is None
        assert fresh is not None and fresh.owner_id is not None


async def test_next_step_required_setting(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    deal = (await client.post(f"{API}/deals", headers=owner, json={"title": "Qadam"})).json()
    stages = {
        s["code"]: s
        for s in (
            await client.get(
                f"{API}/pipeline-stages",
                headers=owner,
                params={"pipeline_id": deal["pipeline_id"], "limit": 200},
            )
        ).json()["items"]
    }
    # Standart: o'chirilgan — mavjud API mijozlari avvalgidek ishlaydi
    moved = await client.post(
        f"{API}/deals/{deal['id']}/stage",
        headers=owner,
        json={"stage_id": stages["contacted"]["id"]},
    )
    assert moved.status_code == 200, moved.text

    patched = await client.patch(
        f"{API}/tenant/settings", headers=owner, json={"next_step_required": True}
    )
    assert patched.status_code == 200, patched.text
    blocked = await client.post(
        f"{API}/deals/{deal['id']}/stage", headers=owner, json={"stage_id": stages["quoted"]["id"]}
    )
    assert blocked.status_code == 422
    assert blocked.json()["error"]["code"] == "deals.next_step_required"

    step = await client.post(
        f"{API}/deals/{deal['id']}/next-step",
        headers=owner,
        json={
            "title": "Smeta yuborish",
            "due_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
        },
    )
    assert step.status_code == 200, step.text
    moved = await client.post(
        f"{API}/deals/{deal['id']}/stage", headers=owner, json={"stage_id": stages["quoted"]["id"]}
    )
    assert moved.status_code == 200, moved.text

    # Yopish (yo'qotildi) uchun keyingi qadam talab qilinmaydi
    other = (await client.post(f"{API}/deals", headers=owner, json={"title": "Yopiladi"})).json()
    reasons = (await client.get(f"{API}/lost-reasons", headers=owner)).json()["items"]
    lost = await client.post(
        f"{API}/deals/{other['id']}/stage",
        headers=owner,
        json={"stage_id": stages["lost"]["id"], "lost_reason_id": reasons[0]["id"]},
    )
    assert lost.status_code == 200, lost.text


def test_capitalize_name() -> None:
    assert capitalize_name("mirzodbek") == "Mirzodbek"
    assert capitalize_name("mirzodbek  aliyev") == "Mirzodbek Aliyev"
    assert capitalize_name("karimov anvar o'g'li") == "Karimov Anvar O'g'li"
    assert capitalize_name("abdulla-xo'ja") == "Abdulla-Xo'ja"
    assert capitalize_name("Alisher aka") == "Alisher aka"
    assert capitalize_name("McDonald") == "McDonald"
    assert capitalize_name("+998901234567") == "+998901234567"
    assert capitalize_name("иван петров") == "Иван Петров"


async def test_contact_name_capitalized_on_save(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    created = await client.post(f"{API}/contacts", headers=owner, json={"full_name": "mirzodbek"})
    assert created.status_code == 201, created.text
    assert created.json()["full_name"] == "Mirzodbek"
    patched = await client.patch(
        f"{API}/contacts/{created.json()['id']}",
        headers=owner,
        json={"full_name": "mirzodbek aliyev"},
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["full_name"] == "Mirzodbek Aliyev"
