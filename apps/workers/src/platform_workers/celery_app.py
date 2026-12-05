"""Celery ilovasi. Ishga tushirish:

    celery -A platform_workers.celery_app worker -B --loglevel=INFO

Prod'da beat alohida va bitta nusxada ishlaydi.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

from celery import Celery
from celery.schedules import crontab
from celery.signals import setup_logging

from platform_core.config import get_settings
from platform_core.logging import configure_logging
from platform_core.observability import init_sentry

settings = get_settings()
init_sentry("workers")  # SENTRY_DSN + sentry_sdk bo'lsa; aks holda no-op

app = Celery("platform", broker=settings.redis_url, include=["platform_workers.tasks"])
app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_backend=None,
    task_ignore_result=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    timezone="UTC",
    enable_utc=True,
    broker_connection_retry_on_startup=True,
    # Beat holati (har vazifaning oxirgi ishga tushgan vaqti). Prod'da doimiy hajmda
    # (CELERY_BEAT_SCHEDULE, compose.prod.yaml) — aks holda har deploy'da oraliqlar nolga qaytadi.
    # Dev'da: vaqtinchalik papka (ilova root emas, ilova papkasiga yoza olmaydi).
    beat_schedule_filename=os.environ.get("CELERY_BEAT_SCHEDULE")
    or str(Path(tempfile.gettempdir()) / "celerybeat-schedule"),
    beat_schedule={
        "relay-outbox": {"task": "platform.relay_outbox", "schedule": 10.0},
        "inbox-sla": {"task": "platform.inbox_sla", "schedule": 60.0},
        "integrations-health": {"task": "platform.integrations_health", "schedule": 3600.0},
        "sync-ads": {"task": "platform.sync_ads", "schedule": 3 * 3600.0},
        "sync-fx": {"task": "platform.sync_fx", "schedule": 4 * 3600.0},
        "payment-reminders": {"task": "platform.payment_reminders", "schedule": 6 * 3600.0},
        "refresh-aggregates": {"task": "platform.refresh_aggregates", "schedule": 3600.0},
        "daily-report": {"task": "platform.daily_report", "schedule": 3600.0},
        "expire-reservations": {"task": "platform.expire_reservations", "schedule": 3600.0},
        "speed-to-lead": {"task": "platform.speed_to_lead", "schedule": 60.0},
        # Kunlik vazifalar aniq soatda (crontab, UTC: enable_utc=True). Toshkent = UTC+5.
        # Har vazifa ichida tenant vaqt zonasi bo'yicha sana/hafta kuni tekshiriladi.
        # 09:00 Toshkent — dushanba kuni ish boshida (vazifa o'zi faqat dushanbada yuboradi)
        "kpi-alerts": {"task": "platform.kpi_alerts", "schedule": crontab(hour=4, minute=0)},
        # 02:30 Toshkent — tunda, yuklama kam paytda
        "retention": {"task": "platform.retention", "schedule": crontab(hour=21, minute=30)},
        # 00:05 Toshkent — kuniga bir marta; har vaqt zonasidagi tenant o'z 1-yanvarini aynan bir
        # marta ko'radi (vazifa tenant sanasini tekshiradi)
        "partners-year": {"task": "platform.partners_year", "schedule": crontab(hour=19, minute=5)},
        "sync-content": {"task": "platform.sync_content", "schedule": 12 * 3600.0},
        "sync-audiences": {
            "task": "platform.sync_audiences",
            "schedule": crontab(hour=22, minute=30),
        },
        "collect-tenders": {"task": "platform.collect_tenders", "schedule": 15 * 60.0},
        "radar-reminders": {"task": "platform.radar_reminders", "schedule": 6 * 3600.0},
        "export-control": {"task": "platform.export_control", "schedule": 3600.0},
        "weekly-summary": {"task": "platform.weekly_summary", "schedule": 3600.0},
        # Oylik PDF: har soat tekshiriladi, tenant vaqtida 1-kuni sozlamadagi soatdan keyin bir marta
        "monthly-report": {"task": "platform.monthly_report", "schedule": crontab(minute=20)},
    },
)


@setup_logging.connect
def _configure_logging(**_: object) -> None:
    configure_logging()
