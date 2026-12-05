"""Oylik PDF hisobot (CLAUDE.md 7.6): tarkib (marja faqat ruxsat bilan), yaratish va yuklab
olish endpointlari (ruxsat, audit, imzolangan havola), rejali yuborish (egaga Telegram hujjat),
tenant izolyatsiyasi."""

from __future__ import annotations

from datetime import UTC, datetime, time, timedelta
from decimal import Decimal
from urllib.parse import urlparse
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from platform_core.db.session import db_context
from platform_core.models import Tenant
from platform_core.models.ai import StoredFile
from platform_core.models.crm import Notification, PipelineStage
from platform_core.models.reports import MonthlyReport
from platform_core.services import deals, monthly_report
from platform_core.services.accounts import link_telegram
from platform_core.timeutil import tenant_today_for
from platform_workers import reports as worker_reports
from tests.conftest import FakeHttp
from tests.helpers import (
    API,
    Company,
    add_staff,
    audit_actions,
    login_owner,
    login_staff,
    login_with_2fa,
    make_company,
)


async def _previous_month(company: Company) -> str:
    async with db_context(tenant_id=company.tenant_id) as session:
        today = await tenant_today_for(session, company.tenant_id)
    return f"{monthly_report.previous_month(today):%Y-%m}"


async def _won_deal_last_month(company: Company) -> None:
    """O'tgan oyda yutilgan bitim: tushum 1000, foyda 400 (marja ko'rsatkichi uchun)."""
    month = monthly_report.parse_month(await _previous_month(company))
    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        moment = datetime.combine(month + timedelta(days=10), time(12), ZoneInfo(tenant.timezone))
        deal = await deals.create_system_deal(
            session,
            tenant_id=company.tenant_id,
            title="Sinov bitimi",
            contact=None,
            source_id=None,
            owner_id=company.owner_membership_id,
        )
        won = await session.scalar(
            select(PipelineStage).where(
                PipelineStage.tenant_id == company.tenant_id,
                PipelineStage.pipeline_id == deal.pipeline_id,
                PipelineStage.kind == "won",
            )
        )
        assert won is not None
        deal.stage_id, deal.stage_kind = won.id, "won"
        deal.gross_amount = deal.amount = Decimal("1000.00")
        deal.cost_amount, deal.profit_amount = Decimal("600.00"), Decimal("400.00")
        deal.created_at = deal.won_at = deal.closed_at = moment.astimezone(UTC)
        await session.flush()


async def test_report_content_respects_margin_permission() -> None:
    company = await make_company()
    await _won_deal_last_month(company)
    month = monthly_report.parse_month(await _previous_month(company))
    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        full = await monthly_report.build_data(session, tenant, month, show_margin=True)
        plain = await monthly_report.build_data(session, tenant, month, show_margin=False)
    full_kpis, plain_kpis = dict(full.kpis), dict(plain.kpis)
    assert full_kpis["Sotuvlar"] == "1" and "1 000,00 USD" in full_kpis["Tushum (sotuv)"]
    assert full_kpis["Bitimlar foydasi"] == "400,00 USD" and full_kpis["Marja"] == "40,0%"
    assert "Sof foyda" in full_kpis
    # Marjasiz versiyada foyda, marja, sof foyda va ROAS yo'q.
    assert not {"Bitimlar foydasi", "Marja", "Sof foyda"} & set(plain_kpis)
    channels = next(s for s in plain.sections if s[0] == "Kanallar va reklama")
    assert "ROAS" not in channels[1]
    titles = [s[0] for s in full.sections]
    # Shablonda yoqilgan modullar bo'limlari (ombor, tender, eksport) ham bor.
    assert {"Menejerlar", "Qarzdorlik", "Ombor qoldig'i", "Eksport"} <= set(titles)
    assert full.tips  # "nima bo'ldi → nega → nima qilish" bo'limi bo'sh emas
    pdf = monthly_report.render_pdf(full)
    assert pdf.startswith(b"%PDF-")


async def test_generate_list_download_permissions_and_audit(client: httpx.AsyncClient) -> None:
    company = await make_company()
    await _won_deal_last_month(company)
    month = await _previous_month(company)
    owner, _ = await login_owner(client, company)

    created = await client.post(f"{API}/reports/monthly", headers=owner, json={"month": month})
    assert created.status_code == 201, created.text
    report = created.json()
    assert report["month"] == month and report["includes_margin"] is True
    assert report["trigger"] == "manual" and report["size"] > 1000

    bad = await client.post(f"{API}/reports/monthly", headers=owner, json={"month": "2026-13"})
    assert bad.status_code == 422
    future = await client.post(f"{API}/reports/monthly", headers=owner, json={"month": "2099-01"})
    assert future.status_code == 422

    link = await client.get(f"{API}/reports/monthly/{report['id']}/download", headers=owner)
    assert link.status_code == 200, link.text
    url = urlparse(link.json()["url"])
    pdf = await client.get(f"{url.path}?{url.query}")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF-")
    async with db_context(tenant_id=company.tenant_id) as session:
        stored = (
            await session.scalars(select(StoredFile).where(StoredFile.purpose == "monthly_report"))
        ).one()
    assert stored.key.startswith(f"tenants/{company.tenant_id}/reports/")

    # Qayta yaratish oldingisini almashtiradi (ro'yxatda bitta).
    again = await client.post(f"{API}/reports/monthly", headers=owner, json={"month": month})
    assert again.status_code == 201
    listed = await client.get(f"{API}/reports/monthly", headers=owner)
    assert [r["id"] for r in listed.json()] == [again.json()["id"]]

    # Admin: marja ruxsati yo'q — o'zi yaratgani marjasiz, egasining hisobotini ko'rmaydi/ololmaydi.
    _, admin_email = await add_staff(company, ["admin"])
    admin, _ = await login_with_2fa(client, admin_email)
    mine = await client.post(f"{API}/reports/monthly", headers=admin, json={"month": month})
    assert mine.status_code == 201 and mine.json()["includes_margin"] is False
    visible = await client.get(f"{API}/reports/monthly", headers=admin)
    assert [r["id"] for r in visible.json()] == [mine.json()["id"]]
    forbidden = await client.get(
        f"{API}/reports/monthly/{again.json()['id']}/download", headers=admin
    )
    assert forbidden.status_code == 403

    # Menejer: direktor hisobotlari unga yopiq.
    _, manager_email = await add_staff(company, ["manager"])
    manager = await login_staff(client, manager_email)
    assert (await client.get(f"{API}/reports/monthly", headers=manager)).status_code == 403
    denied = await client.post(f"{API}/reports/monthly", headers=manager, json={"month": month})
    assert denied.status_code == 403

    actions = [a.action for a in await audit_actions(company.tenant_id)]
    assert actions.count("report.monthly_generated") == 3
    assert "report.monthly_downloaded" in actions

    # Boshqa kompaniya egasi bu hisobot ID'si bilan hech narsa ololmaydi.
    other = await make_company()
    other_owner, _ = await login_owner(client, other)
    stolen = await client.get(
        f"{API}/reports/monthly/{again.json()['id']}/download", headers=other_owner
    )
    assert stolen.status_code == 404


async def test_scheduled_report_is_sent_to_owner_once(fake_http: FakeHttp) -> None:
    company = await make_company()
    await _won_deal_last_month(company)
    async with db_context(account_id=company.owner_account_id) as session:
        assert await link_telegram(session, company.owner_account_id, 700100200) == "linked"
    async with db_context(tenant_id=company.tenant_id) as session:
        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        tz = ZoneInfo(tenant.timezone)
        today = await tenant_today_for(session, company.tenant_id)
    first = today.replace(day=1)
    early = datetime.combine(first, time(6), tz)  # soat 9 dan oldin — hali emas
    on_time = datetime.combine(first, time(10), tz)
    late = datetime.combine(first + timedelta(days=5), time(10), tz)  # 1–3-kundan keyin — yo'q

    async with db_context(tenant_id=company.tenant_id) as session:
        assert await worker_reports.monthly(session, company.tenant_id, now=early) == 0
        assert await worker_reports.monthly(session, company.tenant_id, now=late) == 0
        assert await worker_reports.monthly(session, company.tenant_id, now=on_time) == 1
    async with db_context(tenant_id=company.tenant_id) as session:
        # Takroriy tekshiruv (keyingi soat) — qayta yaratilmaydi va yuborilmaydi.
        assert await worker_reports.monthly(session, company.tenant_id, now=on_time) == 0

    sent = fake_http.sent("sendDocument")
    assert len(sent) == 1
    body = sent[0].content
    assert b"700100200" in body and b"%PDF-" in body
    async with db_context(tenant_id=company.tenant_id) as session:
        item = (await session.scalars(select(MonthlyReport))).one()
        note = (
            await session.scalars(select(Notification).where(Notification.kind == "report.monthly"))
        ).one()
    assert item.trigger == "schedule" and item.includes_margin is True
    assert item.month == f"{monthly_report.previous_month(first):%Y-%m}"
    assert item.sent_at is not None
    # Hujjat yetkazildi — matnli xabarnoma Telegram'ga qayta ketmaydi.
    assert note.delivered_at is not None and note.channel == "telegram"


async def test_monthly_reports_are_tenant_isolated() -> None:
    a, b = await make_company(), await make_company()
    month = monthly_report.parse_month(await _previous_month(a))
    async with db_context(tenant_id=a.tenant_id) as session:
        item, _ = await monthly_report.generate(
            session, a.tenant_id, month, include_margin=True, trigger="manual"
        )
        report_id, file_id = item.id, item.file_id
    async with db_context(tenant_id=b.tenant_id) as session:
        for table in ("monthly_reports", "stored_files"):
            count = await session.execute(
                text(f"SELECT count(*) FROM {table} WHERE tenant_id = :t"), {"t": a.tenant_id}
            )
            assert count.scalar_one() == 0, table
        deleted = await session.execute(
            text("UPDATE monthly_reports SET deleted_at = now() WHERE id = :id"), {"id": report_id}
        )
        assert deleted.rowcount == 0  # type: ignore[attr-defined]
    # B o'z yozuvini A'ning fayliga bog'lay olmaydi (kompozit tashqi kalit).
    with pytest.raises(IntegrityError):
        async with db_context(tenant_id=b.tenant_id) as session:
            session.add(
                MonthlyReport(
                    tenant_id=b.tenant_id,
                    month=f"{month:%Y-%m}",
                    period_start=month,
                    period_end=month,
                    file_id=UUID(str(file_id)),
                )
            )
            await session.flush()
