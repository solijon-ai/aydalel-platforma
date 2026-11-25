"""Sotuv metodikasi, KPI va mukofot, telefoniya, dala savdosi endpointlari."""

from __future__ import annotations

import hashlib
import hmac
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ValidationError

from platform_api.deps import PUBLIC, SessionDep, require_permission
from platform_core import resources
from platform_core.db.session import db_context
from platform_core.errors import AuthError, NotFound, ValidationFailed
from platform_core.models import Tenant
from platform_core.rbac import Principal
from platform_core.schemas.analytics import FunnelOut
from platform_core.schemas.sales import (
    KpiMeOut,
    KpiTeamRowOut,
    RouteStopOut,
    ScriptOut,
    ScriptStepIn,
    TelephonyEvent,
    VisitIn,
)
from platform_core.services import (
    field_sales,
    integrations,
    kpi,
    sales_method,
    telephony,
)

router = APIRouter(tags=["sales"])

DealsRead = Annotated[Principal, Depends(require_permission("deals.read"))]
DealsManage = Annotated[Principal, Depends(require_permission("deals.manage"))]
KpiRead = Annotated[Principal, Depends(require_permission("kpi.read"))]
BonusManage = Annotated[Principal, Depends(require_permission("bonus.manage"))]
VisitsManage = Annotated[Principal, Depends(require_permission("visits.manage"))]
VisitsRead = Annotated[Principal, Depends(require_permission("visits.read"))]
SalesRead = Annotated[Principal, Depends(require_permission("sales_method.read"))]

VisitOut: Any = field_sales.VISITS.out_schema


@router.get("/deals/{deal_id}/script", response_model=ScriptOut)
async def deal_script(deal_id: UUID, session: SessionDep, principal: DealsRead) -> ScriptOut:
    """Bitim uchun sotuv skripti (CLOSER yoki mijoz turiga mos playbook) va belgilangan qadamlar."""
    return await sales_method.script(session, principal, deal_id)


@router.post("/deals/{deal_id}/script", response_model=ScriptOut)
async def deal_script_step(
    deal_id: UUID, body: ScriptStepIn, session: SessionDep, principal: DealsManage
) -> ScriptOut:
    return await sales_method.set_step(
        session, principal, deal_id, step_code=body.step_code, done=body.done, note=body.note
    )


@router.get("/analytics/funnel", response_model=FunnelOut, response_model_exclude_unset=True)
async def sales_funnel(
    session: SessionDep,
    principal: SalesRead,
    start: date,
    end: date,
    owner_id: UUID | None = None,
) -> dict[str, Any]:
    """So'rov → uchrashuv → bo'ldi (show) → taklif (offer) → sotuv (close) → yig'ilgan pul; tor joy."""
    from platform_core.analytics import metrics
    from platform_core.models.crm import Deal

    tenant = await session.get(Tenant, principal.tenant_id)
    assert tenant is not None  # noqa: S101
    period = metrics.custom_period(start, end, tenant.timezone)
    scoped = await resources.scope_condition(session, principal, "deals.read", Deal.owner_id)
    condition = scoped
    if owner_id is not None:
        condition = (
            Deal.owner_id == owner_id if scoped is None else (scoped & (Deal.owner_id == owner_id))
        )
    return await sales_method.funnel(
        session, tenant.id, period.start, period.end, owner_filter=condition
    )


@router.get("/kpi/me", response_model=KpiMeOut)
async def kpi_me(session: SessionDep, principal: KpiRead, period: date | None = None) -> KpiMeOut:
    """O'z rejasi, fakti, prognozi, reytingi va mukofoti (Mini App)."""
    return await kpi.my_kpi(session, principal, period)


@router.get("/kpi/team", response_model=list[KpiTeamRowOut], response_model_exclude_unset=True)
async def kpi_team(
    session: SessionDep, principal: KpiRead, period: date | None = None
) -> list[dict[str, Any]]:
    return await kpi.team(session, principal, period)


class CountOut(BaseModel):
    count: int


@router.post("/bonuses/calculate", response_model=CountOut)
async def bonuses_calculate(session: SessionDep, principal: BonusManage, period: date) -> CountOut:
    return CountOut(count=await kpi.calculate_bonuses(session, principal, period))


@router.post("/visits", response_model=VisitOut, response_model_exclude_unset=True)
async def create_visit(
    body: VisitIn, response: Response, session: SessionDep, principal: VisitsManage
) -> Any:
    """Tashrif (oflayn navbatdan ham): `client_ref` takror kelsa — o'sha yozuv qaytadi (200)."""
    visit, created = await field_sales.record_visit(session, principal, body.model_dump())
    response.status_code = 201 if created else 200
    return VisitOut.model_validate(resources.serialize(field_sales.VISITS, principal, visit))


@router.get("/visits/route", response_model=list[RouteStopOut], response_model_exclude_unset=True)
async def visit_route(
    session: SessionDep,
    principal: VisitsRead,
    day: date,
    lat: Annotated[Decimal | None, Query(ge=-90, le=90)] = None,
    lng: Annotated[Decimal | None, Query(ge=-180, le=180)] = None,
) -> list[dict[str, Any]]:
    """Kunlik marshrut (eng yaqin qo'shni tartibida)."""
    return await field_sales.route_plan(session, principal, day, start_lat=lat, start_lng=lng)


@router.post("/webhooks/telephony/{tenant_id}/{integration_id}", openapi_extra=PUBLIC)
async def telephony_webhook(
    tenant_id: UUID, integration_id: UUID, request: Request
) -> dict[str, Any]:
    """Telefoniya provayderi hodisasi. Imzo: `X-Signature: sha256=<HMAC(sir, tana)>`."""
    body = await request.body()
    async with db_context(tenant_id=tenant_id) as session:
        try:
            integration = await integrations.get_integration(session, tenant_id, integration_id)
        except NotFound as exc:
            raise AuthError("webhook.bad_signature") from exc
        secret = (
            await integrations.secret_of(session, integration)
            if integration.kind == "telephony"
            else None
        )
        expected = "sha256=" + hmac.new((secret or "").encode(), body, hashlib.sha256).hexdigest()
        if not secret or not hmac.compare_digest(expected, request.headers.get("x-signature", "")):
            raise AuthError("webhook.bad_signature")
        try:
            event = TelephonyEvent.model_validate_json(body)
        except ValidationError as exc:
            raise ValidationFailed("webhook.bad_payload") from exc
        call = await telephony.ingest(session, integration, event)
        await integrations.record_success(session, integration)
        return {"ok": True, "call_id": str(call.id)}


def _now() -> datetime:
    return datetime.now()
