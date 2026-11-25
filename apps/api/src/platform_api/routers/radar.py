"""Tender radari, ko'rgazmalar va eksport endpointlari."""

from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi.responses import HTMLResponse

from platform_api.deps import PUBLIC, SessionDep, require_permission
from platform_core import resources
from platform_core.rbac import Principal
from platform_core.schemas.radar import (
    ChecklistIn,
    CompetitorsOut,
    EnrollIn,
    EnrollmentOut,
    EventLeadIn,
    EventLeadOut,
    ExportDocumentIn,
    ExportPriceIn,
    ExportPriceOut,
    TenderDecisionIn,
    TenderResultIn,
)
from platform_core.services import export, radar

router = APIRouter(tags=["radar"])

RadarRead = Annotated[Principal, Depends(require_permission("radar.read"))]
RadarManage = Annotated[Principal, Depends(require_permission("radar.manage"))]
ExportRead = Annotated[Principal, Depends(require_permission("export.read"))]
ExportManage = Annotated[Principal, Depends(require_permission("export.manage"))]
CrmManage = Annotated[Principal, Depends(require_permission("crm.manage"))]

TenderOut: Any = radar.TENDERS.out_schema
DocumentOut: Any = export.DOCUMENTS.out_schema


def _tender(principal: Principal, tender: Any) -> Any:
    return TenderOut.model_validate(resources.serialize(radar.TENDERS, principal, tender))


@router.post(
    "/tenders/{tender_id}/decision", response_model=TenderOut, response_model_exclude_unset=True
)
async def tender_decision(
    tender_id: UUID, body: TenderDecisionIn, session: SessionDep, principal: RadarManage
) -> Any:
    """ "Qatnashamiz" → bitim (tender voronkasi), mas'ul, hujjatlar ro'yxati. "O'tkazib yuboramiz"."""
    tender = await radar.decide(
        session,
        principal,
        tender_id,
        participate=body.participate,
        owner_id=body.owner_id,
        note=body.note,
    )
    return _tender(principal, tender)


@router.post(
    "/tenders/{tender_id}/checklist", response_model=TenderOut, response_model_exclude_unset=True
)
async def tender_checklist(
    tender_id: UUID, body: ChecklistIn, session: SessionDep, principal: RadarManage
) -> Any:
    return _tender(
        principal, await radar.check_item(session, principal, tender_id, body.index, body.done)
    )


@router.post(
    "/tenders/{tender_id}/result", response_model=TenderOut, response_model_exclude_unset=True
)
async def tender_result(
    tender_id: UUID, body: TenderResultIn, session: SessionDep, principal: RadarManage
) -> Any:
    """Ariza topshirildi / yutdi / yutqazdi (+ sabab, bizning narx)."""
    tender = await radar.record_result(
        session,
        principal,
        tender_id,
        status=body.status,
        reason=body.reason,
        our_price=body.our_price,
    )
    return _tender(principal, tender)


@router.get(
    "/analytics/competitors", response_model=CompetitorsOut, response_model_exclude_unset=True
)
async def competitor_analysis(session: SessionDep, principal: RadarRead) -> dict[str, Any]:
    """G'oliblar arxivi: kim qancha va qaysi narxda yutgan, bizning narx bilan farq."""
    return await radar.competitors(session, principal)


@router.post(
    "/events/{event_id}/leads",
    response_model=EventLeadOut,
    status_code=201,
    response_model_exclude_unset=True,
)
async def event_lead(
    event_id: UUID, body: EventLeadIn, session: SessionDep, principal: CrmManage
) -> dict[str, Any]:
    """Ko'rgazma kontakti → mijoz + bitim (+ xatlar ketma-ketligi)."""
    return await radar.event_lead(session, principal, event_id, body.model_dump())


@router.post("/export/price", response_model=ExportPriceOut, response_model_exclude_unset=True)
async def export_price(
    body: ExportPriceIn, session: SessionDep, principal: ExportRead
) -> dict[str, Any]:
    """Eksport narxi: zavod + qadoqlash + yuk + sug'urta; FCA Navoiy va manzilgacha."""
    return await export.price(
        session,
        principal,
        product_id=body.product_id,
        area_m2=body.area_m2,
        destination_country=body.destination_country,
        thickness_cm=body.thickness_cm,
    )


@router.post(
    "/export-shipments/{shipment_id}/documents",
    response_model=DocumentOut,
    status_code=201,
    response_model_exclude_unset=True,
)
async def export_document(
    shipment_id: UUID, body: ExportDocumentIn, session: SessionDep, principal: ExportManage
) -> Any:
    document = await export.generate_document(session, principal, shipment_id, body.kind)
    return DocumentOut.model_validate(resources.serialize(export.DOCUMENTS, principal, document))


@router.get("/export-documents/{document_id}/document", response_class=HTMLResponse)
async def export_document_html(
    document_id: UUID, session: SessionDep, principal: ExportRead
) -> HTMLResponse:
    body = await export.render_document(session, principal, document_id)
    return HTMLResponse(
        body,
        headers={
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"
        },
    )


@router.post(
    "/email-sequences/enroll",
    response_model=EnrollmentOut,
    status_code=201,
    response_model_exclude_unset=True,
)
async def sequence_enroll(
    body: EnrollIn, session: SessionDep, principal: ExportManage
) -> dict[str, Any]:
    enrollment = await export.enroll(session, principal, body.sequence_id, body.contact_id)
    return {
        "id": str(enrollment.id),
        "status": enrollment.status,
        "next_send_at": enrollment.next_send_at,
    }


@router.get("/public/unsubscribe/{token}", response_class=HTMLResponse, openapi_extra=PUBLIC)
async def public_unsubscribe(token: str) -> HTMLResponse:
    """Xatdagi "obunadan chiqish" havolasi (kirishsiz, bitta bosish)."""
    ok = await export.unsubscribe(token[:100])
    text = (
        "Siz obunadan chiqdingiz. / Вы отписались. / You have been unsubscribed."
        if ok
        else "Link expired."
    )
    return HTMLResponse(
        f"<!doctype html><meta charset=utf-8><p>{text}</p>", status_code=200 if ok else 404
    )
