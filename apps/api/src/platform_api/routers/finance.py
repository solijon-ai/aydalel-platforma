"""Pul, qarz, ombor, hujjatlar va analitika endpointlari (umumiy CRUD'dan tashqari amallar)."""

from __future__ import annotations

import base64
import hmac
import logging
from datetime import date
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response
from pydantic import BaseModel, Field

from platform_api.deps import PUBLIC, SessionDep, require_permission
from platform_core import resources
from platform_core.analytics import metrics
from platform_core.db.session import db_context
from platform_core.errors import AuthError, NotFound, ValidationFailed
from platform_core.models import Tenant
from platform_core.rbac import Principal
from platform_core.schemas.analytics import DirectorOut, ReportOut, TrendPointOut
from platform_core.schemas.finance import (
    AllocationIn,
    PaymentIn,
    QuoteCreateIn,
    ReserveIn,
    StoneCalcIn,
    StoneCalcOut,
)
from platform_core.services import (
    approvals,
    dashboard,
    documents,
    finance,
    gateways,
    integrations,
    public_site,
    warehouse,
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["finance"])

FinanceManage = Annotated[Principal, Depends(require_permission("finance.manage"))]
DealsRead = Annotated[Principal, Depends(require_permission("deals.read"))]
DealsManage = Annotated[Principal, Depends(require_permission("deals.manage"))]
CreditRead = Annotated[Principal, Depends(require_permission("credit.read"))]
StockReserve = Annotated[Principal, Depends(require_permission("stock.reserve"))]
StoneUser = Annotated[Principal, Depends(require_permission("stone_tools.use"))]
Director = Annotated[Principal, Depends(require_permission("analytics.director"))]
Analyst = Annotated[Principal, Depends(require_permission("analytics.read"))]

PaymentOut: Any = finance.PAYMENTS.out_schema
QuoteOut: Any = documents.QUOTES.out_schema
ReservationOut: Any = warehouse.RESERVATIONS.out_schema
ApprovalOut: Any = approvals.SPEC.out_schema


@router.post(
    "/payments", response_model=PaymentOut, status_code=201, response_model_exclude_unset=True
)
async def create_payment(body: PaymentIn, session: SessionDep, principal: FinanceManage) -> Any:
    """To'lov (naqd, bank, karta...). Kurs va asosiy valyutadagi summa shu paytda qayd etiladi."""
    payment = await finance.record_payment(
        session, tenant_id=principal.tenant_id, data=body.model_dump(), actor=principal
    )
    return PaymentOut.model_validate(resources.serialize(finance.PAYMENTS, principal, payment))


@router.post(
    "/payments/{payment_id}/allocate", response_model=PaymentOut, response_model_exclude_unset=True
)
async def allocate_payment(
    payment_id: UUID, body: AllocationIn, session: SessionDep, principal: FinanceManage
) -> Any:
    """Qisman to'lovni bitim yoki invoysga taqsimlash."""
    payment = await resources.load(
        session, principal, finance.PAYMENTS, payment_id, for_update=True
    )
    if body.deal_id is None and body.invoice_id is None:
        raise ValidationFailed("finance.allocation_target")
    await finance.allocate(
        session,
        payment,
        deal_id=body.deal_id,
        invoice_id=body.invoice_id,
        amount=body.amount,
        actor=principal.membership_id,
    )
    return PaymentOut.model_validate(resources.serialize(finance.PAYMENTS, principal, payment))


class DebtOut(BaseModel):
    contact_id: UUID
    contact_name: str
    outstanding_base: str
    overdue_base: str
    max_days_overdue: int
    bucket: str


class DebtsOut(BaseModel):
    currency: str
    aging: dict[str, str]
    items: list[DebtOut]


@router.get("/debts", response_model=DebtsOut)
async def list_debts(
    session: SessionDep, principal: CreditRead, contact_id: UUID | None = None
) -> Any:
    """Qarzdorlar: muddat bo'yicha guruhlar (joriy, 0–30, 31–60, 60+); `contact_id` — bitta mijoz."""
    tenant = await session.get(Tenant, principal.tenant_id)
    rows = await finance.debtors(session, principal.tenant_id, contact_id=contact_id)
    return DebtsOut(
        currency=tenant.base_currency if tenant else "",
        aging=finance.aging(rows),
        items=[
            DebtOut(
                contact_id=r.contact_id,
                contact_name=r.contact_name,
                outstanding_base=str(r.outstanding_base),
                overdue_base=str(r.overdue_base),
                max_days_overdue=r.max_days_overdue,
                bucket=r.bucket,
            )
            for r in rows
        ],
    )


class CreditRequestIn(BaseModel):
    reason: str | None = Field(default=None, max_length=1000)


@router.post(
    "/deals/{deal_id}/credit-request", response_model=ApprovalOut, response_model_exclude_unset=True
)
async def credit_request(
    deal_id: UUID, body: CreditRequestIn, session: SessionDep, principal: DealsManage
) -> Any:
    """Qarzga yuk berishga ruxsat so'rash (rahbarga Telegram tugmalari bilan)."""
    approval = await finance.request_credit(session, principal, deal_id, body.reason)
    return ApprovalOut.model_validate(resources.serialize(approvals.SPEC, principal, approval))


@router.post(
    "/quotes/from-deal", response_model=QuoteOut, status_code=201, response_model_exclude_unset=True
)
async def quote_from_deal(body: QuoteCreateIn, session: SessionDep, principal: DealsManage) -> Any:
    quote = await documents.create_quote(
        session,
        principal,
        deal_id=body.deal_id,
        valid_days=body.valid_days,
        lang=body.lang,
        offer_codes=list(body.offer_codes),
        note=body.note,
    )
    return QuoteOut.model_validate(resources.serialize(documents.QUOTES, principal, quote))


@router.get("/quotes/{quote_id}/pdf", response_class=Response)
async def quote_pdf(quote_id: UUID, session: SessionDep, principal: DealsRead) -> Response:
    """Narx taklifi PDF fayli (serverda yaratiladi) — mijozga yuborish uchun."""
    filename, content = await documents.render_quote_pdf(session, principal, quote_id)
    return Response(
        content,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.post("/quotes/{quote_id}/sent", response_model=QuoteOut, response_model_exclude_unset=True)
async def quote_sent(quote_id: UUID, session: SessionDep, principal: DealsManage) -> Any:
    quote = await documents.mark_quote_sent(session, principal, quote_id)
    return QuoteOut.model_validate(resources.serialize(documents.QUOTES, principal, quote))


@router.get("/quotes/{quote_id}/document", response_class=HTMLResponse)
async def quote_document(quote_id: UUID, session: SessionDep, principal: DealsRead) -> HTMLResponse:
    """Chop etiladigan narx taklifi (brauzerda PDF sifatida saqlanadi)."""
    body = await documents.render_quote(session, principal, quote_id)
    return HTMLResponse(
        body,
        headers={
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"
        },
    )


@router.post(
    "/stock/reserve",
    response_model=ReservationOut,
    status_code=201,
    response_model_exclude_unset=True,
)
async def reserve_stock(body: ReserveIn, session: SessionDep, principal: StockReserve) -> Any:
    reservation = await warehouse.reserve(
        session,
        principal,
        deal_id=body.deal_id,
        batch_id=body.batch_id,
        quantity=body.quantity,
        days=body.days,
    )
    return ReservationOut.model_validate(
        resources.serialize(warehouse.RESERVATIONS, principal, reservation)
    )


@router.post(
    "/reservations/{reservation_id}/release",
    response_model=ReservationOut,
    response_model_exclude_unset=True,
)
async def release_stock(reservation_id: UUID, session: SessionDep, principal: StockReserve) -> Any:
    reservation = await warehouse.release(session, principal, reservation_id)
    return ReservationOut.model_validate(
        resources.serialize(warehouse.RESERVATIONS, principal, reservation)
    )


@router.post("/tools/stone-calculator", response_model=StoneCalcOut)
async def stone_calculator(
    body: StoneCalcIn, session: SessionDep, principal: StoneUser
) -> StoneCalcOut:
    """m² × qalinlik × zichlik → og'irlik, paddonlar, mashina, konteyner (+ narx, SKU berilsa)."""
    return await warehouse.stone_calculation(session, principal.tenant_id, body)


@router.post("/public/{slug}/calculate", openapi_extra=PUBLIC, response_model=StoneCalcOut)
async def public_stone_calculator(slug: str, body: StoneCalcIn, request: Request) -> StoneCalcOut:
    """Saytdagi narx kalkulyatori (natija — so'rov: forma bilan yuboriladi)."""
    from platform_api.routers.public import _limit

    await _limit(request, "calc", 30)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        tenant = await session.get(Tenant, tenant_id)
        if tenant is None or "stone_tools" not in tenant.enabled_modules:
            raise NotFound()
        return await warehouse.stone_calculation(session, tenant_id, body)


@router.get("/analytics/director", response_model=DirectorOut, response_model_exclude_unset=True)
async def director_dashboard(
    session: SessionDep,
    principal: Director,
    period: Annotated[str, Query(pattern=r"^(today|week|month|quarter|year)$")] = "month",
) -> dict[str, Any]:
    """Direktor ekrani: ko'rsatkichlar, solishtirish, manbalar (ROAS), qarzlar, tavsiyalar."""
    return await dashboard.director(session, principal, period)


@router.get("/analytics/report", response_model=ReportOut, response_model_exclude_unset=True)
async def analytics_report(
    session: SessionDep,
    principal: Analyst,
    start: date,
    end: date,
) -> dict[str, Any]:
    """Ixtiyoriy davr bo'yicha hisobot (kanallar, menejerlar, bozorlar)."""
    tenant = await session.get(Tenant, principal.tenant_id)
    assert tenant is not None  # noqa: S101
    period = metrics.custom_period(start, end, tenant.timezone)
    report = await metrics.build(session, tenant.id, period)
    return metrics.report_out(
        report,
        show_margin=resources.can_view_margin(principal),
        sources=await metrics.source_names(session, tenant.id),
    )


@router.get(
    "/analytics/trend", response_model=list[TrendPointOut], response_model_exclude_unset=True
)
async def analytics_trend(
    session: SessionDep,
    principal: Analyst,
    days: Annotated[int, Query(ge=1, le=366)] = 30,
    group: Annotated[str, Query(pattern=r"^(day|week|month)$")] = "day",
) -> list[dict[str, Any]]:
    """Grafik: kun, hafta yoki oy bo'yicha; oraliqdagi bo'sh kunlar nol bilan."""
    return await dashboard.trend(session, principal, days, group)


# --- Payme / Click (kirishsiz, imzo bilan) ---


def _payme_authorized(header: str | None, key: str) -> bool:
    if not header or not header.startswith("Basic ") or not key:
        return False
    try:
        decoded = base64.b64decode(header[6:]).decode()
    except ValueError:
        return False
    login, _, password = decoded.partition(":")
    return login == "Paycom" and hmac.compare_digest(password, key)


@router.post("/webhooks/payme/{tenant_id}", openapi_extra=PUBLIC)
async def payme_webhook(tenant_id: UUID, request: Request) -> JSONResponse:
    """Payme Merchant API (JSON-RPC 2.0). Javob doim HTTP 200, xato — `error` ichida."""
    try:
        body = await request.json()
    except ValueError:
        return JSONResponse({"error": {"code": -32700, "message": "Parse error"}, "id": None})
    request_id = body.get("id") if isinstance(body, dict) else None
    async with db_context(tenant_id=tenant_id) as session:
        integration = await integrations.find_active(session, tenant_id, "payme")
        key = await integrations.secret_of(session, integration) if integration else None
        if integration is None or not _payme_authorized(
            request.headers.get("authorization"), key or ""
        ):
            error = gateways.PaymeError(-32504, "Insufficient privilege")
            return JSONResponse({"error": error.body(), "id": request_id})
        try:
            result = await gateways.payme(
                session,
                tenant_id,
                str(body.get("method", "")),
                dict(body.get("params") or {}),
                field=str(integration.settings.get("account_field", "invoice")),
            )
        except gateways.PaymeError as exc:
            return JSONResponse({"error": exc.body(), "id": request_id})
        await integrations.record_success(session, integration)
    return JSONResponse({"result": result, "id": request_id})


@router.post("/webhooks/click/{tenant_id}/{action}", openapi_extra=PUBLIC)
async def click_webhook(tenant_id: UUID, action: str, request: Request) -> dict[str, Any]:
    if action not in {"prepare", "complete"}:
        raise NotFound()
    form = {k: str(v) for k, v in (await request.form()).items()}
    complete = action == "complete"
    async with db_context(tenant_id=tenant_id) as session:
        integration = await integrations.find_active(session, tenant_id, "click")
        secret = await integrations.secret_of(session, integration) if integration else None
        if integration is None or not secret:
            raise AuthError("webhook.bad_signature")
        if str(integration.settings.get("service_id", "")) != form.get("service_id"):
            return {"error": -1, "error_note": "Service mismatch"}
        if not gateways.click_signature_valid(secret, form, complete=complete):
            return {"error": -1, "error_note": "SIGN CHECK FAILED"}
        result = await gateways.click(session, tenant_id, form, complete=complete)
        await integrations.record_success(session, integration)
    return result
