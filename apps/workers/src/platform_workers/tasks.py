"""Fon vazifalari. Mantiq `platform_core.services` da; bu yerda faqat ishga tushirish."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable

from sqlalchemy.ext.asyncio import AsyncEngine

from platform_core.config import get_settings
from platform_core.db.session import create_engine
from platform_core.services import (
    assignment,
    dashboard,
    export,
    finance,
    inbox,
    integrations,
    jobs,
    kpi,
    outbox,
    partners,
    radar,
    retention,
    sales_method,
    warehouse,
)
from platform_workers import handlers
from platform_workers import reports as monthly_reports
from platform_workers.celery_app import app


def run_with_worker_engine[T](job: Callable[[AsyncEngine], Awaitable[T]]) -> T:
    """Async servisni Celery vazifasi ichida ishga tushiradi.

    Har chaqiruvda yangi event loop ochiladi, shuning uchun ulanishlar hovuzi saqlanmaydi
    (NullPool). Baza roli — `app_worker`: tenantlar ro'yxatini ko'radi, qolganida RLS amal qiladi.
    """
    settings = get_settings()

    async def runner() -> T:
        engine = create_engine(settings.database_worker_url or settings.database_url, pooled=False)
        try:
            return await job(engine)
        finally:
            await engine.dispose()

    return asyncio.run(runner())


@app.task(name="platform.relay_outbox")
def relay_outbox() -> int:
    """Kutayotgan domen hodisalarini obunachilarga yetkazadi (har 10 soniyada)."""
    return run_with_worker_engine(outbox.relay_all)


def _tenant_job(job: jobs.TenantJob, name: str) -> int:
    return run_with_worker_engine(lambda engine: jobs.for_each_tenant(engine, job, name=name))


@app.task(name="platform.inbox_sla")
def inbox_sla() -> int:
    """Javobsiz suhbatlar: SLA buzilsa menejerga, keyin rahbarga ogohlantirish (har daqiqa)."""
    return _tenant_job(inbox.check_sla, "inbox_sla")


@app.task(name="platform.integrations_health")
def integrations_health() -> int:
    """24 soat ma'lumot kelmagan ulanishlar (har soat)."""
    return _tenant_job(integrations.check_staleness, "integrations_health")


@app.task(name="platform.sync_ads")
def sync_ads() -> int:
    """Meta va Google Ads xarajati (har 3 soatda, oxirgi 3 kun qayta tortiladi)."""
    return _tenant_job(handlers.sync_ads, "sync_ads")


@app.task(name="platform.sync_fx")
def sync_fx() -> int:
    """CBU kurslari (har kuni, bir necha marta — kurs kech e'lon qilinsa ham tushadi)."""
    return _tenant_job(handlers.sync_fx, "sync_fx")


@app.task(name="platform.payment_reminders")
def payment_reminders() -> int:
    return _tenant_job(finance.schedule_reminders, "payment_reminders")


@app.task(name="platform.refresh_aggregates")
def refresh_aggregates() -> int:
    return _tenant_job(dashboard.refresh_aggregates, "refresh_aggregates")


@app.task(name="platform.daily_report")
def daily_report() -> int:
    """Egaga kunlik hisobot: har soat tekshiriladi, tenant sozlamasidagi soatda yuboriladi."""
    return _tenant_job(dashboard.daily_report, "daily_report")


@app.task(name="platform.expire_reservations")
def expire_reservations() -> int:
    return _tenant_job(warehouse.expire_reservations, "expire_reservations")


@app.task(name="platform.speed_to_lead")
def speed_to_lead() -> int:
    """Mas'ulsiz yangi so'rovlarni taqsimlash, so'ng aloqa kechiksa: menejerga, keyin rahbarga
    (har daqiqa)."""
    assigned = _tenant_job(assignment.assign_unowned, "assign_unowned")
    return assigned + _tenant_job(sales_method.check_speed_to_lead, "speed_to_lead")


@app.task(name="platform.kpi_alerts")
def kpi_alerts() -> int:
    return _tenant_job(kpi.behind_plan_alerts, "kpi_alerts")


@app.task(name="platform.retention")
def retention_job() -> int:
    """Mijozlar holati (xavf ostida / ketgan), keyingi bosqich takliflari (har kuni)."""
    total = _tenant_job(retention.run, "retention")
    return total + _tenant_job(retention.next_stage_offers, "next_stage_offers")


@app.task(name="platform.partners_year")
def partners_year() -> int:
    return _tenant_job(partners.reset_year, "partners_year")


@app.task(name="platform.sync_content")
def sync_content() -> int:
    return _tenant_job(handlers.sync_content, "sync_content")


@app.task(name="platform.sync_audiences")
def sync_audiences() -> int:
    """Meta Custom Audiences: savdo ma'lumotidan (retention hisobidan keyin, har kuni)."""
    return _tenant_job(handlers.sync_audiences, "sync_audiences")


@app.task(name="platform.collect_tenders")
def collect_tenders() -> int:
    """Tender portallari (har bir manba o'z oralig'ida: 1–2 soat)."""
    return _tenant_job(handlers.collect_tenders, "collect_tenders")


@app.task(name="platform.radar_reminders")
def radar_reminders() -> int:
    total = _tenant_job(radar.reminders, "tender_reminders")
    return total + _tenant_job(radar.event_reminders, "event_reminders")


@app.task(name="platform.export_control")
def export_control() -> int:
    """Valyuta tushumi muddati nazorati va outbound xatlar."""
    total = _tenant_job(export.fx_receipt_control, "fx_receipt")
    return total + _tenant_job(handlers.send_sequences, "email_sequences")


@app.task(name="platform.weekly_summary")
def weekly_summary() -> int:
    """Haftalik AI xulosa (dushanba 09:00 tenant vaqti): natija + 3 muammo + 3 tavsiya."""
    return _tenant_job(handlers.weekly_summary, "weekly_summary")


@app.task(name="platform.monthly_report")
def monthly_report() -> int:
    """Oylik PDF hisobot: har soat tekshiriladi, oyning 1-kuni (tenant vaqti) yaratib egaga yuboradi."""
    return _tenant_job(monthly_reports.monthly, "monthly_report")
