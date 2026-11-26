"""2-qadam: mijozlar, bitimlar, katalog, narxlar, tasdiqlar, avtomatlashtirish, import."""

from __future__ import annotations

import io
from decimal import Decimal
from typing import Any
from uuid import UUID

import httpx
from openpyxl import Workbook
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_core.db.session import db_context
from platform_core.models.crm import DealStageHistory, PriceHistory, Task
from platform_core.services import outbox
from tests.helpers import (
    API,
    Company,
    add_staff,
    audit_actions,
    login_owner,
    login_staff,
    make_company,
    outbox_events,
)


async def _items(client: httpx.AsyncClient, path: str, headers: dict[str, str]) -> list[Any]:
    response = await client.get(f"{API}/{path}", headers=headers)
    assert response.status_code == 200, response.text
    items: list[Any] = response.json()["items"]
    return items


async def _code_map(
    client: httpx.AsyncClient, path: str, headers: dict[str, str]
) -> dict[str, Any]:
    return {i["code"]: i for i in await _items(client, f"{path}?limit=200", headers)}


async def _product(
    client: httpx.AsyncClient,
    headers: dict[str, str],
    *,
    sku: str = "KS-3",
    price: str = "30.00",
    min_price: str | None = "25.00",
    cost: str | None = "18.00",
) -> str:
    created = await client.post(
        f"{API}/products",
        headers=headers,
        json={
            "sku": sku,
            "name": {"uz": "Ko'k saroy 3 sm", "ru": "Кук сарой 3 см"},
            "unit_code": "m2",
            "category": "granite",
            "attributes": {"stone_type": "kok_saroy", "thickness_cm": 3, "grade": "a"},
        },
    )
    assert created.status_code == 201, created.text
    product_id: str = created.json()["id"]
    lists = await _code_map(client, "price-lists", headers)
    body: dict[str, Any] = {
        "price_list_id": lists["cash_usd"]["id"],
        "product_id": product_id,
        "amount": price,
    }
    if min_price:
        body["min_price"] = min_price
    set_price = await client.put(f"{API}/prices", headers=headers, json=body)
    assert set_price.status_code == 200, set_price.text
    assert set_price.json()["status"] == "applied"
    if cost:
        cost_response = await client.post(
            f"{API}/product-costs",
            headers=headers,
            json={
                "product_id": product_id,
                "cost_price": cost,
                "currency": "USD",
                "valid_from": "2020-01-01",
            },
        )
        assert cost_response.status_code == 201, cost_response.text
    return product_id


async def _setup(client_factory: Any) -> tuple[Company, dict[str, str], dict[str, str], Any]:
    company = await make_company()
    head, head_email = await add_staff(company, ["sales_head"], name="Rahbar")
    manager, manager_email = await add_staff(
        company, ["manager"], name="Menejer", reports_to_id=head.id
    )
    async with client_factory() as owner_client:
        owner_headers, _ = await login_owner(owner_client, company)
    async with client_factory() as manager_client:
        manager_headers = await login_staff(manager_client, manager_email)
    return company, owner_headers, manager_headers, manager


async def test_template_seed_is_applied_for_both_industries(client: httpx.AsyncClient) -> None:
    dealer = await make_company("dealer_wholesale")
    school = await make_company("services")
    dealer_headers, _ = await login_owner(client, dealer)
    stages = await _items(client, "pipeline-stages?limit=200", dealer_headers)
    assert {s["kind"] for s in stages} == {"open", "won", "lost"}
    assert "delivered" in {s["code"] for s in stages}
    units = await _code_map(client, "units", dealer_headers)
    assert units["m2"]["kind"] == "area"
    lists = await _code_map(client, "price-lists", dealer_headers)
    assert lists["cash_usd"]["is_default"] is True
    assert {"transfer_uzs", "wholesale", "export"} <= set(lists)
    reasons = await _code_map(client, "lost-reasons", dealer_headers)
    assert reasons["credit_requested"]["category"] == "money"
    fields = await _items(client, "custom-fields?entity=product", dealer_headers)
    assert {f["key"] for f in fields} >= {"stone_type", "grade", "thickness_cm"}

    async with httpx.AsyncClient(transport=client._transport, base_url="http://testserver") as c2:
        school_headers, _ = await login_owner(c2, school)
        school_stages = await _items(c2, "pipeline-stages?limit=200", school_headers)
        assert "trial" in {s["code"] for s in school_stages}
        assert "delivered" not in {s["code"] for s in school_stages}
        school_fields = await _items(c2, "custom-fields?entity=product", school_headers)
        assert school_fields == []


async def test_contacts_phone_normalization_duplicates_and_scope(client_factory: Any) -> None:
    company, owner_headers, manager_headers, manager = await _setup(client_factory)
    async with client_factory() as client:
        created = await client.post(
            f"{API}/contacts",
            headers=manager_headers,
            json={"full_name": "Alisher Usta", "phone": "90 123-45-67", "kind": "master"},
        )
        assert created.status_code == 201, created.text
        contact = created.json()
        assert contact["phone"] == "+998901234567"
        assert contact["owner_id"] == str(manager.id)

        duplicate = await client.post(
            f"{API}/contacts",
            headers=owner_headers,
            json={"full_name": "Boshqa", "phone": "+998 90 123 45 67"},
        )
        assert duplicate.status_code == 409
        assert duplicate.json()["error"]["details"]["existing_id"] == contact["id"]

        bad_phone = await client.post(
            f"{API}/contacts", headers=manager_headers, json={"full_name": "X", "phone": "12"}
        )
        assert bad_phone.status_code == 422

        # Egasining mijozini menejer ko'rmaydi va o'zgartira olmaydi.
        others = await client.post(
            f"{API}/contacts", headers=owner_headers, json={"full_name": "Egasi mijozi"}
        )
        other_id = others.json()["id"]
        assert (
            await client.get(f"{API}/contacts/{other_id}", headers=manager_headers)
        ).status_code == 404
        listed = await _items(client, "contacts", manager_headers)
        assert [c["id"] for c in listed] == [contact["id"]]
        patch = await client.patch(
            f"{API}/contacts/{other_id}", headers=manager_headers, json={"city": "Navoiy"}
        )
        assert patch.status_code == 404

        # Menejer mijozni boshqa xodimga bera olmaydi.
        reassign = await client.patch(
            f"{API}/contacts/{contact['id']}",
            headers=manager_headers,
            json={"owner_id": str(company.owner_membership_id)},
        )
        assert reassign.status_code == 403
        assert reassign.json()["error"]["code"] == "crm.owner_out_of_scope"

        found = await _items(client, "contacts?q=4567", owner_headers)
        assert [c["id"] for c in found] == [contact["id"]]


async def test_custom_fields_are_validated(client_factory: Any) -> None:
    _, owner_headers, _, _ = await _setup(client_factory)
    async with client_factory() as client:
        bad_option = await client.post(
            f"{API}/products",
            headers=owner_headers,
            json={
                "sku": "X1",
                "name": {"uz": "X"},
                "unit_code": "m2",
                "attributes": {"stone_type": "marble"},
            },
        )
        assert bad_option.status_code == 422
        assert bad_option.json()["error"]["code"] == "validation.custom_fields"
        unknown_field = await client.post(
            f"{API}/contacts",
            headers=owner_headers,
            json={"full_name": "Y", "custom_fields": {"no_such": 1}},
        )
        assert unknown_field.status_code == 422
        bad_unit = await client.post(
            f"{API}/products",
            headers=owner_headers,
            json={"sku": "X2", "name": {"uz": "X"}, "unit_code": "barrel"},
        )
        assert bad_unit.json()["error"]["code"] == "catalog.unknown_unit"


async def test_deal_profit_margin_hidden_from_manager_and_lost_reason_required(
    client_factory: Any,
) -> None:
    company, owner_headers, manager_headers, manager = await _setup(client_factory)
    async with client_factory() as client:
        product_id = await _product(client, owner_headers)
        contact = (
            await client.post(
                f"{API}/contacts",
                headers=manager_headers,
                json={"full_name": "Quruvchi", "phone": "+998911112233", "kind": "builder"},
            )
        ).json()
        deal = await client.post(
            f"{API}/deals",
            headers=manager_headers,
            json={"title": "300 m² Ko'k saroy", "contact_id": contact["id"], "delivery_cost": "50"},
        )
        assert deal.status_code == 201, deal.text
        deal_id = deal.json()["id"]
        assert deal.json()["stage_kind"] == "open"
        assert deal.json()["currency"] == "USD"
        assert deal.json()["client_kind"] == "builder"
        assert "profit_amount" not in deal.json()

        item = await client.post(
            f"{API}/deals/{deal_id}/items",
            headers=manager_headers,
            json={"product_id": product_id, "quantity": "300"},
        )
        assert item.status_code == 201, item.text
        assert item.json()["unit_price"] == "30.00"
        assert "cost_price" not in item.json()

        # Menejer tannarxni o'zi yoza olmaydi.
        sneaky = await client.post(
            f"{API}/deals/{deal_id}/items",
            headers=manager_headers,
            json={"product_id": product_id, "quantity": "1", "cost_price": "1"},
        )
        assert sneaky.status_code == 403

        manager_view = (await client.get(f"{API}/deals/{deal_id}", headers=manager_headers)).json()
        assert manager_view["amount"] == "9000.00"
        assert manager_view["quantity_total"] == "300.000"
        for hidden in ("cost_amount", "profit_amount"):
            assert hidden not in manager_view
        owner_view = (await client.get(f"{API}/deals/{deal_id}", headers=owner_headers)).json()
        # 9000 − 300 × 18 − 0 − 0 − 50 = 3550
        assert owner_view["cost_amount"] == "5400.00"
        assert owner_view["profit_amount"] == "3550.00"
        listed = await _items(client, "deals", manager_headers)
        assert all("profit_amount" not in d for d in listed)

        stages = await _items(
            client, f"pipeline-stages?pipeline_id={owner_view['pipeline_id']}", owner_headers
        )
        by_code = {s["code"]: s for s in stages}
        no_reason = await client.post(
            f"{API}/deals/{deal_id}/stage",
            headers=manager_headers,
            json={"stage_id": by_code["lost"]["id"]},
        )
        assert no_reason.status_code == 422
        assert no_reason.json()["error"]["code"] == "deals.lost_reason_required"

        reasons = await _code_map(client, "lost-reasons", owner_headers)
        lost = await client.post(
            f"{API}/deals/{deal_id}/stage",
            headers=manager_headers,
            json={"stage_id": by_code["lost"]["id"], "lost_reason_id": reasons["price_high"]["id"]},
        )
        assert lost.status_code == 200, lost.text
        assert lost.json()["stage_kind"] == "lost"
        assert lost.json()["lost_at"] is not None
        closed = await client.post(
            f"{API}/deals/{deal_id}/items",
            headers=manager_headers,
            json={"product_id": product_id, "quantity": "1"},
        )
        assert closed.status_code == 409

    async with db_context(tenant_id=company.tenant_id) as session:
        history = (
            await session.scalars(
                select(DealStageHistory).where(DealStageHistory.tenant_id == company.tenant_id)
            )
        ).all()
    assert [h.to_kind for h in history] == ["open", "lost"]
    events = {e.event_type for e in await outbox_events(company.tenant_id)}
    assert {"deal.created", "deal.stage_changed", "deal.lost", "contact.created"} <= events
    audit_rows = await audit_actions(company.tenant_id)
    actions = {a.action for a in audit_rows}
    assert {"deal.created", "deal.item_added", "deal.stage_changed"} <= actions
    # Tarixda pozitsiya qaysi mahsulot ekani ko'rinadi (mahsulot yoki erkin tavsif)
    added = next(a for a in audit_rows if a.action == "deal.item_added")
    assert added.new_values is not None
    assert added.new_values.get("product_id") or added.new_values.get("description")


async def test_big_discount_needs_approval_before_won(client_factory: Any) -> None:
    company, owner_headers, manager_headers, _ = await _setup(client_factory)
    async with client_factory() as client:
        product_id = await _product(client, owner_headers, min_price=None)
        deal_id = (
            await client.post(f"{API}/deals", headers=manager_headers, json={"title": "Chegirma"})
        ).json()["id"]
        await client.post(
            f"{API}/deals/{deal_id}/items",
            headers=manager_headers,
            json={"product_id": product_id, "quantity": "100", "discount_amount": "600"},
        )
        deal = (await client.get(f"{API}/deals/{deal_id}", headers=manager_headers)).json()
        assert deal["approval_status"] == "pending"  # 600 / 3000 = 20% > 10%

        stages = {
            s["code"]: s
            for s in await _items(
                client, f"pipeline-stages?pipeline_id={deal['pipeline_id']}", owner_headers
            )
        }
        blocked = await client.post(
            f"{API}/deals/{deal_id}/stage",
            headers=manager_headers,
            json={"stage_id": stages["won"]["id"]},
        )
        assert blocked.status_code == 409
        assert blocked.json()["error"]["code"] == "deals.approval_pending"

        pending = await _items(client, "approvals?status=pending", owner_headers)
        assert len(pending) == 1 and pending[0]["kind"] == "discount"
        # Menejer o'z so'rovini ko'radi, lekin tasdiqlay olmaydi.
        mine = await _items(client, "approvals", manager_headers)
        assert [a["id"] for a in mine] == [pending[0]["id"]]
        forbidden = await client.post(
            f"{API}/approvals/{pending[0]['id']}/decide",
            headers=manager_headers,
            json={"approve": True},
        )
        assert forbidden.status_code == 403

        decided = await client.post(
            f"{API}/approvals/{pending[0]['id']}/decide",
            headers=owner_headers,
            json={"approve": True, "note": "Doimiy mijoz"},
        )
        assert decided.status_code == 200, decided.text
        again = await client.post(
            f"{API}/approvals/{pending[0]['id']}/decide",
            headers=owner_headers,
            json={"approve": False},
        )
        assert again.status_code == 409

        won = await client.post(
            f"{API}/deals/{deal_id}/stage",
            headers=manager_headers,
            json={"stage_id": stages["won"]["id"]},
        )
        assert won.status_code == 200, won.text
        assert won.json()["won_at"] is not None

        notes = (await client.get(f"{API}/notifications", headers=manager_headers)).json()["items"]
        assert any(n["kind"] == "approval.decided" for n in notes)


async def test_sharp_price_change_requires_approval_and_keeps_history(
    client_factory: Any,
) -> None:
    company, owner_headers, _, _ = await _setup(client_factory)
    admin, admin_email = await add_staff(company, ["admin"], name="Admin")
    async with client_factory() as client:
        product_id = await _product(client, owner_headers, price="30.00", cost=None)
        lists = await _code_map(client, "price-lists", owner_headers)
    # Admin (prices.manage, lekin egasi emas) keskin o'zgartirsa — tasdiq kerak.
    async with client_factory() as admin_client:
        admin_headers, _ = await login_owner_like(admin_client, admin_email)
        small = await admin_client.put(
            f"{API}/prices",
            headers=admin_headers,
            json={
                "price_list_id": lists["cash_usd"]["id"],
                "product_id": product_id,
                "amount": "33",
            },
        )
        assert small.json()["status"] == "applied"
        sharp = await admin_client.put(
            f"{API}/prices",
            headers=admin_headers,
            json={
                "price_list_id": lists["cash_usd"]["id"],
                "product_id": product_id,
                "amount": "3.3",
            },
        )
        assert sharp.json()["status"] == "pending_approval"
        assert sharp.json()["price"]["amount"] == "33.00"
        approval_id = sharp.json()["approval_id"]
    async with client_factory() as client:
        await client.post(
            f"{API}/approvals/{approval_id}/decide", headers=owner_headers, json={"approve": True}
        )
        prices = await _items(client, f"prices?product_id={product_id}", owner_headers)
        assert prices[0]["amount"] == "3.30"
        history = await _items(client, f"price-history?product_id={product_id}", owner_headers)
        assert [h["new_amount"] for h in history] == ["3.30", "33.00", "30.00"]

    async with db_context(tenant_id=company.tenant_id) as session:
        rows = (await session.scalars(select(PriceHistory))).all()
    assert rows[-1].approval_id is not None or rows[0].approval_id is not None


async def login_owner_like(client: httpx.AsyncClient, email: str) -> tuple[dict[str, str], str]:
    """2FA talab qilinadigan xodim (admin) uchun kirish va 2FA yoqish."""
    from urllib.parse import parse_qs, urlparse

    from platform_core.security import totp
    from tests.helpers import bearer, login

    headers = bearer(await login(client, email))
    setup = await client.post(f"{API}/auth/2fa/setup", headers=headers)
    secret = parse_qs(urlparse(setup.json()["otpauth_uri"]).query)["secret"][0]
    await client.post(
        f"{API}/auth/2fa/enable", headers=headers, json={"code": totp.current_code(secret)}
    )
    return headers, secret


async def test_automation_rule_creates_call_task_once(
    client_factory: Any, worker_engine: AsyncEngine
) -> None:
    company, owner_headers, manager_headers, manager = await _setup(client_factory)
    async with client_factory() as client:
        deal = (
            await client.post(f"{API}/deals", headers=manager_headers, json={"title": "Yangi lid"})
        ).json()
    await outbox.relay_all(worker_engine)
    await outbox.relay_all(worker_engine)
    async with db_context(tenant_id=company.tenant_id) as session:
        tasks = (
            await session.scalars(
                select(Task).where(
                    Task.tenant_id == company.tenant_id, Task.rule_code == "new_lead_call"
                )
            )
        ).all()
    assert len(tasks) == 1
    assert tasks[0].assignee_id == manager.id
    assert tasks[0].kind == "call" and tasks[0].priority == "high"
    assert str(tasks[0].deal_id) == deal["id"]
    assert "Yangi lid" in tasks[0].title

    async with client_factory() as client:
        mine = await _items(client, "tasks?status=open", manager_headers)
        assert [t["id"] for t in mine] == [str(tasks[0].id)]
        done = await client.post(
            f"{API}/tasks/{tasks[0].id}/complete",
            headers=manager_headers,
            json={"result": "Gaplashdik"},
        )
        assert done.status_code == 200
        assert done.json()["status"] == "done"
        assert done.json()["completed_at"] is not None


async def test_rethink_and_next_step_create_follow_up(client_factory: Any) -> None:
    _, _, manager_headers, manager = await _setup(client_factory)
    async with client_factory() as client:
        deal_id = (
            await client.post(
                f"{API}/deals", headers=manager_headers, json={"title": "O'ylab ko'radi"}
            )
        ).json()["id"]
        rethink = await client.post(
            f"{API}/deals/{deal_id}/rethink",
            headers=manager_headers,
            json={"note": "Qayta qo'ng'iroq"},
        )
        assert rethink.status_code == 200, rethink.text
        assert rethink.json()["next_step"] == "Qayta qo'ng'iroq"
        follow = await _items(client, f"tasks?deal_id={deal_id}&kind=follow_up", manager_headers)
        assert len(follow) == 1
        again = await client.post(
            f"{API}/deals/{deal_id}/next-step",
            headers=manager_headers,
            json={"title": "Showroom", "due_at": "2030-01-01T10:00:00Z", "kind": "meeting"},
        )
        assert again.status_code == 200
        open_follow = await _items(client, f"tasks?deal_id={deal_id}&status=open", manager_headers)
        assert [t["title"] for t in open_follow] == ["Showroom"]


async def test_tenant_isolation_for_crm(client_factory: Any) -> None:
    _, owner_a, _, _ = await _setup(client_factory)
    _, owner_b, _, _ = await _setup(client_factory)
    async with client_factory() as client:
        contact = (
            await client.post(f"{API}/contacts", headers=owner_a, json={"full_name": "A mijozi"})
        ).json()
        assert (
            await client.get(f"{API}/contacts/{contact['id']}", headers=owner_b)
        ).status_code == 404
        stolen = await client.post(
            f"{API}/deals", headers=owner_b, json={"title": "B", "contact_id": contact["id"]}
        )
        assert stolen.status_code == 404
        assert all(c["id"] != contact["id"] for c in await _items(client, "contacts", owner_b))
        # Bir xil telefon ikki tenantda — dublikat emas.
        for headers in (owner_a, owner_b):
            ok = await client.post(
                f"{API}/contacts",
                headers=headers,
                json={"full_name": "Z", "phone": "+998935554433"},
            )
            assert ok.status_code == 201


async def test_merge_timeline_and_kanban(client_factory: Any) -> None:
    _, owner_headers, _, _ = await _setup(client_factory)
    async with client_factory() as client:
        main = (
            await client.post(
                f"{API}/contacts",
                headers=owner_headers,
                json={"full_name": "Asosiy", "phone": "+998901110000"},
            )
        ).json()
        dup = (
            await client.post(
                f"{API}/contacts",
                headers=owner_headers,
                json={"full_name": "Dublikat", "email": "x@example.test", "tags": ["vip"]},
            )
        ).json()
        await client.post(
            f"{API}/deals",
            headers=owner_headers,
            json={"title": "Eski bitim", "contact_id": dup["id"]},
        )
        merged = await client.post(
            f"{API}/contacts/{dup['id']}/merge", headers=owner_headers, json={"into_id": main["id"]}
        )
        assert merged.status_code == 200, merged.text
        assert merged.json()["email"] == "x@example.test"
        assert merged.json()["tags"] == ["vip"]
        assert (
            await client.get(f"{API}/contacts/{dup['id']}", headers=owner_headers)
        ).status_code == 404
        timeline = (
            await client.get(f"{API}/contacts/{main['id']}/timeline", headers=owner_headers)
        ).json()
        assert any(e["title"] == "Eski bitim" for e in timeline)
        kanban = (await client.get(f"{API}/deals/kanban", headers=owner_headers)).json()
        new_stage = next(s for s in kanban["stages"] if s["code"] == "new")
        assert new_stage["count"] == 1


def _xlsx(rows: list[list[Any]]) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    assert sheet is not None
    for row in rows:
        sheet.append(row)
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


async def test_import_contacts_with_mapping_and_duplicates(client_factory: Any) -> None:
    company, owner_headers, _, _ = await _setup(client_factory)
    async with client_factory() as client:
        await client.post(
            f"{API}/contacts",
            headers=owner_headers,
            json={"full_name": "Bor", "phone": "+998901000001"},
        )
        content = _xlsx(
            [
                ["F.I.Sh", "Telefon", "Kompaniya", "Shahar", "Izoh"],
                ["Usta Bobur", "90 100 00 01", "", "Navoiy", "bor edi"],
                ["Prorab Aziz", "+998 91 200 00 02", "Qurilish MChJ", "Karmana", ""],
                ["Takror", "912000002", "", "", ""],
                ["", "", "", "", "bo'sh"],
                ["Yomon raqam", "123", "", "", ""],
            ]
        )
        upload = await client.post(
            f"{API}/imports",
            headers=owner_headers,
            data={"entity": "contacts"},
            files={"file": ("mijozlar.xlsx", content, "application/octet-stream")},
        )
        assert upload.status_code == 201, upload.text
        job = upload.json()
        assert job["total_rows"] == 5
        assert job["mapping"] == {
            "F.I.Sh": "full_name",
            "Telefon": "phone",
            "Kompaniya": "company",
            "Shahar": "city",
            "Izoh": "notes",
        }
        commit = await client.post(
            f"{API}/imports/{job['id']}/commit",
            headers=owner_headers,
            json={"mapping": job["mapping"], "options": {"update_existing": True}},
        )
        assert commit.status_code == 200, commit.text
        result = commit.json()
        assert (result["created_count"], result["updated_count"]) == (1, 1)
        assert result["skipped_count"] == 3
        codes = sorted(e["code"] for e in result["errors"])
        assert codes == [
            "import.duplicate_in_file",
            "import.name_or_phone_required",
            "validation.phone",
        ]
        assert result["sample"] == []  # shaxsiy ma'lumot saqlanmaydi

        aziz = await _items(client, "contacts?q=Aziz", owner_headers)
        assert aziz[0]["phone"] == "+998912000002"
        assert aziz[0]["company_id"] is not None
        bor = await _items(client, "contacts?q=901000001", owner_headers)
        assert bor[0]["city"] == "Navoiy"

        twice = await client.post(
            f"{API}/imports/{job['id']}/commit",
            headers=owner_headers,
            json={"mapping": job["mapping"]},
        )
        assert twice.status_code == 409

        csv_content = b"sku;nomi;birlik\nBD-2;Black Diamond 2 sm;m2\n"
        products = await client.post(
            f"{API}/imports",
            headers=owner_headers,
            data={"entity": "products"},
            files={"file": ("mahsulot.csv", csv_content, "text/csv")},
        )
        assert products.json()["mapping"] == {"sku": "sku", "nomi": "name_uz", "birlik": "unit"}
        done = await client.post(
            f"{API}/imports/{products.json()['id']}/commit",
            headers=owner_headers,
            json={"mapping": products.json()["mapping"]},
        )
        assert done.json()["created_count"] == 1
    assert "import.completed" in {a.action for a in await audit_actions(company.tenant_id)}


async def test_services_tenant_runs_the_same_flow(client: httpx.AsyncClient) -> None:
    """Ikkinchi soha (o'quv markazi): xuddi shu yadro, boshqa shablon — universallik testi."""
    school = await make_company("services")
    headers, _ = await login_owner(client, school)
    product = await client.post(
        f"{API}/products",
        headers=headers,
        json={"sku": "ENG-1", "name": {"uz": "Ingliz tili (oy)"}, "unit_code": "month"},
    )
    assert product.status_code == 201, product.text
    lists = await _code_map(client, "price-lists", headers)
    await client.put(
        f"{API}/prices",
        headers=headers,
        json={
            "price_list_id": lists["standard"]["id"],
            "product_id": product.json()["id"],
            "amount": "450000",
        },
    )
    deal = await client.post(f"{API}/deals", headers=headers, json={"title": "Sinov darsi"})
    assert deal.json()["currency"] == "UZS"
    item = await client.post(
        f"{API}/deals/{deal.json()['id']}/items",
        headers=headers,
        json={"product_id": product.json()["id"], "quantity": "3"},
    )
    assert item.json()["total"] == "1350000.00"
    stages = {
        s["code"]: s
        for s in await _items(
            client, f"pipeline-stages?pipeline_id={deal.json()['pipeline_id']}", headers
        )
    }
    won = await client.post(
        f"{API}/deals/{deal.json()['id']}/stage",
        headers=headers,
        json={"stage_id": stages["enrolled"]["id"]},
    )
    assert won.json()["stage_kind"] == "won"
    assert Decimal(won.json()["amount"]) == Decimal("1350000")


async def test_new_lead_task_settles_on_first_contact_and_close(
    client_factory: Any, worker_engine: AsyncEngine
) -> None:
    """Bog'lanilgan/yopilgan bitimning "yangi so'rov" vazifasi menejer ro'yxatida qolmaydi."""
    company, _, manager_headers, _ = await _setup(client_factory)
    async with client_factory() as client:
        first = (
            await client.post(f"{API}/deals", headers=manager_headers, json={"title": "Lid A"})
        ).json()
        second = (
            await client.post(f"{API}/deals", headers=manager_headers, json={"title": "Lid B"})
        ).json()
        stages = await _items(client, "pipeline-stages?limit=200", manager_headers)
    await outbox.relay_all(worker_engine)
    await outbox.relay_all(worker_engine)

    by_code = {s["code"]: s["id"] for s in stages if s["pipeline_id"] == first["pipeline_id"]}
    async with client_factory() as client:
        moved = await client.post(
            f"{API}/deals/{first['id']}/stage",
            headers=manager_headers,
            json={"stage_id": by_code["contacted"]},
        )
        assert moved.status_code == 200, moved.text
        reasons = await _items(client, "lost-reasons", manager_headers)
        lost = await client.post(
            f"{API}/deals/{second['id']}/stage",
            headers=manager_headers,
            json={"stage_id": by_code["lost"], "lost_reason_id": reasons[0]["id"]},
        )
        assert lost.status_code == 200, lost.text

    async with db_context(tenant_id=company.tenant_id) as session:
        rows = {
            str(t.deal_id): (t.status, t.result)
            for t in await session.scalars(
                select(Task).where(
                    Task.tenant_id == company.tenant_id, Task.rule_code == "new_lead_call"
                )
            )
        }
    assert rows[first["id"]] == ("done", "auto:first_contact")
    assert rows[second["id"]] == ("canceled", "auto:deal_closed")

    # Hodisa kechikib kelsa ham yopilgan bitimga yangi vazifa ochilmaydi.
    async with client_factory() as client:
        third = (
            await client.post(f"{API}/deals", headers=manager_headers, json={"title": "Lid C"})
        ).json()
        await client.post(
            f"{API}/deals/{third['id']}/stage",
            headers=manager_headers,
            json={"stage_id": by_code["contacted"]},
        )
    await outbox.relay_all(worker_engine)
    await outbox.relay_all(worker_engine)
    async with db_context(tenant_id=company.tenant_id) as session:
        late = (
            await session.scalars(
                select(Task).where(
                    Task.tenant_id == company.tenant_id,
                    Task.deal_id == UUID(third["id"]),
                    Task.status == "open",
                    Task.rule_code == "new_lead_call",
                )
            )
        ).all()
    assert late == []


async def test_won_deal_updates_contact_purchase_stats_immediately(
    client_factory: Any, worker_engine: AsyncEngine
) -> None:
    """Yutilgan bitimdan keyin mijoz xaridlari darhol (kunlik ishni kutmasdan) yangilanadi."""
    from platform_core.models.crm import Contact

    company, owner_headers, _, _ = await _setup(client_factory)
    async with client_factory() as client:
        contact = (
            await client.post(
                f"{API}/contacts",
                headers=owner_headers,
                json={"full_name": "Xaridor", "phone": "+998901112233"},
            )
        ).json()
        deal = (
            await client.post(
                f"{API}/deals",
                headers=owner_headers,
                json={"title": "Xarid", "contact_id": contact["id"]},
            )
        ).json()
        stages = await _items(client, "pipeline-stages?limit=200", owner_headers)
        won = next(
            s for s in stages if s["pipeline_id"] == deal["pipeline_id"] and s["kind"] == "won"
        )
        moved = await client.post(
            f"{API}/deals/{deal['id']}/stage", headers=owner_headers, json={"stage_id": won["id"]}
        )
        assert moved.status_code == 200, moved.text
    await outbox.relay_all(worker_engine)
    async with db_context(tenant_id=company.tenant_id) as session:
        stored = await session.get(Contact, UUID(contact["id"]))
        assert stored is not None
        assert stored.purchase_count == 1
        assert stored.first_purchase_at is not None


async def test_date_only_range_filter_covers_whole_local_day(client_factory: Any) -> None:
    """Panel "…gacha" filtriga sana yuboradi: o'sha kun (tenant zonasida) to'liq kiradi."""
    from datetime import datetime, timedelta
    from zoneinfo import ZoneInfo

    _, owner_headers, _, _ = await _setup(client_factory)
    async with client_factory() as client:
        await client.post(f"{API}/deals", headers=owner_headers, json={"title": "Bugungi bitim"})
        today = datetime.now(ZoneInfo("Asia/Tashkent")).date()
        same_day = await _items(client, f"deals?created_at__lte={today.isoformat()}", owner_headers)
        assert any(d["title"] == "Bugungi bitim" for d in same_day)
        yesterday = (today - timedelta(days=1)).isoformat()
        before = await _items(client, f"deals?created_at__lte={yesterday}", owner_headers)
        assert not any(d["title"] == "Bugungi bitim" for d in before)
        from_today = await _items(
            client, f"deals?created_at__gte={today.isoformat()}", owner_headers
        )
        assert any(d["title"] == "Bugungi bitim" for d in from_today)


async def test_list_by_ids_and_unread_notification_count(client: httpx.AsyncClient) -> None:
    """`ids` — bir nechta yozuvni bitta so'rovda (panelda nomlar uchun); o'qilmaganlar soni."""
    company = await make_company()
    owner, _ = await login_owner(client, company)
    ids = []
    for n in range(3):
        created = await client.post(
            f"{API}/contacts",
            headers=owner,
            json={"full_name": f"Mijoz {n}", "phone": f"+99890111220{n}"},
        )
        assert created.status_code == 201, created.text
        ids.append(created.json()["id"])

    picked = await client.get(
        f"{API}/contacts", headers=owner, params={"ids": f"{ids[0]},{ids[2]}"}
    )
    assert picked.status_code == 200, picked.text
    assert {item["id"] for item in picked.json()["items"]} == {ids[0], ids[2]}
    bad = await client.get(f"{API}/contacts", headers=owner, params={"ids": "not-a-uuid"})
    assert bad.status_code == 422

    # Jami soni faqat so'ralganda hisoblanadi va filtrga bo'ysunadi
    plain = await client.get(f"{API}/contacts", headers=owner, params={"limit": 1})
    assert plain.json().get("total") is None and len(plain.json()["items"]) == 1
    counted = await client.get(
        f"{API}/contacts", headers=owner, params={"limit": 1, "with_total": "true"}
    )
    assert counted.json()["total"] == 3 and len(counted.json()["items"]) == 1
    searched = await client.get(
        f"{API}/contacts", headers=owner, params={"q": "Mijoz 2", "with_total": "true"}
    )
    assert searched.json()["total"] == 1

    count = await client.get(f"{API}/notifications/unread-count", headers=owner)
    assert count.status_code == 200 and count.json()["count"] >= 0
