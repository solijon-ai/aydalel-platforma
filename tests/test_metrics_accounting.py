"""Ko'rsatkichlar hisobi (CLAUDE.md 8): har bir xarajat bir marta, konversiya bitta kogortada.

- Sof foyda: tannarx (`cogs`) va hamkor keshbeki bitim foydasida bor, `ads` turidagi xarajat
  `ad_spend` bilan bir xil pul — ular qayta ayirilmaydi.
- CAC: reklama faqat `ad_spend` orqali; yangi mijoz = birinchi xaridi davrga tushgan kontakt.
- Konversiya: davrda yaratilgan so'rovlardan yutilganlari / so'rovlar (≤ 100%).
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy import update

from platform_core.analytics import metrics
from platform_core.db.session import db_context
from platform_core.models import Tenant
from platform_core.models.crm import Contact, Deal
from tests.helpers import API, Company, login_owner, make_company


async def _items(client: httpx.AsyncClient, path: str, headers: dict[str, str]) -> list[Any]:
    response = await client.get(f"{API}/{path}", headers=headers)
    assert response.status_code == 200, response.text
    return list(response.json()["items"])


async def _deal(
    client: httpx.AsyncClient,
    headers: dict[str, str],
    *,
    won: bool,
    contact_id: str | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {"title": "Bitim"}
    if contact_id:
        body["contact_id"] = contact_id
    created = await client.post(f"{API}/deals", headers=headers, json=body)
    assert created.status_code == 201, created.text
    deal = dict(created.json())
    if won:
        stages = await _items(client, f"pipeline-stages?pipeline_id={deal['pipeline_id']}", headers)
        stage = next(s for s in stages if s["kind"] == "won")
        moved = await client.post(
            f"{API}/deals/{deal['id']}/stage", headers=headers, json={"stage_id": stage["id"]}
        )
        assert moved.status_code == 200, moved.text
        deal = dict(moved.json())
    return deal


async def _expense(
    client: httpx.AsyncClient, headers: dict[str, str], category: str, amount: str
) -> None:
    response = await client.post(
        f"{API}/expenses",
        headers=headers,
        json={
            "category_code": category,
            "amount": amount,
            "currency": "USD",
            "spent_on": date.today().isoformat(),
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["amount_base"] == f"{Decimal(amount):.2f}"


async def _ad_spend(client: httpx.AsyncClient, headers: dict[str, str], spend: str) -> None:
    account = (
        await client.post(
            f"{API}/ad-accounts",
            headers=headers,
            json={"platform": "meta", "external_id": "acc", "name": "Meta", "currency": "USD"},
        )
    ).json()
    campaign = (
        await client.post(
            f"{API}/ad-campaigns",
            headers=headers,
            json={"ad_account_id": account["id"], "external_id": "c1", "name": "Kampaniya"},
        )
    ).json()
    response = await client.post(
        f"{API}/ad-spend",
        headers=headers,
        json={
            "campaign_id": campaign["id"],
            "day": date.today().isoformat(),
            "spend": spend,
            "currency": "USD",
        },
    )
    assert response.status_code == 201, response.text


async def _build(company: Company) -> metrics.Report:
    """Bugunni (har qanday vaqt zonasida) qamrab oladigan qisqa davr."""
    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        period = metrics.custom_period(
            date.today() - timedelta(days=1), date.today() + timedelta(days=1), tenant.timezone
        )
        return await metrics.build(session, company.tenant_id, period)


async def _set_profit(company: Company, deal_id: str, profit: str) -> None:
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Deal)
            .where(Deal.id == UUID(deal_id))
            .values(
                amount=Decimal("1000"),
                gross_amount=Decimal("1000"),
                profit_amount=Decimal(profit),
                currency="USD",
            )
        )


async def _set_first_purchase(company: Company, contact_id: str, at: datetime) -> None:
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Contact).where(Contact.id == UUID(contact_id)).values(first_purchase_at=at)
        )


async def test_net_profit_subtracts_each_cost_once(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    deal = await _deal(client, owner, won=True)
    # Bitim foydasi = sotuv − tannarx − chegirma − keshbek − yetkazish (keshbek va tannarx ichida).
    await _set_profit(company, deal["id"], "500")
    await _ad_spend(client, owner, "100")
    await _expense(client, owner, "ads", "100")  # Meta hisobini to'lash — ad_spend bilan bir pul
    await _expense(client, owner, "raw_material", "300")  # cogs: bitim tannarxida bor
    await _expense(client, owner, "cashback", "50")  # partners.payout: bitim foydasida bor
    await _expense(client, owner, "salary", "200")
    await _expense(client, owner, "field_sales", "40")  # acquisition

    report = await _build(company)
    assert report.totals.profit == Decimal("500.00")
    assert report.ad_spend == Decimal("100.00")
    assert report.expenses == Decimal("690.00")  # ko'rsatish uchun — barcha yozuvlar
    assert report.ads_expenses == Decimal("100.00")
    assert report.cogs_expenses == Decimal("300.00")
    assert report.cashback_expenses == Decimal("50.00")
    assert report.operating_expenses == Decimal("240.00")
    # 500 − (oylik 200 + dala 40) − reklama 100; keshbek, xomashyo va `ads` qayta ayirilmaydi.
    assert report.net_profit == Decimal("160.00")
    # Pul oqimi: xomashyo va keshbek haqiqiy chiqim, `ads` esa ad_spend bilan bir marta.
    assert report.net_cash == (
        report.cash_in - report.refunds - Decimal("590") - Decimal("100")
    ).quantize(Decimal("0.01"))

    out = metrics.report_out(report, show_margin=True, sources={})
    assert out["net_profit"] == "160.00"
    assert out["expenses"] == "690.00"
    hidden = metrics.report_out(report, show_margin=False, sources={})
    assert "net_profit" not in hidden


async def test_cashback_counted_once_even_if_category_kind_changes(
    client: httpx.AsyncClient,
) -> None:
    """Mavjud tenantlarda `cashback` turi `acquisition`; boshqa turga o'zgartirilsa ham bir marta."""
    company = await make_company()
    owner, _ = await login_owner(client, company)
    deal = await _deal(client, owner, won=True)
    await _set_profit(company, deal["id"], "300")
    await _expense(client, owner, "cashback", "30")
    report = await _build(company)
    assert report.net_profit == Decimal("300.00")
    assert report.acquisition_expenses == Decimal("30.00")

    categories = {c["code"]: c for c in await _items(client, "expense-categories", owner)}
    changed = await client.patch(
        f"{API}/expense-categories/{categories['cashback']['id']}",
        headers=owner,
        json={"kind": "other"},
    )
    assert changed.status_code == 200, changed.text
    report = await _build(company)
    assert report.cashback_expenses == Decimal("30.00")
    assert report.net_profit == Decimal("300.00")


async def test_cac_counts_ads_once_and_uses_first_purchase(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    new_buyer = await client.post(f"{API}/contacts", headers=owner, json={"full_name": "Yangi"})
    assert new_buyer.status_code == 201, new_buyer.text
    repeat_buyer = (
        await client.post(f"{API}/contacts", headers=owner, json={"full_name": "Doimiy"})
    ).json()
    await _deal(client, owner, won=True, contact_id=new_buyer.json()["id"])
    await _deal(client, owner, won=True, contact_id=repeat_buyer["id"])
    await _set_first_purchase(company, new_buyer.json()["id"], datetime.now(UTC))
    await _set_first_purchase(company, repeat_buyer["id"], datetime.now(UTC) - timedelta(days=400))

    await _ad_spend(client, owner, "100")
    await _expense(client, owner, "ads", "100")  # ad_spend bilan bir xil pul
    await _expense(client, owner, "field_sales", "40")
    await _expense(client, owner, "cashback", "50")
    await _expense(client, owner, "salary", "500")  # jalb qilish emas

    report = await _build(company)
    assert report.new_customers == 1  # doimiy mijozning birinchi xaridi davrdan oldin
    assert report.acquisition_expenses == Decimal("90.00")
    # (ad_spend 100 + dala 40 + keshbek 50) / 1; `ads` xarajati qayta qo'shilmaydi.
    assert report.cac == Decimal("190.00")
    assert metrics.report_out(report, show_margin=False, sources={})["cac"] == "190.00"


async def test_cac_is_none_without_first_purchases(client: httpx.AsyncClient) -> None:
    """Yutilgan bitim bor, lekin birinchi xarid davrda emas — zaxira hisob yo'q, CAC None."""
    company = await make_company()
    owner, _ = await login_owner(client, company)
    contact = (await client.post(f"{API}/contacts", headers=owner, json={"full_name": "A"})).json()
    await _deal(client, owner, won=True, contact_id=contact["id"])
    await _ad_spend(client, owner, "100")
    report = await _build(company)
    assert report.totals.won == 1
    assert report.new_customers == 0
    assert report.cac is None


async def test_conversion_is_cohort_based_and_capped(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    # Oldin yaratilgan, shu davrda yutilgan ikki bitim: tushumga kiradi, konversiyaga emas.
    old_ids = [(await _deal(client, owner, won=True))["id"] for _ in range(2)]
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Deal)
            .where(Deal.id.in_([UUID(i) for i in old_ids]))
            .values(created_at=datetime.now(UTC) - timedelta(days=40))
        )
    # Shu davr kogortasi: bittasi yutilgan, bittasi ochiq.
    await _deal(client, owner, won=True)
    await _deal(client, owner, won=False)

    report = await _build(company)
    assert report.totals.leads == 2
    assert report.totals.leads_won == 1
    assert report.totals.won == 3  # davrda yopilgan — tushum va o'rtacha bitim shundan
    assert report.totals.conversion == Decimal("0.5000")  # eski hisob: 3 / 2 = 150%
    out = metrics.report_out(report, show_margin=False, sources={})
    assert out["totals"]["conversion"] == "0.5000"
    assert out["totals"]["won"] == 3 and out["totals"]["leads_won"] == 1
    for group in ("by_source", "by_owner", "by_market"):
        for row in out[group]:
            assert row["conversion"] is None or Decimal(row["conversion"]) <= 1


async def test_conversion_zero_when_cohort_has_no_wins(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    old = await _deal(client, owner, won=True)
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Deal)
            .where(Deal.id == UUID(old["id"]))
            .values(created_at=datetime.now(UTC) - timedelta(days=40))
        )
    await _deal(client, owner, won=False)
    report = await _build(company)
    assert (report.totals.leads, report.totals.won) == (1, 1)
    assert report.totals.conversion == Decimal("0.0000")  # eski hisob: 1 / 1 = 100%
