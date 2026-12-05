"""Modulli uylar (CLAUDE.md 7.18): sayt uchun ochiq katalog, kalkulyator va so'rov; xodim
kalkulyatori. Uy turlari va rejalar CRUD'i — umumiy resurs (`/house-types`, `/house-plans`).
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request

from platform_api.deps import PUBLIC, SessionDep, require_permission
from platform_api.routers.public import Lang, _limit
from platform_core.context import get_request_context
from platform_core.db.session import db_context
from platform_core.rbac import Principal
from platform_core.schemas.ads import LeadOut
from platform_core.schemas.lego import HouseCalcIn, HouseQuoteOut, HouseRequestIn, PublicHousesOut
from platform_core.services import lego, public_site

router = APIRouter(tags=["houses"])

HousesRead = Annotated[Principal, Depends(require_permission("houses.read"))]


@router.get("/public/{slug}/houses", openapi_extra=PUBLIC, response_model=PublicHousesOut)
async def public_houses(slug: str, request: Request, lang: Lang = "uz") -> dict[str, Any]:
    """Ommaviy uy turlari (narx "...dan boshlab", variantlar) va bo'lib to'lash rejalari."""
    await _limit(request, "read", 120)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await lego.public_catalog(session, tenant_id, lang)


@router.post("/public/{slug}/houses/calculate", openapi_extra=PUBLIC, response_model=HouseQuoteOut)
async def public_house_calculate(
    slug: str, body: HouseCalcIn, request: Request, lang: Lang = "uz"
) -> dict[str, Any]:
    await _limit(request, "calc", 60)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        await lego.assert_enabled(session, tenant_id)
        return await lego.calculate(session, tenant_id, body, lang, public=True)


@router.post(
    "/public/{slug}/houses/request",
    openapi_extra=PUBLIC,
    response_model=LeadOut,
    status_code=201,
)
async def public_house_request(slug: str, body: HouseRequestIn, request: Request) -> LeadOut:
    """Uy so'rovi → mijoz + bitim (manba, tanlangan tur va reja bilan)."""
    await _limit(request, "lead", 10)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        reference = await lego.submit_request(session, tenant_id, body, ip=get_request_context().ip)
    return LeadOut(reference=reference)


@router.post("/houses/calculate", response_model=HouseQuoteOut)
async def house_calculate(
    body: HouseCalcIn, session: SessionDep, principal: HousesRead
) -> dict[str, Any]:
    """Menejer kalkulyatori: nofaol bo'lmagan barcha turlar (ommaviy bo'lmaganlari ham)."""
    return await lego.calculate(
        session, principal.tenant_id, body, principal.locale or "uz", public=False
    )
