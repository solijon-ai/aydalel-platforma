"""Tenant sozlamalari: standart qiymatlar + shablon + tenant o'zgartirgani.

Sozlanadigan qoida (muddat, foiz, chegaralar) kodga yozilmaydi — shu yerdan o'qiladi.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.models import Tenant

DEFAULTS: dict[str, Any] = {
    # Katalog: kategoriya kodi → tarjima qilingan nom ({"granite": {"uz": ..., "ru": ...}}).
    "product_categories": {},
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
    # Oylik PDF hisobot: oyning 1-kuni shu soatda (tenant vaqti), o'tgan oy uchun (7.6).
    "monthly_report_hour": 9,
    "weekly_report_weekday": 1,
    # Retention (7.16)
    "risk_interval_multiplier": 1.5,
    "churn_interval_multiplier": 3,
    # Xavf ostidagi mijozga avtomatik shaxsiy taklif ({"uz": "...{name}..."}); None — yuborilmaydi.
    "retention_offer": None,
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
    # Yangi so'rovni kimga berish (7.17): shu rollardagi eng kam band xodimga.
    "lead_roles": ["manager"],
    # Mijozlar boti (7.3): bot faqat shu matnlarga va katalogga tayanadi.
    "ai_assistant": {"delivery": "", "discounts": "", "credit": ""},
    "smart_assignment": False,
    # Mas'ulsiz qolgan yangi so'rovlar: menejer paydo bo'lishi bilan oxirgi shuncha kundagilari
    # avtomatik taqsimlanadi (0 — o'chirilgan).
    "auto_assign_unowned_days": 14,
    # Bitimni ochiq bosqichga o'tkazishda kelajakdagi "keyingi qadam" majburiy (7.17).
    "next_step_required": False,
    # KPI: oyning shu kunidan keyin rejadan orqada qolish haqida ogohlantirish.
    "kpi_alert_day": 10,
    # Dala savdosi xaritasi (7.10): obyekt hali bo'lmaganda xarita shu joydan ochiladi.
    # Platforma standarti — O'zbekiston; kompaniya o'z shahrini (lat, lng, zoom) kiritadi.
    "map_center": {"lat": 41.3, "lng": 64.5, "zoom": 6},
    # Panel menyusi: rol kodi → shu rol menyusida ko'rsatilmaydigan bo'limlar. Ruxsat emas —
    # menyuni soddalashtirish: sahifa havola orqali ochiladi, huquqlar o'zgarmaydi.
    "menu_hidden": {},
    # Sayt (9-bo'lim): aloqa ma'lumotlari, ishonch raqamlari (mijoz tasdiqlagani).
    "site": {},
    # "Mening hovlim" (7.18): zonalar va mos mahsulotlar — shablondan; bo'sh bo'lsa o'chiq.
    "yard_planner": {},
    # Tenderlar va ko'rgazmalar (7.14)
    "tender_reminder_days": [3, 1],
    # Yangi lot haqida xabar (va direktor ekranidagi "qaror kutayotgan" soni) shu bahodan
    # (1–10) boshlab. Pastroq baholi lotlar ham to'liq ro'yxatda qoladi.
    "tender_min_score": 6,
    "tender_checklist": [
        "Texnik topshiriqni o'qish",
        "Smeta va narx",
        "Hujjatlar (litsenziya, sertifikat, ma'lumotnomalar)",
        "Kafolat ta'minoti",
        "Arizani topshirish",
    ],
    # Kompaniyaning o'z INN: tender g'oliblari arxivida o'zimizni ajratish uchun.
    "own_inn": "",
    "event_reminder_days": [90, 60, 30],
    # Eksport kalkulyatori va hujjatlar (7.15): qiymatlar tenant sozlamasida.
    "export": {
        "packaging_per_m2": 1.5,
        "insurance_pct": 0.5,
        "container_m2": 500,
        "freight_per_container": {"default": 3000},
        "fx_due_days": 180,
        "certificates": [],
        "seller": {},
    },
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


def is_own_public_key(tenant_id: UUID, key: Any) -> bool:
    """Kalit shu tenantning ommaviy fayliga ishora qiladimi (`tenants/{id}/public/...`)."""
    return (
        isinstance(key, str)
        and key.startswith(f"tenants/{tenant_id}/public/")
        and ".." not in key
        and len(key) <= 300
    )


def logo_key(tenant_id: UUID, settings: dict[str, Any] | None) -> str | None:
    """Kompaniya logotipi (`settings.site.logo_key`) — tekshirilgan ommaviy kalit yoki None."""
    site = (settings or {}).get("site")
    key = site.get("logo_key") if isinstance(site, dict) else None
    return key if is_own_public_key(tenant_id, key) else None


def hidden_sections(settings: dict[str, Any] | None, roles: Iterable[str]) -> list[str]:
    """Menyuda yashiriladigan bo'limlar: xodimning HAMMA rolida yashirilganlari.

    Bitta rolida ko'rinadigan bo'lim ikkinchi rol sababli yo'qolib qolmaydi.
    """
    by_role = merged(settings)["menu_hidden"]
    if not isinstance(by_role, dict):
        return []
    hidden = [set(by_role.get(role) or []) for role in roles]
    return sorted(set.intersection(*hidden)) if hidden else []


def _valid_menu(value: Any) -> bool:
    """`menu_hidden` shakli: {rol kodi: [bo'lim kaliti, ...]}."""
    return (
        isinstance(value, dict)
        and len(value) <= 100
        and all(
            isinstance(keys, list)
            and len(keys) <= 300
            and all(isinstance(key, str) and 0 < len(key) <= 64 for key in keys)
            for keys in value.values()
        )
    )


def _same_shape(default: Any, value: Any) -> bool:
    if default is None or value is None:
        return True
    if isinstance(default, bool) or isinstance(value, bool):
        return isinstance(default, bool) and isinstance(value, bool)
    if isinstance(default, int | float) and isinstance(value, int | float):
        return True
    return isinstance(value, type(default))


async def update_settings(
    session: AsyncSession, principal: Any, changes: dict[str, Any]
) -> dict[str, Any]:
    """Tenant sozlamalarini o'zgartirish: faqat ma'lum kalitlar, turi standartga mos."""
    from platform_core.errors import ValidationFailed
    from platform_core.services import audit, outbox

    tenant = await session.get(Tenant, principal.tenant_id)
    if tenant is None:
        raise ValidationFailed()
    current = merged(tenant.settings)
    bad = [
        key
        for key, value in changes.items()
        if key not in current
        or not _same_shape(current[key], value)
        or (key == "menu_hidden" and not _valid_menu(value))
    ]
    if bad:
        raise ValidationFailed("validation.settings", details={"keys": sorted(bad)})
    site = changes.get("site")
    # Logotip — faqat shu kompaniyaning ommaviy fayli (boshqa tenant fayli yoki tashqi manzil emas)
    if (
        isinstance(site, dict)
        and site.get("logo_key") is not None
        and not is_own_public_key(tenant.id, site["logo_key"])
    ):
        raise ValidationFailed("settings.bad_logo")
    old = {k: current.get(k) for k in changes}
    tenant.settings = {**(tenant.settings or {}), **changes}
    await session.flush()
    await audit.record(
        session,
        tenant_id=tenant.id,
        actor=principal,
        action="tenant.settings_updated",
        object_type="tenant",
        object_id=tenant.id,
        old=old,
        new=changes,
    )
    await outbox.emit(
        session,
        tenant_id=tenant.id,
        event_type="tenant.settings_updated",
        payload={"keys": sorted(changes)},
    )
    return merged(tenant.settings)
