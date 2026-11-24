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
    export,
    field_sales,
    finance,
    fx,
    gateways,
    imports,
    inbox,
    integrations,
    kpi,
    marketing,
    notifications,
    partner_bot,
    partners,
    public_site,
    radar,
    retention,
    sales_method,
    staff_bot,
    tasks,
    telephony,
    warehouse,
    webhooks,
)
