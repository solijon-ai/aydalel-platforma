from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends

from platform_api.deps import SessionDep, require_permission
from platform_api.schemas import ModuleOut, TenantOut, TenantPatchIn
from platform_core.models import Tenant
from platform_core.modules import MODULES
from platform_core.rbac import Principal
from platform_core.services import public_site, tenants
from platform_core.services import settings as settings_service

router = APIRouter(prefix="/tenant", tags=["tenant"])


def tenant_out(tenant: Tenant) -> TenantOut:
    return TenantOut(
        id=tenant.id,
        slug=tenant.slug,
        name=tenant.name,
        template_key=tenant.template_key,
        enabled_modules=tenant.enabled_modules,
        languages=tenant.languages,
        default_language=tenant.default_language,
        base_currency=tenant.base_currency,
        timezone=tenant.timezone,
        logo_url=_logo_url(tenant),
    )


def _logo_url(tenant: Tenant) -> str | None:
    key = settings_service.logo_key(tenant.id, tenant.settings)
    return public_site.media_url(key) if key else None


@router.get("", response_model=TenantOut)
async def get_tenant(
    session: SessionDep,
    principal: Annotated[Principal, Depends(require_permission("tenant.read"))],
) -> TenantOut:
    return tenant_out(await tenants.get_tenant(session, principal.tenant_id))


@router.patch("", response_model=TenantOut)
async def update_tenant(
    body: TenantPatchIn,
    session: SessionDep,
    principal: Annotated[Principal, Depends(require_permission("tenant.manage"))],
) -> TenantOut:
    tenant = await tenants.update_tenant(
        session,
        principal,
        name=body.name,
        languages=body.languages,
        default_language=body.default_language,
        timezone=body.timezone,
        enabled_modules=body.enabled_modules,
    )
    return tenant_out(tenant)


@router.get("/modules", response_model=list[ModuleOut])
async def list_modules(
    principal: Annotated[Principal, Depends(require_permission("tenant.read"))],
) -> list[ModuleOut]:
    """Modullar katalogi va shu kompaniyada qaysilari yoqilgani."""
    return [
        ModuleOut(
            key=module.key,
            core=module.core,
            enabled=module.key in principal.enabled_modules,
            depends_on=list(module.depends_on),
        )
        for module in MODULES.values()
        if module.key != "platform"
    ]


@router.get("/settings", response_model=dict[str, Any])
async def get_tenant_settings(
    session: SessionDep,
    principal: Annotated[Principal, Depends(require_permission("tenant.read"))],
) -> dict[str, Any]:
    """Sozlanadigan qoidalar: muddatlar, foizlar, SLA, ish vaqti, kalkulyator parametrlari."""
    return await settings_service.get_settings_for(session, principal.tenant_id)


@router.patch("/settings", response_model=dict[str, Any])
async def update_tenant_settings(
    body: dict[str, Any],
    session: SessionDep,
    principal: Annotated[Principal, Depends(require_permission("tenant.manage"))],
) -> dict[str, Any]:
    if len(body) > 50:
        from platform_core.errors import ValidationFailed

        raise ValidationFailed("validation.settings")
    return await settings_service.update_settings(session, principal, body)
