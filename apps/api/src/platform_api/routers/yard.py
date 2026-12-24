"""«Mening hovlim» (CLAUDE.md 7.18): sayt va mijozlar boti Mini App'i uchun ochiq endpointlar.

Mantiq — `platform_core.services.yard`. Smeta PDF chatga tranzaksiya yopilgandan keyin
yuboriladi: so'rov saqlanmasa, mijozga ham hech narsa ketmaydi.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, Request

from platform_api.deps import PUBLIC
from platform_api.routers.public import Lang, _limit
from platform_connectors import telegram
from platform_connectors.http import ConnectorError
from platform_core.context import get_request_context
from platform_core.db.session import db_context
from platform_core.schemas.yard import (
    YardConfigOut,
    YardEstimateIn,
    YardEstimateOut,
    YardSubmitIn,
    YardSubmitOut,
)
from platform_core.services import public_site, yard

logger = logging.getLogger(__name__)

router = APIRouter(tags=["yard"])


@router.get("/public/{slug}/yard", openapi_extra=PUBLIC, response_model=YardConfigOut)
async def public_yard(slug: str, request: Request, lang: Lang = "uz") -> dict[str, Any]:
    """Zonalar va har biriga mos mahsulotlar ("...dan boshlab" narx, qalinlik, rasm)."""
    await _limit(request, "read", 120)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await yard.public_config(session, tenant_id, lang)


@router.post("/public/{slug}/yard/estimate", openapi_extra=PUBLIC, response_model=YardEstimateOut)
async def public_yard_estimate(slug: str, body: YardEstimateIn, request: Request) -> dict[str, Any]:
    """Taxminiy smeta: miqdor, narx (faqat narx bazasidan), og'irlik, paddon va mashina."""
    await _limit(request, "calc", 60)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await yard.estimate(session, tenant_id, body)


@router.post(
    "/public/{slug}/yard/submit",
    openapi_extra=PUBLIC,
    response_model=YardSubmitOut,
    status_code=201,
)
async def public_yard_submit(slug: str, body: YardSubmitIn, request: Request) -> YardSubmitOut:
    """Loyiha → mijoz + bitim (manba) + qatorlar + menejerga vazifa; bot ichida — PDF chatga."""
    await _limit(request, "lead", 10)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        result = await yard.submit(session, tenant_id, body, ip=get_request_context().ip)
    sent = False
    if result.pdf is not None and result.bot_token and result.chat_id is not None:
        try:
            await telegram.TelegramBot(result.bot_token).send_document(
                result.chat_id, result.filename, result.pdf, caption=result.caption
            )
            sent = True
        except ConnectorError:
            logger.warning("hovli smetasi chatga yuborilmadi")
    return YardSubmitOut(reference=result.reference, pdf_sent=sent)
