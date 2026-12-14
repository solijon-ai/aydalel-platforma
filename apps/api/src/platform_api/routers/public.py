"""Kompaniya sayti uchun ochiq endpointlar (kirishsiz): profil, katalog, formalar, tashriflar.

Himoya: tenant faqat aniq `slug` bo'yicha; faqat ommaviy ma'lumot; IP bo'yicha qattiq
limit; formada bot tuzog'i. Har bir forma → mijoz + bitim + manba (CLAUDE.md 9).
"""

from __future__ import annotations

import logging
from typing import Annotated, Any

from fastapi import APIRouter, Query, Request
from redis.exceptions import RedisError

from platform_api.deps import PUBLIC
from platform_core.config import get_settings
from platform_core.context import get_request_context
from platform_core.db.session import db_context
from platform_core.errors import NotFound, RateLimited
from platform_core.schemas.ads import CatalogItemOut, LeadIn, LeadOut, SiteProfileOut, TouchIn
from platform_core.security.ratelimit import RateLimiter
from platform_core.services import public_site

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/public/{slug}", tags=["public"])
Lang = Annotated[str, Query(pattern=r"^(uz|ru|en|tr|zh)$")]


async def _limit(
    request: Request, bucket: str, limit: int, *, key: str | None = None, window: int = 60
) -> None:
    limiter: RateLimiter = request.app.state.rate_limiter
    who = key or get_request_context().ip or "unknown"
    try:
        allowed = await limiter.allow(f"public:{bucket}:{who}", limit=limit, window_seconds=window)
    except RedisError:
        logger.exception("rate limiter ishlamayapti")
        return
    if not allowed:
        raise RateLimited()


@router.get(
    "", openapi_extra=PUBLIC, response_model=SiteProfileOut, response_model_exclude_unset=True
)
async def site_profile(slug: str, request: Request, lang: Lang = "uz") -> dict[str, Any]:
    await _limit(request, "read", 120)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await public_site.profile(session, tenant_id, lang)


@router.get(
    "/catalog",
    openapi_extra=PUBLIC,
    response_model=list[CatalogItemOut],
    response_model_exclude_unset=True,
)
async def site_catalog(slug: str, request: Request, lang: Lang = "uz") -> list[dict[str, Any]]:
    """Ommaviy mahsulotlar va "...dan boshlab" narx (ommaviy narx turlaridan)."""
    await _limit(request, "read", 120)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await public_site.catalog(session, tenant_id, lang)


@router.get(
    "/catalog/{sku}",
    openapi_extra=PUBLIC,
    response_model=CatalogItemOut,
    response_model_exclude_unset=True,
)
async def site_product(slug: str, sku: str, request: Request, lang: Lang = "uz") -> dict[str, Any]:
    await _limit(request, "read", 120)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        items = await public_site.catalog(session, tenant_id, lang, sku=sku[:80])
    if not items:
        raise NotFound()
    return items[0]


@router.post("/leads", openapi_extra=PUBLIC, response_model=LeadOut, status_code=201)
async def site_lead(slug: str, body: LeadIn, request: Request) -> LeadOut:
    """Narx so'rash, namuna, katalog, hamkor bo'lish... → bitim (manba bilan)."""
    await _limit(request, "lead", 10)
    tenant_id = await public_site.tenant_by_slug(slug)
    await _limit(
        request,
        "lead-tenant",
        get_settings().public_leads_per_tenant_hour,
        key=str(tenant_id),
        window=3600,
    )
    async with db_context(tenant_id=tenant_id) as session:
        reference = await public_site.submit_lead(
            session, tenant_id, body, ip=get_request_context().ip
        )
    return LeadOut(reference=reference)


@router.post("/visits", openapi_extra=PUBLIC, status_code=202)
async def site_visit(slug: str, body: TouchIn, request: Request) -> dict[str, bool]:
    """Anonim tashrif (UTM, click ID): keyin forma to'ldirilsa mijozga bog'lanadi."""
    await _limit(request, "visit", 60)
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        await public_site.record_visit(session, tenant_id, body.attribution)
    return {"ok": True}
