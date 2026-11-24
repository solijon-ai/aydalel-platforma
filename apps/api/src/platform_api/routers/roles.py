from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends

from platform_api.deps import SessionDep, require_permission
from platform_api.schemas import (
    GrantModel,
    PermissionOut,
    RoleCreateIn,
    RoleOut,
    RolePatchIn,
)
from platform_core.modules import all_permissions, module_of
from platform_core.rbac import Principal, Scope
from platform_core.services import roles
from platform_core.services.roles import Grant, RoleView

router = APIRouter(prefix="/roles", tags=["roles"])

Reader = Annotated[Principal, Depends(require_permission("roles.read"))]
Manager = Annotated[Principal, Depends(require_permission("roles.manage"))]


def _out(role: RoleView) -> RoleOut:
    return RoleOut(
        id=role.id,
        code=role.code,
        name=role.name,
        requires_2fa=role.requires_2fa,
        is_system=role.is_system,
        grants=[GrantModel(permission=g.permission, scope=g.scope.value) for g in role.grants],
    )


def _grants(items: list[GrantModel]) -> list[Grant]:
    return [Grant(item.permission, Scope(item.scope)) for item in items]


@router.get("", response_model=list[RoleOut])
async def list_roles(session: SessionDep, principal: Reader) -> list[RoleOut]:
    return [_out(role) for role in await roles.list_roles(session, principal.tenant_id)]


@router.get("/permissions", response_model=list[PermissionOut])
async def list_permissions(principal: Reader) -> list[PermissionOut]:
    """Ruxsatlar katalogi (rol tahrirlash ekrani uchun)."""
    return [
        PermissionOut(
            code=code,
            module=module_of(code),
            module_enabled=module_of(code) in principal.enabled_modules,
        )
        for code in all_permissions()
    ]


@router.post("", response_model=RoleOut, status_code=201)
async def create_role(body: RoleCreateIn, session: SessionDep, principal: Manager) -> RoleOut:
    role = await roles.create_role(
        session,
        principal,
        code=body.code,
        name=body.name.model_dump(),
        requires_2fa=body.requires_2fa,
        grants=_grants(body.grants),
    )
    return _out(role)


@router.patch("/{role_id}", response_model=RoleOut)
async def update_role(
    role_id: UUID, body: RolePatchIn, session: SessionDep, principal: Manager
) -> RoleOut:
    role = await roles.update_role(
        session,
        principal,
        role_id,
        name=body.name.model_dump() if body.name is not None else None,
        requires_2fa=body.requires_2fa,
        grants=_grants(body.grants) if body.grants is not None else None,
    )
    return _out(role)


@router.delete("/{role_id}", status_code=204)
async def delete_role(role_id: UUID, session: SessionDep, principal: Manager) -> None:
    await roles.delete_role(session, principal, role_id)
