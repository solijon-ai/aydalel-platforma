"""Celery ilovasi. Ishga tushirish:

    celery -A platform_workers.celery_app worker -B --loglevel=INFO

Prod'da beat alohida va bitta nusxada ishlaydi.
"""

from __future__ import annotations

import tempfile
from pathlib import Path

from celery import Celery
from celery.signals import setup_logging

from platform_core.config import get_settings
from platform_core.logging import configure_logging

settings = get_settings()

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
    # Konteynerda ilova root bo'lmagan foydalanuvchi bilan ishlaydi: ilova papkasiga yoza
    # olmaydi, shuning uchun beat holati vaqtinchalik papkada saqlanadi.
    beat_schedule_filename=str(Path(tempfile.gettempdir()) / "celerybeat-schedule"),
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
        "kpi-alerts": {"task": "platform.kpi_alerts", "schedule": 24 * 3600.0},
        "retention": {"task": "platform.retention", "schedule": 24 * 3600.0},
        "partners-year": {"task": "platform.partners_year", "schedule": 24 * 3600.0},
        "sync-content": {"task": "platform.sync_content", "schedule": 12 * 3600.0},
        "collect-tenders": {"task": "platform.collect_tenders", "schedule": 15 * 60.0},
        "radar-reminders": {"task": "platform.radar_reminders", "schedule": 6 * 3600.0},
        "export-control": {"task": "platform.export_control", "schedule": 3600.0},
        "weekly-summary": {"task": "platform.weekly_summary", "schedule": 3600.0},
    },
)


@setup_logging.connect
def _configure_logging(**_: object) -> None:
    configure_logging()
