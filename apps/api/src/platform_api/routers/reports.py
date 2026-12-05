"""Oylik PDF hisobotlar (CLAUDE.md 7.6): ro'yxat, tanlangan oy uchun yaratish, yuklab olish
(vaqtli imzolangan havola). Marjali hisobot faqat `finance.view_margin` egasiga ko'rinadi."""

from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends

from platform_api.deps import SessionDep, require_permission
from platform_core.rbac import Principal
from platform_core.schemas.reports import MonthlyReportIn, MonthlyReportOut, SignedLinkOut
from platform_core.services import monthly_report

router = APIRouter(prefix="/reports/monthly", tags=["analytics"])

Director = Annotated[Principal, Depends(require_permission("analytics.director"))]
ReportsManage = Annotated[Principal, Depends(require_permission("reports.manage"))]


@router.get("", response_model=list[MonthlyReportOut])
async def list_monthly_reports(session: SessionDep, principal: Director) -> list[dict[str, Any]]:
    return await monthly_report.list_reports(session, principal)


@router.post("", response_model=MonthlyReportOut, status_code=201)
async def create_monthly_report(
    body: MonthlyReportIn, session: SessionDep, principal: ReportsManage
) -> dict[str, Any]:
    """Tanlangan oy uchun PDF (qayta yaratilsa — oldingisi almashtiriladi). Auditga yoziladi."""
    item = await monthly_report.generate_for(session, principal, body.month)
    rows = await monthly_report.list_reports(session, principal)
    return next(r for r in rows if r["id"] == item.id)


@router.get("/{report_id}/download", response_model=SignedLinkOut)
async def monthly_report_link(
    report_id: UUID, session: SessionDep, principal: Director
) -> SignedLinkOut:
    return SignedLinkOut(url=await monthly_report.download_link(session, principal, report_id))
