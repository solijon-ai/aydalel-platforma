"""Barcha domen modullarini yuklaydi: resurslar, hodisa obunachilari, shablon bo'limlari
ro'yxatga tushadi. API, worker va botlar ishga tushishda shuni import qiladi."""

from __future__ import annotations

from platform_core.services import (  # noqa: F401
    ads,
    approvals,
    assignment,
    attribution,
    automation,
    catalog,
    contacts,
    dashboard,
    deals,
    documents,
    finance,
    fx,
    gateways,
    imports,
    inbox,
    integrations,
    notifications,
    public_site,
    staff_bot,
    tasks,
    warehouse,
    webhooks,
)
