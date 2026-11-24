from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from platform_api.deps import SessionDep, require_permission
from platform_api.schemas import ModuleOut, TenantOut, TenantPatchIn
from platform_core.models import Tenant
from platform_core.modules import MODULES
from platform_core.rbac import Principal
from platform_core.services import tenants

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
    )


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
