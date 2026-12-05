"""Marketing (video → sotuv), hamkorlar (keshbek, ball, partner_bot), retention endpointlari."""

from __future__ import annotations

import logging
from datetime import date
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Request

from platform_api.deps import PUBLIC, SessionDep, require_permission
from platform_connectors import telegram
from platform_connectors.http import ConnectorError
from platform_core import resources
from platform_core.db.session import db_context
from platform_core.errors import AuthError, NotFound
from platform_core.rbac import Principal
from platform_core.schemas.ads import AudienceSyncOut
from platform_core.schemas.marketing import (
    AudienceOut,
    ContentReportOut,
    LeaderboardRowOut,
    PayoutIn,
    PointsAdjustIn,
    ProductRecommendationOut,
    RetentionMetricsOut,
)
from platform_core.services import (
    ad_audiences,
    integrations,
    marketing,
    partner_bot,
    partners,
    retention,
    webhooks,
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["marketing"])

MarketingRead = Annotated[Principal, Depends(require_permission("marketing.read"))]
MarketingManage = Annotated[Principal, Depends(require_permission("marketing.manage"))]
PartnersRead = Annotated[Principal, Depends(require_permission("partners.read"))]
PartnersPayout = Annotated[Principal, Depends(require_permission("partners.payout"))]
PartnersManage = Annotated[Principal, Depends(require_permission("partners.manage"))]
RetentionRead = Annotated[Principal, Depends(require_permission("retention.read"))]
CrmRead = Annotated[Principal, Depends(require_permission("crm.read"))]

PartnerOut: Any = partners.PARTNERS.out_schema


@router.get(
    "/analytics/content", response_model=ContentReportOut, response_model_exclude_unset=True
)
async def content_report(
    session: SessionDep, principal: MarketingRead, start: date, end: date
) -> dict[str, Any]:
    """Video → sotuv: har bir post bo'yicha ko'rish, so'rov, sotuv, tushum + haftalik qoidalar."""
    rows = await marketing.content_report(session, principal.tenant_id, start, end)
    return {"items": rows, "analysis": marketing.weekly_rules(rows)}


@router.post(
    "/ad-audiences/{audience_id}/sync",
    response_model=AudienceSyncOut,
    status_code=202,
)
async def ad_audience_sync(
    audience_id: UUID, session: SessionDep, principal: MarketingManage
) -> dict[str, Any]:
    """Auditoriyani hozir sinxronlash (worker navbatga oladi; natija — holat ustunida)."""
    audience = await ad_audiences.request_sync(session, principal, audience_id)
    return {
        "id": audience.id,
        "status": audience.status,
        "member_count": audience.member_count,
        "external_id": audience.external_id,
        "lookalike_external_id": audience.lookalike_external_id,
        "last_error": audience.last_error,
    }


@router.post(
    "/partners/{partner_id}/payout", response_model=PartnerOut, response_model_exclude_unset=True
)
async def partner_payout(
    partner_id: UUID, body: PayoutIn, session: SessionDep, principal: PartnersPayout
) -> Any:
    partner = await partners.payout(
        session, principal, partner_id, amount=body.amount, note=body.note, method=body.method
    )
    return PartnerOut.model_validate(resources.serialize(partners.PARTNERS, principal, partner))


@router.post(
    "/partners/{partner_id}/points", response_model=PartnerOut, response_model_exclude_unset=True
)
async def partner_points(
    partner_id: UUID, body: PointsAdjustIn, session: SessionDep, principal: PartnersManage
) -> Any:
    partner = await partners.adjust_points(
        session, principal, partner_id, points=body.points, reason=body.reason
    )
    return PartnerOut.model_validate(resources.serialize(partners.PARTNERS, principal, partner))


@router.get(
    "/partners-leaderboard",
    response_model=list[LeaderboardRowOut],
    response_model_exclude_unset=True,
)
async def partners_leaderboard(
    session: SessionDep, principal: PartnersRead
) -> list[dict[str, Any]]:
    """Yillik o'yin reytingi."""
    return await partners.leaderboard(session, principal.tenant_id)


@router.get(
    "/retention/metrics", response_model=RetentionMetricsOut, response_model_exclude_unset=True
)
async def retention_metrics(session: SessionDep, principal: RetentionRead) -> dict[str, Any]:
    return await retention.metrics(session, principal)


@router.get(
    "/contacts/{contact_id}/recommendations",
    response_model=list[ProductRecommendationOut],
    response_model_exclude_unset=True,
)
async def contact_recommendations(
    contact_id: UUID, session: SessionDep, principal: CrmRead
) -> list[dict[str, Any]]:
    """Shu mijozga o'xshash mijozlar nima olgan."""
    return await retention.recommendations(session, principal, contact_id)


@router.get(
    "/retention/audiences/{kind}", response_model=AudienceOut, response_model_exclude_unset=True
)
async def retention_audience(
    kind: str, session: SessionDep, principal: RetentionRead
) -> dict[str, Any]:
    """Reklama auditoriyasi (Meta Custom Audience): SHA-256 telefonlar, faqat rozilik berganlar."""
    hashes = await retention.audience(session, principal, kind)
    return {"kind": kind, "schema": "PHONE_SHA256", "count": len(hashes), "data": hashes}


@router.post("/webhooks/partner-bot/{tenant_id}/{integration_id}", openapi_extra=PUBLIC)
async def partner_bot_webhook(
    tenant_id: UUID, integration_id: UUID, request: Request
) -> dict[str, bool]:
    """Hamkorlar boti: /start KOD, balans, mijozlar."""
    try:
        update = await request.json()
    except ValueError as exc:
        raise AuthError("webhook.bad_payload") from exc
    async with db_context(tenant_id=tenant_id) as session:
        try:
            integration = await integrations.get_integration(session, tenant_id, integration_id)
        except NotFound as exc:
            raise AuthError("webhook.bad_signature") from exc
        token = await integrations.secret_of(session, integration) or ""
        header = request.headers.get("x-telegram-bot-api-secret-token")
        if (
            integration.kind != "telegram_bot"
            or not token
            or not telegram.verify_webhook(token, f"partner:{integration.id}", header)
        ):
            raise AuthError("webhook.bad_signature")
        event_id = await webhooks.accept(
            session,
            tenant_id=tenant_id,
            provider=f"partner_bot:{integration.id}",
            external_id=str(update.get("update_id", "")),
            payload=update,
        )
        if event_id is None:
            return {"ok": True}
        replies = await partner_bot.handle_update(session, tenant_id, update)
        await webhooks.finish(session, event_id)
    bot = telegram.TelegramBot(token)
    for reply in replies:
        try:
            await bot.deliver(reply)
        except ConnectorError:
            logger.warning("partner_bot javobi yuborilmadi")
    return {"ok": True}
