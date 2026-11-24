"""Tenant sozlamalari: standart qiymatlar + shablon + tenant o'zgartirgani.

Sozlanadigan qoida (muddat, foiz, chegaralar) kodga yozilmaydi — shu yerdan o'qiladi.
"""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.models import Tenant

DEFAULTS: dict[str, Any] = {
    # Mijozlar
    "phone_country_code": "998",
    "attribution": "last_non_direct",
    "rethink_reminder_days": 2,
    "repeat_purchase_days": 60,
    # Narx va chegirma
    "max_discount_pct": 10,
    "price_change_threshold_pct": 30,
    # Javob tezligi (7.2, 7.17)
    "sla_minutes": 15,
    "speed_to_lead_warn_minutes": 5,
    "speed_to_lead_escalate_minutes": 15,
    "work_hours": {"start": "09:00", "end": "18:00", "weekdays": [1, 2, 3, 4, 5, 6]},
    # Hisobotlar
    "daily_report_hour": 19,
    "weekly_report_weekday": 1,
    # Retention (7.16)
    "risk_interval_multiplier": 1.5,
    "churn_interval_multiplier": 3,
    # Qarz (7.11)
    "default_credit_term_days": 30,
    "block_on_overdue": True,
    # Hamkorlar (7.12)
    "points_per_unit": 1,
    "points_unit": "quantity",
    "partner_levels": [
        {"code": "silver", "min_points": 0, "cashback_pct": 2},
        {"code": "gold", "min_points": 1000, "cashback_pct": 3},
    ],
    # Mukofot (7.4)
    "bonus_scheme": {"fixed_months": 3, "base": "profit", "percent": 5},
    # Tenderlar va ko'rgazmalar (7.14)
    "tender_reminder_days": [3, 1],
    "event_reminder_days": [90, 60, 30],
}


def merged(stored: dict[str, Any] | None) -> dict[str, Any]:
    result = dict(DEFAULTS)
    result.update(stored or {})
    return result


async def get_settings_for(session: AsyncSession, tenant_id: UUID) -> dict[str, Any]:
    stored = (
        await session.execute(select(Tenant.settings).where(Tenant.id == tenant_id))
    ).scalar_one_or_none()
    return merged(stored)


async def get_value(session: AsyncSession, tenant_id: UUID, key: str) -> Any:
    return (await get_settings_for(session, tenant_id))[key]
