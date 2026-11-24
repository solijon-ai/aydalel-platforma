"""Barcha domen modullarini yuklaydi: resurslar, hodisa obunachilari, shablon bo'limlari
ro'yxatga tushadi. API, worker va botlar ishga tushishda shuni import qiladi."""

from __future__ import annotations

from platform_core.services import (  # noqa: F401
    approvals,
    automation,
    catalog,
    contacts,
    deals,
    imports,
    inbox,
    integrations,
    notifications,
    staff_bot,
    tasks,
    webhooks,
)
