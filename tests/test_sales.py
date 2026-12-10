"""6-qadam: sotuv metodikasi, voronka, tezlik, KPI va mukofot, telefoniya, dala savdosi."""

from __future__ import annotations

import hashlib
import hmac
import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from unittest.mock import patch
from uuid import uuid4

import httpx
from sqlalchemy import select, update

from platform_core.db.session import db_context
from platform_core.models.crm import Deal, Notification, Task
from platform_core.models.sales import Visit
from platform_core.services import sales_method
from platform_core.timeutil import DEFAULT_TIMEZONE, tenant_today
from tests.helpers import API, add_staff, login_owner, login_staff, make_company


async def _items(client: httpx.AsyncClient, path: str, headers: dict[str, str]) -> list[Any]:
    response = await client.get(f"{API}/{path}", headers=headers)
    assert response.status_code == 200, response.text
    return list(response.json()["items"])


async def _stages(
    client: httpx.AsyncClient, headers: dict[str, str], pipeline_id: str
) -> dict[str, Any]:
    return {
        s["code"]: s
        for s in await _items(client, f"pipeline-stages?pipeline_id={pipeline_id}", headers)
    }


async def test_closer_script_follows_client_kind(client_factory: Any) -> None:
    company = await make_company()
    _, manager_email = await add_staff(company, ["manager"])
    async with client_factory() as client:
        headers = await login_staff(client, manager_email)
        retail = (
            await client.post(
                f"{API}/deals", headers=headers, json={"title": "Hovli", "client_kind": "private"}
            )
        ).json()
        builder = (
            await client.post(
                f"{API}/deals",
                headers=headers,
                json={"title": "Quruvchi", "client_kind": "builder"},
            )
        ).json()
        script = (await client.get(f"{API}/deals/{retail['id']}/script", headers=headers)).json()
        assert script["playbook_code"] == "homeowner_closer"
        assert [s["code"] for s in script["steps"]] == [
            "clarify",
            "label",
            "overview",
            "sell_vacation",
            "explain_concerns",
            "reinforce",
        ]
        assert script["steps"][0]["title"].startswith("C —")
        other = (await client.get(f"{API}/deals/{builder['id']}/script", headers=headers)).json()
        assert other["playbook_code"] == "account_management"
        done = await client.post(
            f"{API}/deals/{retail['id']}/script",
            headers=headers,
            json={"step_code": "clarify", "done": True, "note": "300 m²"},
        )
        assert done.status_code == 200
        assert (
            done.json()["steps"][0]["done"] is True and done.json()["steps"][0]["note"] == "300 m²"
        )
        bad = await client.post(
            f"{API}/deals/{retail['id']}/script",
            headers=headers,
            json={"step_code": "zzz", "done": True},
        )
        assert bad.status_code == 422
        objections = await _items(client, "objections", headers)
        assert {o["category"] for o in objections} >= {"money", "fit", "authority", "time"}
        offers = await _items(client, "offers", headers)
        assert "color_guarantee" in {o["code"] for o in offers}


async def test_funnel_shows_bottleneck(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    deals = [
        (await client.post(f"{API}/deals", headers=owner, json={"title": f"L{i}"})).json()
        for i in range(4)
    ]
    stages = await _stages(client, owner, deals[0]["pipeline_id"])
    reasons = {r["code"]: r for r in await _items(client, "lost-reasons", owner)}
    # 4 so'rov: 3 tasida uchrashuv, 2 tasida taklif, 1 ta sotuv.
    for deal in deals[:3]:
        await client.post(
            f"{API}/appointments",
            headers=owner,
            json={
                "deal_id": deal["id"],
                "scheduled_at": datetime.now(UTC).isoformat(),
                "status": "held",
            },
        )
    for deal in deals[:2]:
        await client.post(
            f"{API}/deals/{deal['id']}/stage",
            headers=owner,
            json={"stage_id": stages["quoted"]["id"]},
        )
    await client.post(
        f"{API}/deals/{deals[0]['id']}/stage", headers=owner, json={"stage_id": stages["won"]["id"]}
    )
    await client.post(
        f"{API}/deals/{deals[1]['id']}/stage",
        headers=owner,
        json={"stage_id": stages["lost"]["id"], "lost_reason_id": reasons["price_high"]["id"]},
    )
    # Davr kompaniya vaqt zonasida (Toshkent, UTC+5) hisoblanadi: UTC kechqurun u yerda ertangi
    # kun boshlangan bo'ladi, shuning uchun oraliq ikki tomonga bir kun kengaytiriladi.
    today = datetime.now(UTC).date()
    funnel = await client.get(
        f"{API}/analytics/funnel",
        headers=owner,
        params={
            "start": (today - timedelta(days=1)).isoformat(),
            "end": (today + timedelta(days=1)).isoformat(),
        },
    )
    assert funnel.status_code == 200, funnel.text
    data = funnel.json()
    counts = {s["code"]: s["count"] for s in data["stages"]}
    assert counts == {"leads": 4, "scheduled": 3, "held": 3, "offered": 2, "won": 1}
    assert data["close_rate"] == "0.5000" and data["show_rate"] == "1.0000"
    # 4 ta so'rovda "tor joy" xulosasi chiqarilmaydi (kamida 20 ta kerak) — ulushlar esa bor.
    assert data["bottleneck"] is None and data["min_leads"] == 20
    async with db_context(tenant_id=company.tenant_id) as session:
        start = datetime.now(UTC) - timedelta(days=2)
        end = datetime.now(UTC) + timedelta(days=2)
        with patch.object(sales_method, "FUNNEL_MIN_LEADS", 4):
            enough = await sales_method.funnel(session, company.tenant_id, start, end)
    assert enough["bottleneck"] == "won"


async def test_speed_to_lead_alerts_owner_then_head(client: httpx.AsyncClient) -> None:
    company = await make_company()
    head, _ = await add_staff(company, ["sales_head"])
    manager, manager_email = await add_staff(company, ["manager"], reports_to_id=head.id)
    headers = await login_staff(client, manager_email)
    deal = (await client.post(f"{API}/deals", headers=headers, json={"title": "Tez javob"})).json()
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Deal)
            .where(Deal.id == deal["id"])
            .values(created_at=datetime.now(UTC) - timedelta(minutes=7))
        )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await sales_method.check_speed_to_lead(session, company.tenant_id) == 1
        assert await sales_method.check_speed_to_lead(session, company.tenant_id) == 0
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Deal)
            .where(Deal.id == deal["id"])
            .values(created_at=datetime.now(UTC) - timedelta(minutes=20))
        )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await sales_method.check_speed_to_lead(session, company.tenant_id) == 1
        notes = (
            await session.scalars(
                select(Notification).where(Notification.kind.like("sales.speed_%"))
            )
        ).all()
    assert {(n.kind, n.membership_id) for n in notes} == {
        ("sales.speed_1", manager.id),
        ("sales.speed_2", head.id),
    }


async def test_kpi_me_plan_fact_forecast_and_bonus(client_factory: Any) -> None:
    company = await make_company()
    manager, manager_email = await add_staff(company, ["manager"])
    # Server KPI davrini tenant zonasida (Toshkent) oladi — test ham shu sanadan.
    today = tenant_today(DEFAULT_TIMEZONE)
    period = today.replace(day=1)
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        for metric, target in (("revenue", "2000"), ("contracts", "4")):
            plan = await client.post(
                f"{API}/kpi-plans",
                headers=owner,
                json={
                    "period": today.isoformat(),
                    "membership_id": str(manager.id),
                    "metric": metric,
                    "target": target,
                },
            )
            assert plan.status_code == 201, plan.text
        await client.post(
            f"{API}/compensations",
            headers=owner,
            json={
                "membership_id": str(manager.id),
                "hired_on": "2020-01-01",
                "base_salary": "300",
                "currency": "USD",
                "scheme": {"base": "revenue", "percent": 5},
            },
        )
        product = (
            await client.post(
                f"{API}/products",
                headers=owner,
                json={"sku": "K", "name": {"uz": "K"}, "unit_code": "m2"},
            )
        ).json()
        lists = {i["code"]: i for i in await _items(client, "price-lists", owner)}
        await client.put(
            f"{API}/prices",
            headers=owner,
            json={
                "price_list_id": lists["cash_usd"]["id"],
                "product_id": product["id"],
                "amount": "10",
            },
        )
    async with client_factory() as client:
        headers = await login_staff(client, manager_email)
        deal = (await client.post(f"{API}/deals", headers=headers, json={"title": "KPI"})).json()
        await client.post(
            f"{API}/deals/{deal['id']}/items",
            headers=headers,
            json={"product_id": product["id"], "quantity": "100"},
        )
        stages = await _stages(client, owner, deal["pipeline_id"])
        await client.post(
            f"{API}/deals/{deal['id']}/stage",
            headers=headers,
            json={"stage_id": stages["won"]["id"]},
        )
        me = await client.get(f"{API}/kpi/me", headers=headers)
        assert me.status_code == 200, me.text
        data = me.json()
        assert data["period"] == period.strftime("%Y-%m")
        assert data["fact"]["contracts"] == "1" and data["fact"]["revenue"] == "1000.00"
        assert data["plan"]["revenue"] == "2000.000" and data["progress"]["revenue"] == "0.5000"
        assert "profit" not in data["fact"]  # menejerga foyda ko'rinmaydi
        assert data["rank"] == 1
        assert data["bonus"]["amount"] == "50.00"  # 1000 × 5%
        assert Decimal(data["forecast"]["revenue"]) >= Decimal("1000")
    async with client_factory() as client:
        calc = await client.post(
            f"{API}/bonuses/calculate", headers=owner, params={"period": period.isoformat()}
        )
        assert calc.status_code == 200 and calc.json()["count"] >= 1
        bonuses = await _items(client, "bonuses", owner)
        assert any(b["amount"] == "50.00" for b in bonuses)
        team = (await client.get(f"{API}/kpi/team", headers=owner)).json()
        assert team[0]["membership_id"] == str(manager.id)
        # Prognoz (joriy sur'at bo'yicha) faktdan kam bo'lmaydi; marja ruxsati bilan foyda ham bor.
        assert set(team[0]["forecast"]) == set(team[0]["fact"])
        assert Decimal(team[0]["forecast"]["revenue"]) >= Decimal(team[0]["fact"]["revenue"])


def _sign(secret: str, body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


async def test_telephony_webhook_creates_lead_and_missed_call_task(client_factory: Any) -> None:
    company = await make_company()
    manager, manager_email = await add_staff(company, ["manager"])
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        integration = (
            await client.post(
                f"{API}/integrations",
                headers=owner,
                json={
                    "kind": "telephony",
                    "name": "ATS",
                    "secret": "tel-secret",
                    "settings": {"extensions": {"101": str(manager.id)}},
                },
            )
        ).json()
        line_source = await client.post(
            f"{API}/lead-sources",
            headers=owner,
            json={
                "code": "billboard-line",
                "name": "Bilbord raqami",
                "kind": "phone",
                "channel": "phone",
                "phone": "+998 71 200 00 00",
            },
        )
        url = f"{API}/webhooks/telephony/{company.tenant_id}/{integration['id']}"
        event = {
            "event": "call.ended",
            "call_id": "c-1",
            "direction": "in",
            "from": "+998 90 555 44 33",
            "to": "+998712000000",
            "status": "missed",
            "started_at": datetime.now(UTC).isoformat(),
            "duration": 0,
            "extension": "101",
        }
        body = json.dumps(event).encode()
        forged = await client.post(url, content=body, headers={"X-Signature": "sha256=00"})
        assert forged.status_code == 401
        ok = await client.post(
            url, content=body, headers={"X-Signature": _sign("tel-secret", body)}
        )
        assert ok.status_code == 200, ok.text
        again = await client.post(
            url, content=body, headers={"X-Signature": _sign("tel-secret", body)}
        )
        assert again.json()["call_id"] == ok.json()["call_id"]

        headers = await login_staff(client, manager_email)
        calls = await _items(client, "calls", headers)
        assert (
            len(calls) == 1
            and calls[0]["status"] == "missed"
            and calls[0]["from_phone"] == "+998905554433"
        )
        deals = await _items(client, "deals", headers)
        assert len(deals) == 1 and deals[0]["source_id"] == line_source.json()["id"]
        timeline = (
            await client.get(f"{API}/contacts/{calls[0]['contact_id']}/timeline", headers=headers)
        ).json()
        assert any(e["object_type"] == "call" for e in timeline)
    async with db_context(tenant_id=company.tenant_id) as session:
        tasks = (await session.scalars(select(Task).where(Task.dedupe_key.like("missed:%")))).all()
    assert len(tasks) == 1 and tasks[0].assignee_id == manager.id and tasks[0].priority == "high"


async def test_offline_visit_is_idempotent_and_updates_site_object(client_factory: Any) -> None:
    company = await make_company()
    _, manager_email = await add_staff(company, ["manager"])
    _, other_email = await add_staff(company, ["manager"])
    async with client_factory() as client:
        headers = await login_staff(client, manager_email)
        site = await client.post(
            f"{API}/site-objects",
            headers=headers,
            json={"name": "Yangi uy, Karmana", "lat": "40.1342", "lng": "65.3789"},
        )
        assert site.status_code == 201, site.text
        ref = str(uuid4())
        body = {
            "client_ref": ref,
            "site_object_id": site.json()["id"],
            "lat": "40.134201",
            "lng": "65.378901",
            "accuracy_m": 12,
            "result": "offer",
            "notes": "Prorab bilan gaplashildi",
            "next_step": "Smeta yuborish",
            "next_step_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
            "visited_at": datetime.now(UTC).isoformat(),
        }
        first = await client.post(f"{API}/visits", headers=headers, json=body)
        assert first.status_code == 201, first.text
        repeat = await client.post(f"{API}/visits", headers=headers, json=body)
        assert repeat.status_code == 200 and repeat.json()["id"] == first.json()["id"]
        refreshed = (
            await client.get(f"{API}/site-objects/{site.json()['id']}", headers=headers)
        ).json()
        assert refreshed["status"] == "offer"
        tasks = await _items(client, "tasks?kind=follow_up", headers)
        assert [t["title"] for t in tasks] == ["Smeta yuborish"]
        route = await client.get(
            f"{API}/visits/route",
            headers=headers,
            params={"day": tenant_today(DEFAULT_TIMEZONE).isoformat()},
        )
        assert route.status_code == 200 and route.json()[0]["name"] == "Yangi uy, Karmana"
    async with client_factory() as client:
        other = await login_staff(client, other_email)
        stolen = await client.post(f"{API}/visits", headers=other, json=body)
        assert stolen.status_code == 403
        assert await _items(client, "visits", other) == []
    async with db_context(tenant_id=company.tenant_id) as session:
        assert len((await session.scalars(select(Visit))).all()) == 1


async def test_reference_data_visible_with_own_scope(client: httpx.AsyncClient) -> None:
    """Ma'lumotnomalar (manbalar, takliflar...) `own` doirali menejerga ham to'liq ko'rinadi,
    lekin yozish uchun alohida ruxsat kerak."""
    company = await make_company()
    _, manager_email = await add_staff(company, ["manager"])
    headers = await login_staff(client, manager_email)
    sources = await _items(client, "lead-sources?limit=100", headers)
    assert {"instagram", "telegram", "site"} <= {s["code"] for s in sources}
    assert len(await _items(client, "offers", headers)) >= 3
    denied = await client.post(
        f"{API}/lead-sources",
        headers=headers,
        json={"code": "x", "name": "x", "kind": "other", "channel": "x"},
    )
    assert denied.status_code == 403
