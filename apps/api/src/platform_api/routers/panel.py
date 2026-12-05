"""Veb-panel yordamchilari: ekran tavsiyalari ("raqam + sabab + tavsiya") va shablon ma'lumoti.

Ruxsatlar — tegishli ekran bilan bir xil: KPI → `kpi.read`, hisobotlar va kampaniyalar →
`analytics.read`, qarzdorlar → `credit.read`, mijoz turlari → `crm.read`. Marjaga oid tavsiyalar
servisda `finance.view_margin` bilan kesiladi.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from platform_api.deps import SessionDep, require_permission
from platform_core.rbac import Principal
from platform_core.services import advice

router = APIRouter(tags=["panel"])

KpiRead = Annotated[Principal, Depends(require_permission("kpi.read"))]
Analyst = Annotated[Principal, Depends(require_permission("analytics.read"))]
CreditRead = Annotated[Principal, Depends(require_permission("credit.read"))]
CrmRead = Annotated[Principal, Depends(require_permission("crm.read"))]


class AdviceItemOut(BaseModel):
    code: str
    severity: Literal["high", "medium", "low"]
    params: dict[str, str | int | None]


class AdviceOut(BaseModel):
    screen: str
    currency: str
    items: list[AdviceItemOut]


class ContactKindOut(BaseModel):
    code: str
    name: dict[str, str] | None = None


@router.get("/advice/kpi", response_model=AdviceOut)
async def advice_kpi(
    session: SessionDep, principal: KpiRead, period: date | None = None
) -> dict[str, Any]:
    """KPI: kim, qaysi ko'rsatkichda rejadan orqada (oy oxiri prognozi bo'yicha) va nima qilish."""
    return await advice.for_kpi(session, principal, period)


@router.get("/advice/reports", response_model=AdviceOut)
async def advice_reports(
    session: SessionDep, principal: Analyst, start: date, end: date
) -> dict[str, Any]:
    """Hisobotlar: voronkaning tor joyi (show/offer/close), yig'ilgan pul, javob tezligi."""
    return await advice.for_reports(session, principal, start, end)


@router.get("/advice/campaigns", response_model=AdviceOut)
async def advice_campaigns(
    session: SessionDep, principal: Analyst, start: date, end: date
) -> dict[str, Any]:
    """Kampaniyalar: so'rov narxi (CPL) va ROAS tenant o'rtachasiga nisbatan → oshirish/to'xtatish."""
    return await advice.for_campaigns(session, principal, start, end)


@router.get("/advice/debts", response_model=AdviceOut)
async def advice_debts(session: SessionDep, principal: CreditRead) -> dict[str, Any]:
    """Qarzdorlar: muddat guruhlari va eng katta qarzdorlar bo'yicha amallar."""
    return await advice.for_debts(session, principal)


@router.get("/meta/contact-kinds", response_model=list[ContactKindOut])
async def contact_kinds(session: SessionDep, principal: CrmRead) -> list[dict[str, Any]]:
    """Shu kompaniyaning mijoz turlari: sozlama/shablon + bazada ishlatilganlari."""
    return await advice.contact_kinds(session, principal)
