""" "Mening mebelim" (`furniture` moduli): sayt uchun ochiq endpointlar va xodimlar endpointlari.

Materiallar, shablonlar va oldindan buyurtmalar ro'yxati/CRUD — umumiy resurs qatlamidan
(`/furniture-materials`, `/furniture-templates`, `/furniture-preorders`). Bu yerda — hisob,
sozlamalar, Nasiya kalitlari va sayt endpointlari. Mantiq: `platform_core.services.furniture`.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response

from platform_api.deps import PUBLIC, SessionDep, require_permission
from platform_api.routers.public import Lang, _limit
from platform_core.context import get_request_context
from platform_core.db.session import db_context
from platform_core.errors import NotFound
from platform_core.rbac import Principal
from platform_core.schemas.furniture import (
    FurnitureCalcIn,
    FurnitureCalcOut,
    FurniturePreorderIn,
    FurniturePreorderOut,
    FurnitureSettingsIn,
    NasiyaCredentialsIn,
    NasiyaProviderOut,
    PublicFurnitureOut,
)
from platform_core.services import furniture, public_site

router = APIRouter(tags=["furniture"])

FurnitureRead = Annotated[Principal, Depends(require_permission("furniture.read"))]
FurnitureManage = Annotated[Principal, Depends(require_permission("furniture.manage"))]
IntegrationsManage = Annotated[Principal, Depends(require_permission("integrations.manage"))]
Provider = Literal["uzum_nasiya", "alif_nasiya"]
PreorderOut: Any = furniture.PREORDERS.out_schema


# --- Xodimlar ---------------------------------------------------------------------------------


@router.post("/furniture/calculate", response_model=FurnitureCalcOut)
async def staff_calculate(
    body: FurnitureCalcIn, session: SessionDep, principal: FurnitureRead
) -> dict[str, Any]:
    """Menejer uchun hisob (shu jumladan saytda ko'rinmaydigan shablonlar)."""
    return await furniture.calculate(session, principal.tenant_id, body, public=False)


@router.get("/furniture/settings", response_model=FurnitureSettingsIn)
async def get_settings(session: SessionDep, principal: FurnitureRead) -> FurnitureSettingsIn:
    settings, _ = await furniture.get_settings(session, principal.tenant_id)
    return settings


@router.put("/furniture/settings", response_model=FurnitureSettingsIn)
async def put_settings(
    body: FurnitureSettingsIn, session: SessionDep, principal: FurnitureManage
) -> FurnitureSettingsIn:
    return await furniture.update_settings(session, principal, body)


@router.get("/furniture/nasiya", response_model=list[NasiyaProviderOut])
async def nasiya_status(session: SessionDep, principal: IntegrationsManage) -> list[dict[str, Any]]:
    """Qaysi provayder kalitlari kiritilgan (qiymat hech qachon qaytarilmaydi)."""
    return await furniture.nasiya_providers(session, principal.tenant_id)


@router.put("/furniture/nasiya/{provider}", status_code=204)
async def nasiya_put(
    provider: Provider,
    body: NasiyaCredentialsIn,
    session: SessionDep,
    principal: IntegrationsManage,
) -> Response:
    await furniture.set_nasiya_credentials(
        session, principal, provider, body.credentials.get_secret_value()
    )
    return Response(status_code=204)


@router.delete("/furniture/nasiya/{provider}", status_code=204)
async def nasiya_delete(
    provider: Provider, session: SessionDep, principal: IntegrationsManage
) -> Response:
    await furniture.remove_nasiya_credentials(session, principal, provider)
    return Response(status_code=204)


@router.post(
    "/furniture-preorders/{preorder_id}/nasiya-submit",
    response_model=PreorderOut,
    response_model_exclude_unset=True,
)
async def nasiya_submit(preorder_id: UUID, session: SessionDep, principal: FurnitureManage) -> Any:
    """Bo'lib to'lash arizasini provayderga yuborish (worker orqali)."""
    return await furniture.request_nasiya(session, principal, preorder_id, "submit")


@router.post(
    "/furniture-preorders/{preorder_id}/nasiya-check",
    response_model=PreorderOut,
    response_model_exclude_unset=True,
)
async def nasiya_check(preorder_id: UUID, session: SessionDep, principal: FurnitureManage) -> Any:
    return await furniture.request_nasiya(session, principal, preorder_id, "check")


# --- Sayt (kirishsiz, IP limit) ---------------------------------------------------------------


async def _tenant(slug: str) -> UUID:
    tenant_id = await public_site.tenant_by_slug(slug)
    async with db_context(tenant_id=tenant_id) as session:
        if not await furniture.module_enabled(session, tenant_id):
            raise NotFound()
    return tenant_id


@router.get("/public/{slug}/furniture", openapi_extra=PUBLIC, response_model=PublicFurnitureOut)
async def public_templates(slug: str, request: Request, lang: Lang = "uz") -> dict[str, Any]:
    """Mebel shablonlari galereyasi: o'lcham chegaralari va uslublar (formula va narxlarsiz)."""
    await _limit(request, "read", 120)
    tenant_id = await _tenant(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await furniture.public_catalog(session, tenant_id, lang)


@router.post(
    "/public/{slug}/furniture/calculate", openapi_extra=PUBLIC, response_model=FurnitureCalcOut
)
async def public_calculate(slug: str, body: FurnitureCalcIn, request: Request) -> dict[str, Any]:
    """Listlar soni va taxminiy narx (sayt slayderlari o'zgarganda, debounce bilan)."""
    await _limit(request, "furniture-calc", 60)
    tenant_id = await _tenant(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await furniture.calculate(session, tenant_id, body, public=True)


@router.post(
    "/public/{slug}/furniture/preorders",
    openapi_extra=PUBLIC,
    response_model=FurniturePreorderOut,
    status_code=201,
)
async def public_preorder(
    slug: str, body: FurniturePreorderIn, request: Request
) -> FurniturePreorderOut:
    """Oldindan buyurtma → mijoz + bitim (manba) + menejerga vazifa; Nasiya — tanlov sifatida."""
    await _limit(request, "lead", 10)
    tenant_id = await _tenant(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await furniture.create_preorder(
            session, tenant_id, body, ip=get_request_context().ip
        )
