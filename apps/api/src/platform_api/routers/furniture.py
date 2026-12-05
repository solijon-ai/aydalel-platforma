""" "Mening mebelim" (`furniture` moduli): sayt uchun ochiq endpointlar va xodimlar endpointlari.

Materiallar, shablonlar va oldindan buyurtmalar ro'yxati/CRUD — umumiy resurs qatlamidan
(`/furniture-materials`, `/furniture-templates`, `/furniture-preorders`). Bu yerda — hisob,
sozlamalar, Nasiya kalitlari va sayt endpointlari. Mantiq: `platform_core.services.furniture`.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response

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
    PublicCollectionCardOut,
    PublicCollectionOut,
    PublicFurnitureOut,
    PublicNodeOut,
    PublicNodePageOut,
    SetOrderIn,
    SetQuoteIn,
    SetQuoteOut,
)
from platform_core.services import furniture, furniture_catalog, public_site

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


@router.post("/furniture/collections/{collection_id}/quote", response_model=SetQuoteOut)
async def staff_collection_quote(
    collection_id: UUID, body: SetQuoteIn, session: SessionDep, principal: FurnitureRead
) -> dict[str, Any]:
    """To'plam narxi (saytdagi bilan bir xil qoida: ommaviy narx turlari, joriy narx)."""
    return await furniture_catalog.staff_quote(session, principal, collection_id, body)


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


# --- Sayt: katalog (xonalar, modullar, to'plamlar) --------------------------------------------


@router.get(
    "/public/{slug}/furniture/rooms",
    openapi_extra=PUBLIC,
    response_model=list[PublicNodeOut],
)
async def public_rooms(slug: str, request: Request, lang: Lang = "uz") -> list[dict[str, Any]]:
    """Xonalar kartalari (yotoqxona, mehmonxona...)."""
    await _limit(request, "read", 120)
    tenant_id = await _tenant(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await furniture_catalog.public_nodes(session, tenant_id, "room", lang)


@router.get(
    "/public/{slug}/furniture/categories",
    openapi_extra=PUBLIC,
    response_model=list[PublicNodeOut],
)
async def public_categories(slug: str, request: Request, lang: Lang = "uz") -> list[dict[str, Any]]:
    """Modullar (kategoriyalar) kartalari: karavotlar, tumbalar..."""
    await _limit(request, "read", 120)
    tenant_id = await _tenant(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await furniture_catalog.public_nodes(session, tenant_id, "category", lang)


@router.get(
    "/public/{slug}/furniture/nodes/{code}",
    openapi_extra=PUBLIC,
    response_model=PublicNodePageOut,
)
async def public_node(
    slug: str,
    code: str,
    request: Request,
    lang: Lang = "uz",
    page: Annotated[int, Query(ge=1, le=1000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=furniture_catalog.MAX_PAGE_SIZE)] = 24,
) -> dict[str, Any]:
    """Xona yoki modul sahifasi: mahsulotlar (raqamli sahifalash) va tegishli to'plamlar."""
    await _limit(request, "read", 120)
    tenant_id = await _tenant(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await furniture_catalog.public_node_page(
            session, tenant_id, code, lang, page=page, page_size=page_size
        )


@router.get(
    "/public/{slug}/furniture/collections",
    openapi_extra=PUBLIC,
    response_model=list[PublicCollectionCardOut],
)
async def public_collections(
    slug: str,
    request: Request,
    lang: Lang = "uz",
    room: Annotated[str | None, Query(max_length=63)] = None,
    popular: bool | None = None,
) -> list[dict[str, Any]]:
    """To'plamlar kartalari (`popular=true` — "Ommabop modellar", `room` — xona bo'yicha)."""
    await _limit(request, "read", 120)
    tenant_id = await _tenant(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await furniture_catalog.public_collections(
            session, tenant_id, lang, room=room, popular=popular
        )


@router.get(
    "/public/{slug}/furniture/collections/{code}",
    openapi_extra=PUBLIC,
    response_model=PublicCollectionOut,
)
async def public_collection(
    slug: str, code: str, request: Request, lang: Lang = "uz"
) -> dict[str, Any]:
    """To'plam sahifasi: rasmlar, tarkib (narx, miqdor chegaralari), xususiyatlar, standart hisob."""
    await _limit(request, "read", 120)
    tenant_id = await _tenant(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await furniture_catalog.public_collection(session, tenant_id, code, lang)


@router.post(
    "/public/{slug}/furniture/collections/{code}/quote",
    openapi_extra=PUBLIC,
    response_model=SetQuoteOut,
)
async def public_collection_quote(
    slug: str, code: str, body: SetQuoteIn, request: Request
) -> dict[str, Any]:
    """Tanlangan miqdorlar → jami va oylik to'lov (sayt −/+ tugmalari, debounce bilan)."""
    await _limit(request, "furniture-calc", 60)
    tenant_id = await _tenant(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await furniture_catalog.public_quote(session, tenant_id, code, body)


@router.post(
    "/public/{slug}/furniture/collections/{code}/order",
    openapi_extra=PUBLIC,
    response_model=FurniturePreorderOut,
    status_code=201,
)
async def public_collection_order(
    slug: str, code: str, body: SetOrderIn, request: Request
) -> FurniturePreorderOut:
    """To'plam buyurtmasi → mijoz + bitim (mahsulotlar, manba) + menejerga vazifa; Nasiya tanlovi."""
    await _limit(request, "lead", 10)
    tenant_id = await _tenant(slug)
    async with db_context(tenant_id=tenant_id) as session:
        return await furniture_catalog.create_order(
            session, tenant_id, code, body, ip=get_request_context().ip
        )
