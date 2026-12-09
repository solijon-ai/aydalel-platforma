"""Ma'lumot importlari va vaqtga bog'liq qoidalar: ombor qoldig'i va tannarx (1C profili, sinov
rejimi), bank ko'chirmasi (idempotent, taklif → buxgalter tasdig'i), LinkedIn statistikasi,
GPS'siz tashrif, `automation_rules` dagi vaqt qoidalari, tenant sanasi (UTC emas)."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import select, text, update
from sqlalchemy.exc import DBAPIError

from platform_core.analytics import metrics
from platform_core.db.session import db_context
from platform_core.errors import ValidationFailed
from platform_core.models.ads import SocialStatsDaily
from platform_core.models.crm import AutomationRule, AutomationRun, Deal, Notification, Task
from platform_core.models.finance import Expense, ExpenseCategory, Payment, StockBatch
from platform_core.services import automation, catalog, finance, imports, sales_method
from tests.helpers import (
    API,
    add_staff,
    audit_actions,
    login_owner,
    login_staff,
    login_with_2fa,
    make_company,
)


async def _product(client: httpx.AsyncClient, headers: dict[str, str], sku: str) -> str:
    response = await client.post(
        f"{API}/products",
        headers=headers,
        json={"sku": sku, "name": {"uz": f"Granit {sku}"}, "unit_code": "m2"},
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def _upload(
    client: httpx.AsyncClient,
    headers: dict[str, str],
    entity: str,
    content: bytes,
    *,
    profile: str | None = None,
    filename: str = "fayl.csv",
) -> httpx.Response:
    data = {"entity": entity, **({"profile": profile} if profile else {})}
    return await client.post(
        f"{API}/imports",
        headers=headers,
        data=data,
        files={"file": (filename, content, "text/csv")},
    )


async def _commit(
    client: httpx.AsyncClient,
    headers: dict[str, str],
    job: dict[str, Any],
    **options: Any,
) -> dict[str, Any]:
    response = await client.post(
        f"{API}/imports/{job['id']}/commit",
        headers=headers,
        json={"mapping": job["mapping"], "options": options},
    )
    assert response.status_code == 200, response.text
    return dict(response.json())


# --- Qiymatlarni o'qish ---


def test_amount_and_date_parsing() -> None:
    assert imports.parse_amount("1 234 567,89") == Decimal("1234567.89")
    assert imports.parse_amount("1,234.50") == Decimal("1234.50")
    assert imports.parse_amount("1.234,50") == Decimal("1234.50")
    assert imports.parse_amount("-500") == Decimal("-500")
    assert imports.parse_date("01.12.2026") == date(2026, 12, 1)
    assert imports.parse_date("2026-12-01 00:00:00") == date(2026, 12, 1)
    with pytest.raises(ValidationFailed):
        imports.parse_amount("abc")
    with pytest.raises(ValidationFailed):
        imports.parse_amount("NaN")
    with pytest.raises(ValidationFailed):
        imports.parse_date("ertaga")


# --- Ombor qoldig'i (1C kunlik profili) ---


async def test_stock_import_dry_run_profile_and_daily_update(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    await _product(client, owner, "KS-3")
    await _product(client, owner, "BD-2")
    # 1C "Остатки" eksporti: ruscha sarlavhalar, nuqta-vergul.
    day1 = "Артикул;Склад;Партия;Количество;Ед. изм.\nKS-3;Navoiy;P-1;120,5;m2\nBD-2;Navoiy;P-7;40;m2\nKS-3;Navoiy;P-1;1;m2\nXX-0;Navoiy;;5;m2\n"
    upload = await _upload(client, owner, "stock", day1.encode())
    assert upload.status_code == 201, upload.text
    job = upload.json()
    assert job["mapping"] == {
        "Артикул": "sku",
        "Склад": "location",
        "Партия": "batch_code",
        "Количество": "quantity",
        "Ед. изм.": "unit",
    }

    dry = await _commit(client, owner, job, dry_run=True)
    assert dry["status"] == "preview" and dry["options"]["dry_run"] is True
    assert (dry["created_count"], dry["skipped_count"]) == (2, 2)
    assert sorted(e["code"] for e in dry["errors"]) == [
        "import.duplicate_in_file",
        "import.unknown_sku",
    ]
    async with db_context(tenant_id=company.tenant_id) as session:
        assert (await session.scalars(select(StockBatch))).all() == []  # sinov — yozilmadi

    done = await _commit(client, owner, job, profile="1c_daily", update_existing=True)
    assert done["status"] == "done" and done["created_count"] == 2
    assert done["options"]["profile"] == "1c_daily"

    # Ertasi kuni: ustunlar boshqacha nomlangan (1C sozlamasi), profil moslashtirishni eslaydi.
    day2 = "Артикул;Склад;Партия;Количество;Ед. изм.\nKS-3;Navoiy;P-1;100;m2\n"
    again = (await _upload(client, owner, "stock", day2.encode(), profile="1c_daily")).json()
    assert again["mapping"] == job["mapping"] and again["options"]["profile"] == "1c_daily"
    second = await _commit(client, owner, again, update_existing=True)
    assert second["updated_count"] == 1
    async with db_context(tenant_id=company.tenant_id) as session:
        batch = await session.scalar(select(StockBatch).where(StockBatch.batch_code == "P-1"))
    assert batch is not None and batch.quantity == Decimal("100")
    profiles = await client.get(
        f"{API}/imports/profiles", headers=owner, params={"entity": "stock"}
    )
    assert [p["profile"] for p in profiles.json()] == ["1c_daily"]
    assert "stock_batch.imported" in {a.action for a in await audit_actions(company.tenant_id)}


async def test_import_kinds_follow_permissions(client: httpx.AsyncClient) -> None:
    company = await make_company()
    _, keeper_email = await add_staff(company, ["warehouse"])
    _, manager_email = await add_staff(company, ["manager"])
    keeper = await login_staff(client, keeper_email)
    kinds = (await client.get(f"{API}/imports/kinds", headers=keeper)).json()["entities"]
    assert "stock" in kinds and "costs" not in kinds and "contacts" not in kinds
    # Omborchi tannarx yuklay olmaydi (finance.view_margin yo'q).
    denied = await _upload(client, keeper, "costs", b"sku;tannarx\nKS-3;10\n")
    assert denied.status_code == 403
    manager = await login_staff(client, manager_email)
    assert (await _upload(client, manager, "costs", b"sku;tannarx\nKS-3;10\n")).status_code == 403
    assert (await client.get(f"{API}/imports/bank/matches", headers=manager)).status_code == 403


# --- Tannarx ---


async def test_cost_import_builds_history(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    product_id = await _product(client, owner, "KS-3")
    content = (
        "Артикул;Себестоимость;Валюта;Дата\nKS-3;12,40;USD;01.01.2026\nKS-3;13,10;USD;01.06.2026\n"
    )
    job = (await _upload(client, owner, "costs", content.encode())).json()
    assert set(job["mapping"].values()) == {"sku", "cost_price", "currency", "valid_from"}
    result = await _commit(client, owner, job)
    assert result["created_count"] == 2, result["errors"]
    async with db_context(tenant_id=company.tenant_id) as session:
        latest = await catalog.latest_cost(session, company.tenant_id, UUID(product_id), "USD")
    assert latest == Decimal("13.10")
    # Qayta yuklash: shu sanalar bor — o'tkazib yuboriladi (dublikat yozilmaydi).
    again = await _commit(
        client, owner, (await _upload(client, owner, "costs", content.encode())).json()
    )
    assert (again["created_count"], again["skipped_count"]) == (0, 2)
    assert "product_cost.imported" in {a.action for a in await audit_actions(company.tenant_id)}


async def test_product_import_types_attributes_by_field(client: httpx.AsyncClient) -> None:
    """Fayldagi "1,8" — son maydoniga son bo'lib tushadi (matn rad etilmaydi); noto'g'ri son —
    shu qator aniq xato bilan rad etiladi, qolganlari yuklanadi."""
    company = await make_company()
    owner, _ = await login_owner(client, company)
    content = (
        "sku,name_uz,category,unit,attr:thickness_cm,attr:finish,attr:size\n"
        'KS-18,"Ko\'k saroy, 1,8 sm",granite,m2,"1,8",polished,600×erkin\n'
        "KS-3,Ko'k saroy 3 sm,granite,m2,3,flamed,600×600\n"
        "KS-X,Noto'g'ri,granite,m2,qalin,polished,600×600\n"
    )
    job = (await _upload(client, owner, "products", content.encode())).json()
    mapping = dict(job["mapping"])
    for header in job["headers"]:
        if header.startswith("attr:"):
            mapping[header] = header
    response = await client.post(
        f"{API}/imports/{job['id']}/commit",
        headers=owner,
        json={"mapping": mapping, "options": {}},
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["created_count"] == 2, result["errors"]
    assert [e["row"] for e in result["errors"]] == [4]
    assert result["errors"][0]["code"] == "validation.custom_fields"
    products = (await client.get(f"{API}/products", headers=owner)).json()["items"]
    by_sku = {p["sku"]: p["attributes"] for p in products}
    assert by_sku["KS-18"]["thickness_cm"] == 1.8
    assert by_sku["KS-3"]["thickness_cm"] == 3
    assert by_sku["KS-3"]["finish"] == "flamed"
    assert by_sku["KS-18"]["size"] == "600×erkin"


async def test_product_sku_is_generated_from_name(client: httpx.AsyncClient) -> None:
    """Artikulni mijoz yozmaydi: nomdan lotincha kod, band bo'lsa raqam qo'shiladi; o'z kodi
    (1C) berilsa — o'sha; tahrirda bo'sh qoldirilsa eskisi saqlanadi."""
    company = await make_company()
    owner, _ = await login_owner(client, company)

    async def create(body: dict[str, Any]) -> dict[str, Any]:
        response = await client.post(f"{API}/products", headers=owner, json=body)
        assert response.status_code == 201, response.text
        return dict(response.json())

    first = await create({"name": {"uz": "Ko'k saroy granit 3 sm"}, "unit_code": "m2"})
    assert first["sku"] == "kok-saroy-granit-3-sm"
    second = await create({"name": {"uz": "Ko'k saroy granit 3 sm"}, "unit_code": "m2"})
    assert second["sku"] == "kok-saroy-granit-3-sm-2"
    russian = await create({"name": {"ru": "Брусчатка 10×20"}, "unit_code": "m2"})
    assert russian["sku"] == "bruschatka-10x20"
    chinese = await create({"name": {"zh": "花岗岩"}, "unit_code": "m2"})
    assert chinese["sku"] == "p"
    own = await create({"sku": "1C-00042", "name": {"uz": "Bordyur"}, "unit_code": "m2"})
    assert own["sku"] == "1C-00042"

    cleared = await client.patch(
        f"{API}/products/{first['id']}",
        headers=owner,
        json={"sku": None, "name": {"uz": "Ko'k saroy 3 sm"}},
    )
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["sku"] == "kok-saroy-granit-3-sm"
    # O'chirilgan mahsulotning kodi yana ishlatiladi (faol mahsulotlar orasida noyob)
    deleted = await client.delete(f"{API}/products/{second['id']}", headers=owner)
    assert deleted.status_code == 204, deleted.text
    third = await create({"name": {"uz": "Ko'k saroy granit 3 sm"}, "unit_code": "m2"})
    assert third["sku"] == "kok-saroy-granit-3-sm-2"


async def test_product_photos_must_be_company_public_files(client: httpx.AsyncClient) -> None:
    """Mahsulot rasmlari saytda ochiq: faqat shu kompaniyaning ommaviy fayllari qabul qilinadi."""
    company = await make_company()
    owner, _ = await login_owner(client, company)
    own_key = f"tenants/{company.tenant_id}/public/2026/12/plitka.jpg"
    created = await client.post(
        f"{API}/products",
        headers=owner,
        json={"name": {"uz": "Plitka"}, "unit_code": "m2", "photo_keys": [own_key]},
    )
    assert created.status_code == 201, created.text
    assert created.json()["photo_keys"] == [own_key]
    for bad in (
        f"tenants/{uuid4()}/public/a.jpg",
        f"tenants/{company.tenant_id}/private/a.jpg",
        f"tenants/{company.tenant_id}/public/../private/a.jpg",
    ):
        response = await client.patch(
            f"{API}/products/{created.json()['id']}", headers=owner, json={"photo_keys": [bad]}
        )
        assert response.status_code == 422, bad
        assert response.json()["error"]["code"] == "catalog.bad_photo_key"
    cleared = await client.patch(
        f"{API}/products/{created.json()['id']}", headers=owner, json={"photo_keys": []}
    )
    assert cleared.status_code == 200 and cleared.json()["photo_keys"] == []


async def test_import_without_sku_matches_products_by_name(client: httpx.AsyncClient) -> None:
    """Excel'da artikul ustuni bo'lmasa: yangi mahsulotga artikul avtomatik, qayta yuklashda
    nomi bo'yicha topiladi (dublikat yo'q); qoldiq va narx ham nomi bo'yicha bog'lanadi."""
    company = await make_company()
    owner, _ = await login_owner(client, company)
    content = b"Nomi;Birlik\nKo'k saroy 3 sm;m2\nBlack Diamond 2 sm;m2\n"
    first = await _commit(client, owner, (await _upload(client, owner, "products", content)).json())
    assert first["created_count"] == 2, first["errors"]
    again = await _commit(client, owner, (await _upload(client, owner, "products", content)).json())
    assert (again["created_count"], again["skipped_count"]) == (0, 2), again["errors"]
    products = (await client.get(f"{API}/products", headers=owner)).json()["items"]
    assert sorted(p["sku"] for p in products) == ["black-diamond-2-sm", "kok-saroy-3-sm"]

    stock = "Номенклатура;Склад;Количество\nKO'K SAROY 3 SM;Navoiy;5\nYo'q mahsulot;Navoiy;1\n"
    job = (await _upload(client, owner, "stock", stock.encode())).json()
    assert job["mapping"]["Номенклатура"] == "name"
    result = await _commit(client, owner, job)
    assert result["created_count"] == 1, result["errors"]
    assert [e["code"] for e in result["errors"]] == ["import.unknown_sku"]

    # Bir xil nomli ikki mahsulot — qaysi biri ekani noaniq, qator rad etiladi
    twin = await client.post(
        f"{API}/products",
        headers=owner,
        json={"name": {"uz": "Black Diamond 2 sm"}, "unit_code": "m2"},
    )
    assert twin.status_code == 201, twin.text
    ambiguous_file = b"Nomi;Ombor;Qoldiq\nBlack Diamond 2 sm;Navoiy;3\n"
    ambiguous = await _commit(
        client, owner, (await _upload(client, owner, "stock", ambiguous_file)).json()
    )
    assert [e["code"] for e in ambiguous["errors"]] == ["import.ambiguous_product"]


# --- Bank ko'chirmasi ---


async def test_bank_statement_import_is_idempotent_and_suggests_matches(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    _, accountant_email = await add_staff(company, ["accountant"])
    firm = await client.post(
        f"{API}/companies", headers=owner, json={"name": "Qurilish MChJ", "inn": "301234567"}
    )
    assert firm.status_code == 201, firm.text
    invoice = await client.post(
        f"{API}/invoices",
        headers=owner,
        json={"amount": "1500.00", "currency": "USD", "company_id": firm.json()["id"]},
    )
    assert invoice.status_code == 201, invoice.text
    number = invoice.json()["number"]
    accountant, _ = await login_with_2fa(client, accountant_email)
    statement = (
        "Номер документа,Дата,Кредит,Дебет,Валюта,Плательщик,ИНН,Назначение платежа\n"
        f'101,02.12.2026,"1 500,00",,USD,Qurilish MChJ,301234567,"Oplata po schetu {number}"\n'
        "102,02.12.2026,,250,USD,Ijara,,Ijara to'lovi\n"
        "102,02.12.2026,,250,USD,Ijara,,Takror\n"
    )
    job = (await _upload(client, accountant, "bank", statement.encode())).json()
    assert job["mapping"]["Номер документа"] == "reference"
    assert job["mapping"]["Кредит"] == "credit" and job["mapping"]["Дебет"] == "debit"
    first = await _commit(client, accountant, job)
    assert (first["created_count"], first["skipped_count"]) == (2, 1)
    second = await _commit(
        client, accountant, (await _upload(client, accountant, "bank", statement.encode())).json()
    )
    assert second["created_count"] == 0 and second["skipped_count"] == 3  # idempotent
    async with db_context(tenant_id=company.tenant_id) as session:
        payments = (await session.scalars(select(Payment).where(Payment.provider == "bank"))).all()
    assert sorted((p.direction, p.amount) for p in payments) == [
        ("in", Decimal("1500.00")),
        ("out", Decimal("250.00")),
    ]
    incoming = next(p for p in payments if p.direction == "in")
    assert incoming.fx_date == date(2026, 12, 2)  # tenant kuni, UTC emas
    assert incoming.company_id is not None

    matches = (await client.get(f"{API}/imports/bank/matches", headers=accountant)).json()
    assert len(matches) == 1 and matches[0]["reference"] == "101"
    best = matches[0]["candidates"][0]
    assert best["kind"] == "invoice" and set(best["reasons"]) == {"amount", "reference", "company"}
    # Buxgalter tasdiqlaydi — mavjud taqsimlash amali.
    confirm = await client.post(
        f"{API}/payments/{matches[0]['payment_id']}/allocate",
        headers=accountant,
        json={"invoice_id": best["id"], "amount": "1500.00"},
    )
    assert confirm.status_code == 200, confirm.text
    paid = (await client.get(f"{API}/invoices/{best['id']}", headers=accountant)).json()
    assert paid["status"] == "paid"
    assert (await client.get(f"{API}/imports/bank/matches", headers=accountant)).json() == []


# --- LinkedIn ---


async def test_linkedin_stats_csv_import(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    content = (
        "Date,Total followers,Impressions (total),Unique impressions (organic),"
        "Clicks (total),Reactions (total)\n"
        "12/01/2026,1200,5400,3100,85,140\n"
        "12/02/2026,1210,4300,2600,40,90\n"
    )
    # LinkedIn sanasi oy/kun — bizning ro'yxatda kun.oy; ISO sanalar bilan yuboramiz.
    content = content.replace("12/01/2026", "2026-12-01").replace("12/02/2026", "2026-12-02")
    job = (await _upload(client, owner, "social", content.encode())).json()
    assert job["mapping"]["Total followers"] == "followers"
    assert job["mapping"]["Unique impressions (organic)"] == "reach"
    missing = await _commit(client, owner, job, dry_run=True)
    assert {e["code"] for e in missing["errors"]} == {"import.account_required"}
    done = await _commit(client, owner, job, account_ref="aydalel-group")
    assert done["created_count"] == 2, done["errors"]
    async with db_context(tenant_id=company.tenant_id) as session:
        rows = (
            await session.scalars(select(SocialStatsDaily).order_by(SocialStatsDaily.day))
        ).all()
    assert [(r.platform, r.followers, r.reach, r.website_clicks) for r in rows] == [
        ("linkedin", 1200, 3100, 85),
        ("linkedin", 1210, 2600, 40),
    ]


# --- Tashrif GPS'siz ---


async def test_visit_without_gps_takes_object_location(client: httpx.AsyncClient) -> None:
    company = await make_company()
    _, manager_email = await add_staff(company, ["manager"])
    headers = await login_staff(client, manager_email)
    site = await client.post(
        f"{API}/site-objects",
        headers=headers,
        json={"name": "Obyekt", "lat": "40.100000", "lng": "65.300000"},
    )
    base = {"result": "met", "visited_at": datetime.now(UTC).isoformat()}
    by_object = await client.post(
        f"{API}/visits",
        headers=headers,
        json={
            **base,
            "client_ref": str(uuid4()),
            "site_object_id": site.json()["id"],
            "location_source": "object",
            "lat": "1.0",  # mijoz yuborgani hisobga olinmaydi
            "lng": "1.0",
        },
    )
    assert by_object.status_code == 201, by_object.text
    assert by_object.json()["location_source"] == "object"
    assert Decimal(by_object.json()["lat"]) == Decimal("40.1")
    inferred = await client.post(
        f"{API}/visits",
        headers=headers,
        json={**base, "client_ref": str(uuid4()), "site_object_id": site.json()["id"]},
    )
    assert inferred.json()["location_source"] == "object"
    nowhere = await client.post(
        f"{API}/visits", headers=headers, json={**base, "client_ref": str(uuid4())}
    )
    assert nowhere.status_code == 201
    assert nowhere.json()["location_source"] == "none" and nowhere.json().get("lat") is None
    gps_missing = await client.post(
        f"{API}/visits",
        headers=headers,
        json={**base, "client_ref": str(uuid4()), "location_source": "gps"},
    )
    assert gps_missing.status_code == 422
    assert gps_missing.json()["error"]["code"] == "visits.gps_required"
    legacy = await client.post(
        f"{API}/visits",
        headers=headers,
        json={**base, "client_ref": str(uuid4()), "lat": "40.2", "lng": "65.4"},
    )
    assert legacy.json()["location_source"] == "gps"


# --- Vaqtga bog'liq qoidalar (automation_rules) ---


async def _rule(tenant_id: Any, code: str) -> AutomationRule:
    async with db_context(tenant_id=tenant_id) as session:
        rule = await session.scalar(select(AutomationRule).where(AutomationRule.code == code))
    assert rule is not None
    return rule


async def test_time_rules_seeded_from_template_settings() -> None:
    dealer = await make_company()
    school = await make_company("services")
    assert (await _rule(dealer.tenant_id, "rethink_reminder")).actions[0]["due_in_minutes"] == 2880
    assert (await _rule(school.tenant_id, "rethink_reminder")).actions[0]["due_in_minutes"] == 1440
    warn = await _rule(dealer.tenant_id, "speed_to_lead_warn")
    assert [c["value"] for c in warn.conditions] == [5, 15]
    sla = await _rule(school.tenant_id, "inbox_sla_escalate")
    assert sla.trigger == "schedule.conversation_unanswered"
    assert automation.resolve_settings(
        {"value": {"setting": "sla_minutes", "times": 2}}, {"sla_minutes": 15}
    ) == {"value": 30}


async def test_rethink_reminder_uses_rule_minutes(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    rule = await _rule(company.tenant_id, "rethink_reminder")
    patched = await client.patch(
        f"{API}/automation-rules/{rule.id}",
        headers=owner,
        json={"actions": [{"type": "create_task", "kind": "follow_up", "due_in_minutes": 90}]},
    )
    assert patched.status_code == 200, patched.text
    deal = (await client.post(f"{API}/deals", headers=owner, json={"title": "O'ylaydi"})).json()
    before = datetime.now(UTC)
    response = await client.post(f"{API}/deals/{deal['id']}/rethink", headers=owner, json={})
    assert response.status_code == 200, response.text
    async with db_context(tenant_id=company.tenant_id) as session:
        task = await session.scalar(
            select(Task).where(Task.deal_id == deal["id"], Task.kind == "follow_up")
        )
    assert task is not None and task.due_at is not None
    assert timedelta(minutes=89) < task.due_at - before < timedelta(minutes=91)


async def test_speed_to_lead_minutes_come_from_rules(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    deal = (await client.post(f"{API}/deals", headers=owner, json={"title": "Tez"})).json()
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Deal)
            .where(Deal.id == deal["id"])
            .values(created_at=datetime.now(UTC) - timedelta(minutes=3))
        )
    async with db_context(tenant_id=company.tenant_id) as session:
        # Standart 5 daqiqa: 3 daqiqada hali ogohlantirilmaydi.
        assert await sales_method.check_speed_to_lead(session, company.tenant_id) == 0
        rule = await session.scalar(
            select(AutomationRule).where(AutomationRule.code == "speed_to_lead_warn")
        )
        assert rule is not None
        rule.conditions = [
            {"field": "minutes_waiting", "op": "gte", "value": 2},
            {"field": "minutes_waiting", "op": "lt", "value": 15},
        ]
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await sales_method.check_speed_to_lead(session, company.tenant_id) == 1
        assert await sales_method.check_speed_to_lead(session, company.tenant_id) == 0
        notes = (
            await session.scalars(select(Notification).where(Notification.kind == "sales.speed_1"))
        ).all()
    assert len(notes) == 1 and notes[0].params["title"] == "Tez"
    # Tenant qoidalarni o'chirsa — koddagi eski ogohlantirish qaytib kelmaydi.
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(AutomationRule)
            .where(AutomationRule.trigger == "schedule.deal_no_contact")
            .values(active=False)
        )
        await session.execute(
            update(Deal)
            .where(Deal.id == deal["id"])
            .values(created_at=datetime.now(UTC) - timedelta(minutes=30))
        )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await sales_method.check_speed_to_lead(session, company.tenant_id) == 0


async def test_automation_runs_are_tenant_isolated() -> None:
    first = await make_company()
    second = await make_company()
    rule = await _rule(first.tenant_id, "speed_to_lead_warn")
    async with db_context(tenant_id=first.tenant_id) as session:
        session.add(AutomationRun(tenant_id=first.tenant_id, rule_id=rule.id, dedupe_key="x"))
    async with db_context(tenant_id=second.tenant_id) as session:
        assert (await session.scalars(select(AutomationRun))).all() == []
        with pytest.raises(DBAPIError):  # RLS WITH CHECK yoki tenant ichidagi FK
            async with session.begin_nested():
                await session.execute(
                    text(
                        "INSERT INTO automation_runs (tenant_id, rule_id, dedupe_key) "
                        "VALUES (:t, :r, 'y')"
                    ),
                    {"t": first.tenant_id, "r": rule.id},
                )
    async with db_context(tenant_id=first.tenant_id) as session:
        assert len((await session.scalars(select(AutomationRun))).all()) == 1


# --- Sana va xarajat hisobi ---


async def test_payment_date_uses_tenant_timezone() -> None:
    company = await make_company()
    async with db_context(tenant_id=company.tenant_id) as session:
        # 20:00 UTC = Toshkentda ertasi kun 01:00.
        payment = await finance.record_payment(
            session,
            tenant_id=company.tenant_id,
            data={
                "method": "cash",
                "amount": Decimal("10"),
                "currency": "USD",
                "received_at": datetime(2026, 1, 1, 20, 0, tzinfo=UTC),
            },
        )
    assert payment.fx_date == date(2026, 1, 2)


async def test_deleted_expense_category_is_not_counted_twice() -> None:
    company = await make_company()
    async with db_context(tenant_id=company.tenant_id) as session:
        old = ExpenseCategory(
            tenant_id=company.tenant_id, code="promo", name={"uz": "Promo"}, kind="ads"
        )
        session.add(old)
        await session.flush()
        old.deleted_at = datetime.now(UTC)
        await session.flush()
        session.add(
            ExpenseCategory(
                tenant_id=company.tenant_id, code="promo", name={"uz": "Promo"}, kind="ads"
            )
        )
        session.add(
            Expense(
                tenant_id=company.tenant_id,
                category_code="promo",
                amount=Decimal("100"),
                currency="USD",
                fx_rate=Decimal(1),
                amount_base=Decimal("100"),
                spent_on=date(2026, 3, 10),
            )
        )
    async with db_context(tenant_id=company.tenant_id) as session:
        report = await metrics.build(
            session,
            company.tenant_id,
            metrics.custom_period(date(2026, 3, 1), date(2026, 3, 31), "Asia/Tashkent"),
        )
    assert report.expenses == Decimal("100")
    assert report.ads_expenses == Decimal("100")
