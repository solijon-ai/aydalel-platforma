"""Tariflar va obuna (CLAUDE.md 11): xodimlar soni va modullar chegarasi, onboarding holati.

Obunasi yo'q tenant (masalan, pilot) — cheklovsiz. Obuna bo'lsa: faol xodimlar soni tarifdan
oshmaydi, faqat tarifga kiruvchi qo'shimcha modullar yoqiladi. To'lov (Payme/Click orqali obuna
to'lash) va white-label ikkinchi pilot kompaniya bilan quriladi (CLAUDE.md 11).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.errors import Conflict, NotFound
from platform_core.models import Membership, Tenant
from platform_core.models.ai import Plan, Subscription
from platform_core.models.crm import Contact, Product
from platform_core.models.inbox import Channel
from platform_core.modules import CORE_MODULES
from platform_core.rbac import Principal
from platform_core.services import audit, outbox

# Tenant sozlamalaridagi ichki kalit: egasining tarif almashtirish so'rovi (admin tasdiqlaydi).
_REQUEST_KEY = "billing_request"


async def current(session: AsyncSession, tenant_id: UUID) -> tuple[Subscription, Plan] | None:
    row = (
        await session.execute(
            select(Subscription, Plan)
            .join(Plan, Plan.code == Subscription.plan_code)
            .where(Subscription.tenant_id == tenant_id, Subscription.status != "canceled")
        )
    ).one_or_none()
    return (row[0], row[1]) if row else None


def seat_limit(subscription: Subscription, plan: Plan) -> int | None:
    if subscription.seats is not None:
        return subscription.seats
    value = plan.limits.get("seats")
    return int(value) if value is not None else None


async def active_seats(session: AsyncSession, tenant_id: UUID) -> int:
    return int(
        await session.scalar(
            select(func.count()).where(
                Membership.tenant_id == tenant_id,
                Membership.status == "active",
                Membership.deleted_at.is_(None),
            )
        )
        or 0
    )


async def assert_seat_available(session: AsyncSession, tenant_id: UUID) -> None:
    found = await current(session, tenant_id)
    if found is None:
        return
    subscription, plan = found
    if subscription.status == "past_due":
        raise Conflict("billing.past_due")
    limit = seat_limit(subscription, plan)
    if limit is not None and await active_seats(session, tenant_id) >= limit:
        raise Conflict("billing.seat_limit", details={"limit": limit})


async def assert_modules_allowed(
    session: AsyncSession, tenant_id: UUID, modules: list[str]
) -> None:
    found = await current(session, tenant_id)
    if found is None:
        return
    allowed = found[1].limits.get("modules")
    if allowed == "*":
        return
    extra = sorted(set(modules) - CORE_MODULES - set(allowed or []))
    if extra:
        raise Conflict(
            "billing.module_not_in_plan", details={"modules": extra, "plan": found[1].code}
        )


async def subscribe(
    session: AsyncSession,
    tenant_id: UUID,
    plan_code: str,
    *,
    status: str = "trial",
    trial_days: int = 14,
) -> Subscription:
    """Platforma administratori (CLI): tenantga tarif biriktirish."""
    plan = await session.scalar(select(Plan).where(Plan.code == plan_code, Plan.active.is_(True)))
    if plan is None:
        raise NotFound()
    found = await current(session, tenant_id)
    now = datetime.now(UTC)
    if found is not None:
        found[0].status, found[0].canceled_at = "canceled", now
        await session.flush()
    subscription = Subscription(
        tenant_id=tenant_id,
        plan_code=plan.code,
        status=status,
        started_at=now,
        period_end=now + timedelta(days=trial_days if status == "trial" else 30),
    )
    session.add(subscription)
    tenant = await session.get(Tenant, tenant_id)
    if tenant is not None and (tenant.settings or {}).get(_REQUEST_KEY):
        tenant.settings = {k: v for k, v in tenant.settings.items() if k != _REQUEST_KEY}
    await session.flush()
    return subscription


async def cancel(session: AsyncSession, tenant_id: UUID) -> None:
    """Obunani olib tashlaydi: kompaniya cheklovsiz rejimga qaytadi (platforma admini)."""
    found = await current(session, tenant_id)
    if found is not None:
        found[0].status, found[0].canceled_at = "canceled", datetime.now(UTC)
    tenant = await session.get(Tenant, tenant_id)
    if tenant is not None and (tenant.settings or {}).get(_REQUEST_KEY):
        tenant.settings = {k: v for k, v in tenant.settings.items() if k != _REQUEST_KEY}
    await session.flush()


async def request_plan(
    session: AsyncSession, principal: Principal, plan_code: str, note: str | None = None
) -> dict[str, Any]:
    """Egasi tarifga o'tishni so'raydi. To'lovli obuna qurilguncha administrator tasdiqlaydi
    (`cli subscribe`). Joriy foydalanish yangi tarifga sig'masa — aniq sabab bilan rad etiladi.
    """
    plan = await session.scalar(select(Plan).where(Plan.code == plan_code, Plan.active.is_(True)))
    tenant = await session.get(Tenant, principal.tenant_id)
    if plan is None or tenant is None:
        raise NotFound()
    problems: list[dict[str, Any]] = []
    seats = await active_seats(session, tenant.id)
    limit = plan.limits.get("seats")
    if limit is not None and seats > int(limit):
        problems.append({"code": "billing.seat_limit", "limit": int(limit), "used": seats})
    allowed = plan.limits.get("modules")
    if allowed != "*":
        extra = sorted(set(tenant.enabled_modules) - CORE_MODULES - set(allowed or []))
        if extra:
            problems.append({"code": "billing.module_not_in_plan", "modules": extra})
    if problems:
        raise Conflict("billing.plan_mismatch", details={"problems": problems})
    request = {
        "plan_code": plan.code,
        "requested_at": datetime.now(UTC).isoformat(),
        "requested_by": str(principal.membership_id),
        "note": (note or "")[:500] or None,
    }
    tenant.settings = {**(tenant.settings or {}), _REQUEST_KEY: request}
    await session.flush()
    await audit.record(
        session,
        tenant_id=tenant.id,
        actor=principal,
        action="billing.plan_requested",
        object_type="tenant",
        object_id=tenant.id,
        new={"plan_code": plan.code},
    )
    await outbox.emit(
        session,
        tenant_id=tenant.id,
        event_type="billing.plan_requested",
        payload={"plan_code": plan.code, "tenant_slug": tenant.slug},
    )
    return request


async def overview(session: AsyncSession, tenant_id: UUID) -> dict[str, Any]:
    found = await current(session, tenant_id)
    seats = await active_seats(session, tenant_id)
    tenant = await session.get(Tenant, tenant_id)
    requested = (tenant.settings or {}).get(_REQUEST_KEY) if tenant is not None else None
    if found is None:
        return {
            "plan": None,
            "status": "unlimited",
            "seats_used": seats,
            "seat_limit": None,
            "requested_plan": requested,
        }
    subscription, plan = found
    return {
        "requested_plan": requested,
        "plan": {
            "code": plan.code,
            "name": plan.name,
            "price_monthly": str(plan.price_monthly),
            "currency": plan.currency,
        },
        "status": subscription.status,
        "period_end": subscription.period_end,
        "seats_used": seats,
        "seat_limit": seat_limit(subscription, plan),
        "modules": plan.limits.get("modules"),
    }


async def plans(session: AsyncSession) -> list[dict[str, Any]]:
    rows = (
        await session.scalars(
            select(Plan).where(Plan.active.is_(True)).order_by(Plan.price_monthly)
        )
    ).all()
    return [
        {
            "code": p.code,
            "name": p.name,
            "price_monthly": str(p.price_monthly),
            "currency": p.currency,
            "limits": p.limits,
        }
        for p in rows
    ]


def has_site_contacts(stored: dict[str, Any] | None) -> bool:
    """`settings.site` da telefon yoki messenjer kiritilganmi (saytda aloqa kanali ko'rinadimi)."""
    site = (stored or {}).get("site")
    if not isinstance(site, dict):
        return False
    phones = site.get("phones") or site.get("phone")
    if isinstance(phones, str):
        phones = [phones]
    has_phone = any(isinstance(p, str) and p.strip() for p in phones or [])
    has_messenger = any(
        isinstance(site.get(k), str) and site[k].strip() for k in ("whatsapp", "telegram")
    )
    return has_phone or has_messenger


async def onboarding(session: AsyncSession, tenant_id: UUID) -> dict[str, Any]:
    """Onboarding (1 kunda ishga tushish): soha → import → kanallar → xodimlar."""
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        raise NotFound()

    async def count(model: Any) -> int:
        return int(
            await session.scalar(
                select(func.count())
                .select_from(model)
                .where(model.tenant_id == tenant_id, model.deleted_at.is_(None))
            )
            or 0
        )

    steps = [
        {"code": "template", "done": bool(tenant.template_key)},
        {"code": "products", "done": await count(Product) > 0},
        {"code": "contacts_import", "done": await count(Contact) > 0},
        {"code": "channels", "done": await count(Channel) > 0},
        {"code": "team", "done": await active_seats(session, tenant_id) > 1},
        # Sayt va hujjatlarda mijoz bog'lana oladigan kamida bitta kanal (telefon yoki messenjer).
        {"code": "site_contacts", "done": has_site_contacts(tenant.settings)},
    ]
    return {"steps": steps, "done": sum(1 for s in steps if s["done"]), "total": len(steps)}
