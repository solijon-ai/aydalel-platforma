"""5-qadam: pul, kurs, qarz, ombor, hujjatlar, Payme/Click, direktor ekrani."""

from __future__ import annotations

import base64
import re
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

import httpx
from sqlalchemy import select, update

from platform_core.db.session import db_context
from platform_core.models.crm import Deal, Notification, Task
from platform_core.models.finance import DebtLimit, FxRate, Invoice, Payment, StockBatch
from platform_core.models.radar import Tender
from platform_core.services import dashboard, finance, gateways
from platform_core.timeutil import DEFAULT_TIMEZONE, tenant_today
from platform_workers import handlers
from tests.conftest import FakeHttp
from tests.helpers import API, Company, add_staff, login_owner, login_staff, make_company


def _today() -> date:
    """Server biznes sanasi tenant zonasida (Toshkent) — testlar ham shu sanadan."""
    return tenant_today(DEFAULT_TIMEZONE)


async def _items(client: httpx.AsyncClient, path: str, headers: dict[str, str]) -> list[Any]:
    response = await client.get(f"{API}/{path}", headers=headers)
    assert response.status_code == 200, response.text
    return list(response.json()["items"])


async def _rate(company: Company, currency: str, rate: str, day: date | None = None) -> None:
    async with db_context(tenant_id=company.tenant_id) as session:
        session.add(
            FxRate(
                tenant_id=company.tenant_id,
                currency=currency,
                day=day or _today() - timedelta(days=1),
                rate=Decimal(rate),
                source="manual",
            )
        )


async def _won_deal(
    client: httpx.AsyncClient,
    headers: dict[str, str],
    *,
    amount: str = "1000",
    contact_id: str | None = None,
) -> dict[str, Any]:
    product = await client.post(
        f"{API}/products",
        headers=headers,
        json={
            "sku": f"P-{amount}-{datetime.now().timestamp()}",
            "name": {"uz": "Plitka"},
            "unit_code": "m2",
        },
    )
    lists = {i["code"]: i for i in await _items(client, "price-lists", headers)}
    await client.put(
        f"{API}/prices",
        headers=headers,
        json={
            "price_list_id": lists["cash_usd"]["id"],
            "product_id": product.json()["id"],
            "amount": amount,
        },
    )
    body: dict[str, Any] = {"title": f"Bitim {amount}"}
    if contact_id:
        body["contact_id"] = contact_id
    deal = (await client.post(f"{API}/deals", headers=headers, json=body)).json()
    await client.post(
        f"{API}/deals/{deal['id']}/items",
        headers=headers,
        json={"product_id": product.json()["id"], "quantity": "1"},
    )
    stages = {
        s["code"]: s
        for s in await _items(client, f"pipeline-stages?pipeline_id={deal['pipeline_id']}", headers)
    }
    won = await client.post(
        f"{API}/deals/{deal['id']}/stage", headers=headers, json={"stage_id": stages["won"]["id"]}
    )
    assert won.status_code == 200, won.text
    return dict(won.json())


async def test_payment_in_uzs_converted_with_fixed_rate_and_allocated(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    await _rate(company, "USD", "12500")
    deal = await _won_deal(client, owner, amount="1000")

    paid = await client.post(
        f"{API}/payments",
        headers=owner,
        json={"method": "bank", "amount": "6250000", "currency": "UZS", "deal_id": deal["id"]},
    )
    assert paid.status_code == 201, paid.text
    payment = paid.json()
    assert payment["base_currency"] == "USD"
    assert payment["amount_base"] == "500.00"
    assert Decimal(payment["fx_rate"]) == Decimal("0.00008")
    refreshed = (await client.get(f"{API}/deals/{deal['id']}", headers=owner)).json()
    assert refreshed["paid_amount"] == "500.00"

    # Kurs keyin o'zgarsa ham to'lov yozuvi o'zgarmaydi.
    await _rate(company, "USD", "13000", _today())
    again = (await client.get(f"{API}/payments/{payment['id']}", headers=owner)).json()
    assert again["amount_base"] == "500.00"

    no_rate = await client.post(
        f"{API}/payments", headers=owner, json={"method": "cash", "amount": "10", "currency": "EUR"}
    )
    assert no_rate.status_code == 422
    assert no_rate.json()["error"]["code"] == "finance.no_fx_rate"

    # Taqsimlanmagan to'lov keyin qisman taqsimlanadi.
    loose = (
        await client.post(
            f"{API}/payments",
            headers=owner,
            json={"method": "cash", "amount": "300", "currency": "USD"},
        )
    ).json()
    too_much = await client.post(
        f"{API}/payments/{loose['id']}/allocate",
        headers=owner,
        json={"deal_id": deal["id"], "amount": "301"},
    )
    assert too_much.status_code == 422
    ok = await client.post(
        f"{API}/payments/{loose['id']}/allocate",
        headers=owner,
        json={"deal_id": deal["id"], "amount": "200"},
    )
    assert ok.status_code == 200
    assert (await client.get(f"{API}/deals/{deal['id']}", headers=owner)).json()[
        "paid_amount"
    ] == "700.00"


async def test_expenses_and_invoices(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    await _rate(company, "USD", "12500")
    expense = await client.post(
        f"{API}/expenses",
        headers=owner,
        json={
            "category_code": "ads",
            "amount": "1250000",
            "currency": "UZS",
            "spent_on": _today().isoformat(),
        },
    )
    assert expense.status_code == 201, expense.text
    assert expense.json()["amount_base"] == "100.00"
    unknown = await client.post(
        f"{API}/expenses",
        headers=owner,
        json={
            "category_code": "nope",
            "amount": "1",
            "currency": "USD",
            "spent_on": _today().isoformat(),
        },
    )
    assert unknown.json()["error"]["code"] == "finance.unknown_category"

    deal = await _won_deal(client, owner, amount="800")
    invoice = await client.post(f"{API}/invoices", headers=owner, json={"deal_id": deal["id"]})
    assert invoice.status_code == 201, invoice.text
    data = invoice.json()
    assert data["number"].startswith("INV-") and data["amount"] == "800.00"
    assert data["due_date"] == (_today() + timedelta(days=30)).isoformat()
    second = (
        await client.post(f"{API}/invoices", headers=owner, json={"deal_id": deal["id"]})
    ).json()
    assert second["number"] != data["number"]
    await client.post(
        f"{API}/payments",
        headers=owner,
        json={"method": "cash", "amount": "800", "currency": "USD", "invoice_id": data["id"]},
    )
    paid = (await client.get(f"{API}/invoices/{data['id']}", headers=owner)).json()
    assert paid["status"] == "paid"
    assert (await client.get(f"{API}/deals/{deal['id']}", headers=owner)).json()[
        "paid_amount"
    ] == "800.00"


async def test_overdue_debt_blocks_new_credit_until_approved(client_factory: Any) -> None:
    company = await make_company()
    manager, manager_email = await add_staff(company, ["manager"], name="Menejer")
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        contact = (
            await client.post(
                f"{API}/contacts",
                headers=owner,
                json={"full_name": "Qarzdor", "phone": "+998901234000"},
            )
        ).json()
        old = await _won_deal(client, owner, amount="500", contact_id=contact["id"])
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Deal)
            .where(Deal.id == old["id"])
            .values(won_at=datetime.now(UTC) - timedelta(days=45))
        )
    async with client_factory() as client:
        debts = (await client.get(f"{API}/debts", headers=owner)).json()
        assert debts["items"][0]["bucket"] == "0_30"
        assert debts["items"][0]["overdue_base"] == "500.00"
        assert debts["aging"]["0_30"] == "500.00"

        # Yangi bitim qarzga — muddati o'tgan qarz bor, bloklanadi.
        try:
            await _won_deal(client, owner, amount="300", contact_id=contact["id"])
        except AssertionError as exc:
            assert "credit.overdue" in str(exc)
        else:
            raise AssertionError("qarz bloki ishlamadi")
        deals = await _items(client, f"deals?contact_id={contact['id']}&stage_kind=open", owner)
        blocked = deals[0]
        request = await client.post(
            f"{API}/deals/{blocked['id']}/credit-request",
            headers=owner,
            json={"reason": "Doimiy mijoz"},
        )
        assert request.status_code == 200, request.text
    async with client_factory() as client:
        # Egasi so'radi, egasi tasdiqlay oladi (superuser); keyin yutiladi.
        decided = await client.post(
            f"{API}/approvals/{request.json()['id']}/decide", headers=owner, json={"approve": True}
        )
        assert decided.status_code == 200, decided.text
        stages = {
            s["code"]: s
            for s in await _items(
                client, f"pipeline-stages?pipeline_id={blocked['pipeline_id']}", owner
            )
        }
        won = await client.post(
            f"{API}/deals/{blocked['id']}/stage",
            headers=owner,
            json={"stage_id": stages["won"]["id"]},
        )
        assert won.status_code == 200, won.text
        # Qarz limiti: bloklangan mijoz.
        await client.post(
            f"{API}/debt-limits",
            headers=owner,
            json={
                "contact_id": contact["id"],
                "limit_amount": "100",
                "currency": "USD",
                "blocked": True,
            },
        )
        try:
            await _won_deal(client, owner, amount="50", contact_id=contact["id"])
        except AssertionError as exc:
            assert "credit.blocked" in str(exc)
        manager_headers = await login_staff(client, manager_email)
        assert (await client.get(f"{API}/debts", headers=manager_headers)).status_code == 403


async def test_debtors_per_contact_terms_and_currency(client_factory: Any) -> None:
    """Qarzdorlar ro'yxati: mijozning o'z muddati, standart muddat va boshqa valyutadagi bitim.

    Kurs va muddatlar bitim boshiga emas, bir marta o'qiladi (direktor ekrani tezligi) — natija
    avvalgi `fx.convert` / `credit_term` hisobi bilan bir xil bo'lishi shart.
    """
    company = await make_company()
    await _rate(company, "USD", "12500")
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        contacts = [
            (
                await client.post(
                    f"{API}/contacts",
                    headers=owner,
                    json={"full_name": name, "phone": phone},
                )
            ).json()["id"]
            for name, phone in (("Standart", "+998901230001"), ("Uzoq muddat", "+998901230002"))
        ]
        in_uzs = await _won_deal(client, owner, amount="500", contact_id=contacts[0])
        long_term = await _won_deal(client, owner, amount="800", contact_id=contacts[1])
    async with db_context(tenant_id=company.tenant_id) as session:
        won_at = datetime.now(UTC) - timedelta(days=45)
        await session.execute(
            update(Deal).where(Deal.id.in_((in_uzs["id"], long_term["id"]))).values(won_at=won_at)
        )
        # Bitim so'mda: 6 250 000 so'm / 12 500 = 500 $ (asosiy valyuta — USD)
        await session.execute(
            update(Deal)
            .where(Deal.id == in_uzs["id"])
            .values(currency="UZS", amount=Decimal("6250000"), paid_amount=Decimal("0"))
        )
        session.add(
            DebtLimit(
                tenant_id=company.tenant_id,
                contact_id=contacts[1],
                limit_amount=Decimal("10000"),
                currency="USD",
                term_days=60,
            )
        )
        await session.flush()
        rows = {str(r.contact_id): r for r in await finance.debtors(session, company.tenant_id)}
    standard, extended = rows[contacts[0]], rows[contacts[1]]
    # Standart muddat (30 kun) o'tgan: 45 − 30 = 15 kun
    assert (standard.outstanding_base, standard.overdue_base) == (Decimal("500.00"),) * 2
    assert (standard.max_days_overdue, standard.bucket) == (15, "0_30")
    # Mijozning o'z muddati 60 kun — hali muddati o'tmagan
    assert extended.outstanding_base == Decimal("800.00")
    assert (extended.overdue_base, extended.bucket) == (Decimal("0.00"), "current")


async def test_stock_reservation_prevents_double_sale(client_factory: Any) -> None:
    company = await make_company()
    first, first_email = await add_staff(company, ["manager"], name="M1")
    second, second_email = await add_staff(company, ["manager"], name="M2")
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        product = (
            await client.post(
                f"{API}/products",
                headers=owner,
                json={"sku": "KS-3", "name": {"uz": "KS"}, "unit_code": "m2"},
            )
        ).json()
        batch = await client.post(
            f"{API}/stock-batches",
            headers=owner,
            json={
                "product_id": product["id"],
                "batch_code": "B-01",
                "quantity": "100",
                "unit_code": "m2",
                "cost_price": "18",
            },
        )
        assert batch.status_code == 201, batch.text
        batch_id = batch.json()["id"]
    async with client_factory() as c1:
        h1 = await login_staff(c1, first_email)
        deal1 = (await c1.post(f"{API}/deals", headers=h1, json={"title": "D1"})).json()
        r1 = await c1.post(
            f"{API}/stock/reserve",
            headers=h1,
            json={"deal_id": deal1["id"], "batch_id": batch_id, "quantity": "80"},
        )
        assert r1.status_code == 201, r1.text
        listed = await _items(c1, "stock-batches", h1)
        assert listed[0]["reserved"] == "80.000"
        assert "cost_price" not in listed[0]
    async with client_factory() as c2:
        h2 = await login_staff(c2, second_email)
        deal2 = (await c2.post(f"{API}/deals", headers=h2, json={"title": "D2"})).json()
        r2 = await c2.post(
            f"{API}/stock/reserve",
            headers=h2,
            json={"deal_id": deal2["id"], "batch_id": batch_id, "quantity": "30"},
        )
        assert r2.status_code == 409
        assert r2.json()["error"]["details"]["available"] == "20.000"
        # Boshqa menejerning bronini bo'shata olmaydi.
        foreign = await c2.post(
            f"{API}/reservations/{r1.json()['id']}/release", headers=h2, json={}
        )
        assert foreign.status_code == 404
    async with client_factory() as client:
        delivery = await client.post(
            f"{API}/deliveries",
            headers=owner,
            json={"deal_id": deal1["id"], "cost": "40", "vehicle_type": "kamaz"},
        )
        assert delivery.status_code == 201, delivery.text
        assert (await client.get(f"{API}/deals/{deal1['id']}", headers=owner)).json()[
            "delivery_cost"
        ] == "40.00"
        done = await client.patch(
            f"{API}/deliveries/{delivery.json()['id']}", headers=owner, json={"status": "delivered"}
        )
        assert done.status_code == 200
    async with db_context(tenant_id=company.tenant_id) as session:
        stock = await session.get(StockBatch, batch_id)
    assert stock is not None and stock.quantity == Decimal("20") and stock.reserved == Decimal("0")


async def test_stone_calculator_uses_tenant_settings(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    result = await client.post(
        f"{API}/tools/stone-calculator", headers=owner, json={"area_m2": "300", "thickness_cm": "3"}
    )
    assert result.status_code == 200, result.text
    body = result.json()
    assert body["kg_per_m2"] == "81.00" and body["weight_kg"] == "24300.00"
    assert body["pallets"] == 17 and body["vehicle"] == "fura" and body["vehicles_needed"] == 2
    export = await client.post(
        f"{API}/tools/stone-calculator",
        headers=owner,
        json={"area_m2": "600", "thickness_cm": "2", "export": True},
    )
    assert export.json()["containers"] == 2
    from platform_core.models import Tenant

    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        slug = tenant.slug
    public = await client.post(
        f"{API}/public/{slug}/calculate", json={"area_m2": "10", "thickness_cm": "1.8"}
    )
    assert public.status_code == 200 and public.json()["kg_per_m2"] == "48.60"
    # Boshqa sohada (stone_tools yoqilmagan) kalkulyator yo'q.
    school = await make_company("services")
    async with db_context(tenant_id=school.tenant_id) as session:
        school_tenant = await session.get(Tenant, school.tenant_id)
        assert school_tenant is not None
    missing = await client.post(
        f"{API}/public/{school_tenant.slug}/calculate", json={"area_m2": "1", "thickness_cm": "1"}
    )
    assert missing.status_code == 404


async def test_quote_document_is_escaped_and_numbered(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    product = (
        await client.post(
            f"{API}/products",
            headers=owner,
            json={"sku": "X", "name": {"uz": "<script>alert(1)</script>"}, "unit_code": "m2"},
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
    deal = (await client.post(f"{API}/deals", headers=owner, json={"title": "Q"})).json()
    await client.post(
        f"{API}/deals/{deal['id']}/items",
        headers=owner,
        json={"product_id": product["id"], "quantity": "5"},
    )
    quote = await client.post(
        f"{API}/quotes/from-deal",
        headers=owner,
        json={"deal_id": deal["id"], "lang": "ru", "offer_codes": ["color_guarantee"]},
    )
    assert quote.status_code == 201, quote.text
    assert quote.json()["number"].startswith("QT-") and quote.json()["total"] == "50.00"
    document = await client.get(f"{API}/quotes/{quote.json()['id']}/document", headers=owner)
    assert document.status_code == 200
    assert "<script>alert(1)</script>" not in document.text
    assert "&lt;script&gt;" in document.text and "Коммерческое предложение" in document.text
    # Mijozga yuboriladigan ko'rinish: tildagi format, xom ISO sana va `50.00` emas.
    assert "50,00" in document.text and "50.00" not in document.text
    assert re.search(r"\d{2}\.\d{2}\.\d{4}", document.text)
    assert not re.search(r"\d{4}-\d{2}-\d{2}", document.text)
    assert "Менеджер" in document.text and "Предложение действует до" in document.text
    assert "default-src 'none'" in document.headers["content-security-policy"]

    # Xuddi shu hujjat serverda PDF bo'lib ham chiqadi (mijozga fayl sifatida yuborish uchun)
    pdf = await client.get(f"{API}/quotes/{quote.json()['id']}/pdf", headers=owner)
    assert pdf.status_code == 200, pdf.text
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF-") and len(pdf.content) > 5_000
    assert re.fullmatch(
        r'attachment; filename="quote-QT-[\w-]+\.pdf"', pdf.headers["content-disposition"]
    )
    missing = await client.get(f"{API}/quotes/{uuid4()}/pdf", headers=owner)
    assert missing.status_code == 404


async def _invoice_uzs(company: Company, amount: str) -> Invoice:
    async with db_context(tenant_id=company.tenant_id) as session:
        number = await finance.next_number(session, company.tenant_id, "inv", "INV")
        invoice = Invoice(
            tenant_id=company.tenant_id,
            number=number,
            amount=Decimal(amount),
            currency="UZS",
            issue_date=_today(),
            due_date=_today(),
        )
        session.add(invoice)
        await session.flush()
        return invoice


async def test_payme_merchant_api_flow(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    await _rate(company, "USD", "12500")
    await client.post(
        f"{API}/integrations",
        headers=owner,
        json={"kind": "payme", "name": "Payme", "secret": "payme-test-key"},
    )
    invoice = await _invoice_uzs(company, "125000")
    url = f"{API}/webhooks/payme/{company.tenant_id}"
    auth = {"Authorization": "Basic " + base64.b64encode(b"Paycom:payme-test-key").decode()}

    async def rpc(
        method: str, params: dict[str, Any], headers: dict[str, str] | None = None
    ) -> dict[str, Any]:
        response = await client.post(
            url, json={"id": 1, "method": method, "params": params}, headers=headers or auth
        )
        assert response.status_code == 200
        return dict(response.json())

    bad_auth = await rpc(
        "CheckPerformTransaction",
        {},
        {"Authorization": "Basic " + base64.b64encode(b"Paycom:x").decode()},
    )
    assert bad_auth["error"]["code"] == -32504
    account = {"invoice": invoice.number}
    assert (await rpc("CheckPerformTransaction", {"amount": 100, "account": account}))["error"][
        "code"
    ] == -31001
    assert (await rpc("CheckPerformTransaction", {"amount": 12_500_000, "account": account}))[
        "result"
    ] == {"allow": True}
    now_ms = int(datetime.now(UTC).timestamp() * 1000)
    created = await rpc(
        "CreateTransaction",
        {"id": "pm-1", "time": now_ms, "amount": 12_500_000, "account": account},
    )
    assert created["result"]["state"] == 1
    busy = await rpc(
        "CreateTransaction",
        {"id": "pm-2", "time": now_ms, "amount": 12_500_000, "account": account},
    )
    assert busy["error"]["code"] == -31099
    performed = await rpc("PerformTransaction", {"id": "pm-1"})
    assert performed["result"]["state"] == 2
    again = await rpc("PerformTransaction", {"id": "pm-1"})
    assert again["result"]["state"] == 2
    status = await rpc("CheckTransaction", {"id": "pm-1"})
    assert status["result"]["state"] == 2 and status["result"]["perform_time"] > 0
    async with db_context(tenant_id=company.tenant_id) as session:
        payments = (await session.scalars(select(Payment))).all()
        paid = await session.get(Invoice, invoice.id)
    assert len(payments) == 1 and payments[0].amount_base == Decimal("10.00")
    assert paid is not None and paid.status == "paid"
    cancel = await rpc("CancelTransaction", {"id": "pm-1", "reason": 5})
    assert cancel["result"]["state"] == -2
    async with db_context(tenant_id=company.tenant_id) as session:
        refunded = await session.get(Invoice, invoice.id)
    assert refunded is not None and refunded.status == "issued"


async def test_click_prepare_complete_with_signature(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    await _rate(company, "USD", "12500")
    await client.post(
        f"{API}/integrations",
        headers=owner,
        json={
            "kind": "click",
            "name": "Click",
            "secret": "click-secret",
            "settings": {"service_id": "77"},
        },
    )
    invoice = await _invoice_uzs(company, "50000")
    base = {
        "click_trans_id": "c-1",
        "service_id": "77",
        "click_paydoc_id": "1",
        "merchant_trans_id": invoice.number,
        "amount": "50000",
        "action": "0",
        "error": "0",
        "error_note": "ok",
        "sign_time": "2026-11-24 10:00:00",
    }
    forged = await client.post(
        f"{API}/webhooks/click/{company.tenant_id}/prepare", data={**base, "sign_string": "x"}
    )
    assert forged.json()["error"] == -1
    prepare_form = {
        **base,
        "sign_string": gateways.click_sign("click-secret", base, complete=False),
    }
    prepared = (
        await client.post(f"{API}/webhooks/click/{company.tenant_id}/prepare", data=prepare_form)
    ).json()
    assert prepared["error"] == 0
    complete = {**base, "action": "1", "merchant_prepare_id": prepared["merchant_prepare_id"]}
    complete["sign_string"] = gateways.click_sign("click-secret", complete, complete=True)
    done = (
        await client.post(f"{API}/webhooks/click/{company.tenant_id}/complete", data=complete)
    ).json()
    assert done["error"] == 0
    repeat = (
        await client.post(f"{API}/webhooks/click/{company.tenant_id}/complete", data=complete)
    ).json()
    assert repeat["error"] == -4
    async with db_context(tenant_id=company.tenant_id) as session:
        assert len((await session.scalars(select(Payment))).all()) == 1


async def test_cbu_rates_sync(fake_http: FakeHttp) -> None:
    company = await make_company()
    fake_http.on(
        "cbu.uz",
        [
            {"Ccy": "USD", "Rate": "12650.55", "Nominal": "1", "Date": "24.11.2026"},
            {"Ccy": "RUB", "Rate": "1610.10", "Nominal": "10", "Date": "24.11.2026"},
            {"Ccy": "XXX", "Rate": "bad", "Date": "x"},
        ],
    )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.sync_fx(session, company.tenant_id) == 2
    async with db_context(tenant_id=company.tenant_id) as session:
        rates = {r.currency: r.rate for r in (await session.scalars(select(FxRate))).all()}
    assert rates == {"USD": Decimal("12650.550000"), "RUB": Decimal("161.010000")}


async def test_director_dashboard_and_daily_report(client_factory: Any) -> None:
    company = await make_company()
    manager, manager_email = await add_staff(company, ["manager"], name="Menejer")
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        await _rate(company, "USD", "12500")
        account = (
            await client.post(
                f"{API}/ad-accounts",
                headers=owner,
                json={"platform": "meta", "external_id": "a", "name": "M", "currency": "USD"},
            )
        ).json()
        campaign = (
            await client.post(
                f"{API}/ad-campaigns",
                headers=owner,
                json={"ad_account_id": account["id"], "external_id": "c1", "name": "Kampaniya"},
            )
        ).json()
        await client.post(
            f"{API}/ad-spend",
            headers=owner,
            json={
                "campaign_id": campaign["id"],
                "day": _today().isoformat(),
                "spend": "100",
                "currency": "USD",
            },
        )
        contact = (
            await client.post(
                f"{API}/contacts",
                headers=owner,
                json={"full_name": "A", "source_id": campaign["source_id"]},
            )
        ).json()
        deal = await _won_deal(client, owner, amount="1000", contact_id=contact["id"])
        await client.post(
            f"{API}/payments",
            headers=owner,
            json={"method": "cash", "amount": "400", "currency": "USD", "deal_id": deal["id"]},
        )
        # So'mdagi ochiq bitim: voronka summasi asosiy valyutaga (USD) o'giriladi.
        open_deal = await client.post(
            f"{API}/deals", headers=owner, json={"title": "Ochiq", "currency": "UZS"}
        )
        assert open_deal.status_code == 201, open_deal.text
        async with db_context(tenant_id=company.tenant_id) as session:
            row = await session.get(Deal, UUID(open_deal.json()["id"]))
            assert row is not None
            row.amount = Decimal("1250000")
        for category, amount in (("rent", "30"), ("ads", "70")):
            expense = await client.post(
                f"{API}/expenses",
                headers=owner,
                json={
                    "category_code": category,
                    "amount": amount,
                    "currency": "USD",
                    "spent_on": _today().isoformat(),
                },
            )
            assert expense.status_code == 201, expense.text

        board = await client.get(
            f"{API}/analytics/director", headers=owner, params={"period": "month"}
        )
        assert board.status_code == 200, board.text
        data = board.json()
        assert data["currency"] == "USD"
        assert data["totals"]["leads"] == 2 and data["totals"]["won"] == 1
        assert data["totals"]["revenue"] == "1000.00"
        assert data["cash_in"] == "400.00" and data["ad_spend"] == "100.00"
        # Foiz yonida oldingi davrning o'zi: qiymatlar va sanalar (bu kompaniyada — nol).
        previous = data["compare"]["previous"]
        assert previous["leads"] == 0 and previous["revenue"] == "0.00"
        assert "profit" in previous and previous["end"] == data["period"]["start"]
        assert data["compare"]["revenue"] is None
        assert data["speed_norm"] == {"warn": 5, "escalate": 15}
        assert data["sales_team"] == 1  # menejer (egasining `*` ruxsati hisoblanmaydi)
        # Ixtiyoriy davr hisobotida sof pul oqimi: kirim − qaytarilgan − xarajat − reklama
        today = _today()
        report = (
            await client.get(
                f"{API}/analytics/report",
                headers=owner,
                params={"start": str(today - timedelta(days=40)), "end": str(today)},
            )
        ).json()
        assert Decimal(report["net_cash"]) == (
            Decimal(report["cash_in"])
            - Decimal(report["refunds"])
            - Decimal(report["expenses"])
            - Decimal(report["ad_spend"])
            + Decimal("70")  # "ads" xarajat yozuvi: reklama puli kabinetdan olingan
        )
        campaign_row = next(r for r in data["by_source"] if r["source_id"] == campaign["source_id"])
        assert campaign_row["spend"] == "100.00" and campaign_row["won"] == 1
        assert "roas" in campaign_row and "profit" in data["totals"]
        pipeline = data["open_pipeline"]
        assert pipeline["count"] == 1 and pipeline["amount"] == "100.00"
        # Asosiy voronkaning bo'sh bosqichlari ham qaytadi; yopilgan bosqichlar — yo'q.
        assert len(pipeline["stages"]) > 1 and pipeline["stages"][0]["count"] == 1
        assert sum(s["count"] for s in pipeline["stages"]) == 1
        assert data["plan"] is None
        plan = await client.post(
            f"{API}/kpi-plans",
            headers=owner,
            json={
                "period": _today().replace(day=1).isoformat(),
                "metric": "revenue",
                "target": "4000",
            },
        )
        assert plan.status_code == 201, plan.text
        for label in ("month", "today"):  # reja har doim joriy oy bo'yicha
            planned = (
                await client.get(
                    f"{API}/analytics/director", headers=owner, params={"period": label}
                )
            ).json()["plan"]
            assert planned["target"] == "4000.00" and planned["fact"] == "1000.00"
            assert Decimal(planned["forecast"]) >= Decimal("1000")

        manager_headers = await login_staff(client, manager_email)
        assert (
            await client.get(f"{API}/analytics/director", headers=manager_headers)
        ).status_code == 403

    async with db_context(tenant_id=company.tenant_id) as session:
        assert await dashboard.refresh_aggregates(session, company.tenant_id) >= 1
        assert await dashboard.daily_report(session, company.tenant_id, force=True) == 1
        note = (
            await session.scalars(select(Notification).where(Notification.kind == "report.daily"))
        ).one()
    assert note.membership_id == company.owner_membership_id
    assert note.params["won"] == "1"
    async with client_factory() as client:
        trend = await client.get(f"{API}/analytics/trend", headers=owner)
        assert trend.status_code == 200
        points = trend.json()
        assert sum(day["leads"] for day in points) == 2
        # Chiqim = ijara 30 + reklama kabineti 100; "ads" xarajat yozuvi ikki marta hisoblanmaydi.
        assert sum(Decimal(day["outflow"]) for day in points) == Decimal("130")
        # Oraliqdagi har bir kun — ma'lumotsizlari nol bilan.
        assert len(points) == 30 and points[-1]["day"] == _today().isoformat()
        assert sum(1 for p in points if p["leads"] == 0 and p["revenue"] == "0.00") >= 28
        months = (
            await client.get(
                f"{API}/analytics/trend", headers=owner, params={"days": 365, "group": "month"}
            )
        ).json()
        assert len(months) in (12, 13) and all(m["day"].endswith("-01") for m in months)
        assert sum(m["leads"] for m in months) == 2
        weeks = (
            await client.get(
                f"{API}/analytics/trend", headers=owner, params={"days": 90, "group": "week"}
            )
        ).json()
        assert all(date.fromisoformat(w["day"]).weekday() == 0 for w in weeks)
        assert sum(w["leads"] for w in weeks) == 2
        bad = await client.get(f"{API}/analytics/trend", headers=owner, params={"group": "hour"})
        assert bad.status_code == 422


async def test_director_radar_and_funnel(client: httpx.AsyncClient) -> None:
    """Radar: faqat ochiq, muddati o'tmagan va shu kompaniyaning lotlari; ruxsatsiz — null."""
    company, other = await make_company(), await make_company()
    owner, _ = await login_owner(client, company)
    await _rate(company, "USD", "12500")
    now = datetime.now(UTC)

    async def lots(target: Company, *rows: dict[str, Any]) -> None:
        async with db_context(tenant_id=target.tenant_id) as session:
            for i, row in enumerate(rows):
                values = {"deadline_at": now + timedelta(days=5), "score": 7, **row}
                session.add(
                    Tender(
                        tenant_id=target.tenant_id,
                        source_code="manual",
                        external_id=f"x{i}",
                        **values,
                    )
                )

    await lots(
        company,
        {"title": "Eng mos", "amount": Decimal("125000000"), "score": 9, "region": "Navoiy"},
        {"title": "Qatnashamiz", "amount": Decimal("1000"), "currency": "USD", "score": 3}
        | {"status": "participating"},
        {"title": "Kursi yo'q", "amount": Decimal("500"), "currency": "CNY"},
        {"title": "Summasiz", "amount": None},
        {"title": "O'tkazib yuborilgan", "amount": Decimal("9"), "status": "skipped"},
        {"title": "Muddati o'tgan", "amount": Decimal("9"), "deadline_at": now - timedelta(days=1)},
        {"title": "O'chirilgan", "amount": Decimal("9"), "deleted_at": now},
    )
    await lots(other, {"title": "Begona", "amount": Decimal("777")})
    await client.post(f"{API}/deals", headers=owner, json={"title": "So'rov"})

    async def board() -> dict[str, Any]:
        response = await client.get(f"{API}/analytics/director", headers=owner)
        assert response.status_code == 200, response.text
        return dict(response.json())

    data = await board()
    radar = data["radar"]
    # 125 000 000 so'm / 12 500 = 10 000 USD, ustiga 1 000 USD; kursi yo'q lot qo'shilmaydi.
    assert radar["count"] == 4 and radar["amount"] == "11000.00"
    assert [lot["title"] for lot in radar["lots"][:2]] == ["Qatnashamiz", "Eng mos"]
    best = radar["lots"][1]
    assert best["amount"] == "10000.00" and best["score"] == 9 and best["region"] == "Navoiy"
    assert best["days_left"] in (4, 5) and best["participating"] is False
    amounts = {lot["title"]: lot["amount"] for lot in radar["lots"]}
    assert amounts["Kursi yo'q"] is None and amounts["Summasiz"] is None
    assert "CNY" in data["fx_missing"]
    funnel = data["funnel"]
    assert [s["code"] for s in funnel["stages"]] == ["leads", "scheduled", "held", "offered", "won"]
    assert funnel["stages"][0]["count"] == 1 and funnel["bottleneck"] is None

    tenant = (await client.get(f"{API}/tenant", headers=owner)).json()
    modules = [m for m in tenant["enabled_modules"] if m != "radar"]
    off = await client.patch(f"{API}/tenant", headers=owner, json={"enabled_modules": modules})
    assert off.status_code == 200, off.text
    assert (await board())["radar"] is None


async def test_payment_reminders_create_tasks(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    deal = await _won_deal(client, owner, amount="200")
    invoice = (
        await client.post(
            f"{API}/invoices",
            headers=owner,
            json={
                "deal_id": deal["id"],
                "due_date": (_today() + timedelta(days=3)).isoformat(),
            },
        )
    ).json()
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await finance.schedule_reminders(session, company.tenant_id) == 1
        assert await finance.schedule_reminders(session, company.tenant_id) == 0
        tasks = (await session.scalars(select(Task).where(Task.kind == "payment"))).all()
    assert len(tasks) == 1 and invoice["number"] in tasks[0].title


async def test_product_with_stock_cannot_be_deleted(client_factory: Any) -> None:
    company = await make_company()
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        product = (
            await client.post(
                f"{API}/products",
                headers=owner,
                json={"sku": "DEL-1", "name": {"uz": "D"}, "unit_code": "m2"},
            )
        ).json()
        batch = await client.post(
            f"{API}/stock-batches",
            headers=owner,
            json={
                "product_id": product["id"],
                "batch_code": "B-DEL",
                "quantity": "5",
                "unit_code": "m2",
            },
        )
        assert batch.status_code == 201, batch.text
        # Qoldiq bor — o'chirilmaydi, partiya "egasiz" qolmaydi
        blocked = await client.delete(f"{API}/products/{product['id']}", headers=owner)
        assert blocked.status_code == 409, blocked.text
        assert blocked.json()["error"]["code"] == "catalog.product_has_stock"
        # Qoldiq chiqarilgach o'chiriladi
        emptied = await client.patch(
            f"{API}/stock-batches/{batch.json()['id']}", headers=owner, json={"quantity": "0"}
        )
        assert emptied.status_code == 200, emptied.text
        deleted = await client.delete(f"{API}/products/{product['id']}", headers=owner)
        assert deleted.status_code == 204, deleted.text
