"""Dala savdosi (CLAUDE.md 7.10): qurilish obyektlari xaritasi, tashriflar (GPS, rasm, natija,
keyingi qadam — Mini App'dan, oflayn ham), kunlik marshrut."""

from __future__ import annotations

import math
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import PermissionDenied
from platform_core.models import Tenant
from platform_core.models.crm import Deal, Task
from platform_core.models.sales import SiteObject, Visit
from platform_core.rbac import Principal
from platform_core.schemas.crm import TimelineEntry
from platform_core.schemas.sales import SiteObjectIn, VisitIn
from platform_core.services import audit, contacts, deals, outbox, tasks

SITE_OBJECTS = resources.register(
    resources.ResourceSpec(
        key="site-objects",
        object_type="site_object",
        model=SiteObject,
        fields=SiteObjectIn,
        read="visits.read",
        manage="visits.manage",
        tag="field_sales",
        owner_field="owner_id",
        search=("name", "address"),
        filters=("status", "owner_id", "contact_id", "deal_id"),
    )
)

VISITS = resources.register(
    resources.ResourceSpec(
        key="visits",
        object_type="visit",
        model=Visit,
        fields=VisitIn,
        read="visits.read",
        manage="visits.manage",
        tag="field_sales",
        owner_field="membership_id",
        filters=("deal_id", "contact_id", "site_object_id", "membership_id", "result"),
        ranges=("visited_at",),
        readonly={"membership_id": UUID},
        creatable=False,
        immutable=("client_ref",),
    )
)

_STATUS_BY_RESULT = {
    "met": "visited",
    "not_met": "visited",
    "offer": "offer",
    "contract": "contract",
    "other": "visited",
}
_RANK = {"new": 0, "visited": 1, "offer": 2, "contract": 3}


async def record_visit(
    session: AsyncSession, principal: Principal, data: dict[str, Any]
) -> tuple[Visit, bool]:
    """Tashrif. `client_ref` bo'yicha idempotent: oflayn navbat qayta yuborsa — takror yozilmaydi."""
    if not principal.can("visits.manage"):
        raise PermissionDenied()
    existing = await session.scalar(
        select(Visit).where(
            Visit.tenant_id == principal.tenant_id, Visit.client_ref == data["client_ref"]
        )
    )
    if existing is not None:
        if existing.membership_id != principal.membership_id:
            raise PermissionDenied()
        return existing, False
    deal = None
    if data.get("deal_id"):
        deal = await deals.load_deal(session, principal, data["deal_id"])
        data["contact_id"] = data.get("contact_id") or deal.contact_id
    if data.get("site_object_id"):
        site = await resources.load(session, principal, SITE_OBJECTS, data["site_object_id"])
        new_status = _STATUS_BY_RESULT[data["result"]]
        if _RANK[new_status] > _RANK.get(site.status, 0):
            site.status = new_status
        site.contact_id = site.contact_id or data.get("contact_id")
        site.deal_id = site.deal_id or data.get("deal_id")
    visit = Visit(
        tenant_id=principal.tenant_id,
        membership_id=principal.membership_id,
        created_by=principal.membership_id,
        **data,
    )
    session.add(visit)
    await session.flush()
    if deal is not None:
        await deals.mark_first_contact(session, deal)
    if data.get("next_step") and data.get("next_step_at"):
        await tasks.create_auto_task(
            session,
            tenant_id=principal.tenant_id,
            title=data["next_step"],
            assignee_id=principal.membership_id,
            due_at=data["next_step_at"],
            kind="follow_up",
            contact_id=data.get("contact_id"),
            deal_id=data.get("deal_id"),
            related_type="visit",
            related_id=visit.id,
            dedupe_key=f"visit:{visit.id}:next",
        )
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="visit.recorded",
        object_type="visit",
        object_id=visit.id,
        new={"result": visit.result, "deal_id": str(visit.deal_id or "")},
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type="visit.recorded",
        payload={
            "id": str(visit.id),
            "result": visit.result,
            "owner_id": str(principal.membership_id),
        },
    )
    return visit, True


def _distance_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lng1, lat2, lng2 = map(math.radians, (*a, *b))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    )
    return 6371 * 2 * math.asin(math.sqrt(h))


async def route_plan(
    session: AsyncSession,
    principal: Principal,
    day: date,
    *,
    start_lat: Decimal | None = None,
    start_lng: Decimal | None = None,
) -> list[dict[str, Any]]:
    """Kunlik marshrut: shu kunga "tashrif" vazifalari va o'z obyektlari, eng yaqin qo'shni tartibida."""
    tenant = await session.get(Tenant, principal.tenant_id)
    tz = ZoneInfo(tenant.timezone if tenant else "UTC")
    day_start = datetime.combine(day, time(), tz)
    planned = (
        await session.scalars(
            select(Task).where(
                Task.tenant_id == principal.tenant_id,
                Task.assignee_id == principal.membership_id,
                Task.kind == "visit",
                Task.status == "open",
                Task.due_at >= day_start,
                Task.due_at < day_start + timedelta(days=1),
            )
        )
    ).all()
    deal_ids = [t.deal_id for t in planned if t.deal_id]
    objects = (
        await session.scalars(
            select(SiteObject).where(
                SiteObject.tenant_id == principal.tenant_id,
                SiteObject.deleted_at.is_(None),
                SiteObject.status.in_(("new", "visited", "offer")),
                or_(
                    SiteObject.owner_id == principal.membership_id,
                    *([SiteObject.deal_id.in_(deal_ids)] if deal_ids else []),
                ),
            )
        )
    ).all()
    stops: list[dict[str, Any]] = [
        {
            "site_object_id": str(o.id),
            "name": o.name,
            "lat": float(o.lat),
            "lng": float(o.lng),
            "status": o.status,
            "task_id": next(
                (str(t.id) for t in planned if t.deal_id and t.deal_id == o.deal_id), None
            ),
        }
        for o in objects
    ]
    if not stops:
        return []
    current: tuple[float, float] = (
        (float(start_lat), float(start_lng))
        if start_lat is not None and start_lng is not None
        else (float(stops[0]["lat"]), float(stops[0]["lng"]))
    )
    ordered: list[dict[str, Any]] = []
    remaining = stops[:]
    while remaining:
        here = current
        nearest = min(
            remaining, key=lambda s: _distance_km(here, (float(s["lat"]), float(s["lng"])))
        )
        point = (float(nearest["lat"]), float(nearest["lng"]))
        nearest["distance_km"] = round(_distance_km(current, point), 2)
        ordered.append(nearest)
        current = point
        remaining.remove(nearest)
    return ordered


@contacts.timeline_source
async def _visit_timeline(
    session: AsyncSession, principal: Principal, contact_id: UUID
) -> list[TimelineEntry]:
    if not principal.can("visits.read"):
        return []
    rows = (
        await session.scalars(
            select(Visit)
            .where(Visit.tenant_id == principal.tenant_id, Visit.contact_id == contact_id)
            .limit(100)
        )
    ).all()
    return [
        TimelineEntry(
            at=v.visited_at,
            kind=f"visit.{v.result}",
            object_type="visit",
            object_id=v.id,
            title=v.notes or v.result,
            data={"lat": str(v.lat), "lng": str(v.lng)},
        )
        for v in rows
    ]


def utc_now() -> datetime:
    return datetime.now(UTC)


__all__ = ["SITE_OBJECTS", "VISITS", "Deal", "record_visit", "route_plan"]
