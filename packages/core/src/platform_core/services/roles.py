"""Rollar va ruxsatlar. Har bir tenant shablondan kelgan rollarni moslashtira oladi."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.errors import Conflict, NotFound, PermissionDenied, ValidationFailed
from platform_core.models import MembershipRole, Role, RolePermission
from platform_core.modules import WILDCARD, is_permission
from platform_core.rbac import Principal, Scope
from platform_core.services import audit

OWNER = "owner"


@dataclass(frozen=True, slots=True)
class Grant:
    permission: str
    scope: Scope = Scope.ALL


@dataclass(frozen=True, slots=True)
class RoleView:
    id: UUID
    code: str
    name: dict[str, Any]
    requires_2fa: bool
    is_system: bool
    grants: list[Grant]


def assert_can_grant(principal: Principal, grants: Iterable[Grant]) -> None:
    """Hech kim o'zida yo'q ruxsatni (yoki kengroq doirani) boshqaga bera olmaydi.

    Rollardagi ruxsat tekshiriladi, modul holati emas: o'chirilgan modul ruxsati ham
    rolda turadi va modul yoqilganda ishlaydi.
    """
    for grant in grants:
        if grant.permission == WILDCARD:
            allowed = principal.is_superuser
        else:
            allowed = principal.holds(grant.permission, at_least=grant.scope)
        if not allowed:
            raise PermissionDenied("roles.cannot_grant", details={"permission": grant.permission})


def _validate_grants(grants: Iterable[Grant]) -> list[Grant]:
    unique: dict[str, Grant] = {}
    for grant in grants:
        # '*' faqat shablondagi `owner` rolida bo'ladi, qo'lda berilmaydi.
        if not is_permission(grant.permission):
            raise ValidationFailed(
                "validation.unknown_permission", details={"permission": grant.permission}
            )
        unique[grant.permission] = grant
    return list(unique.values())


async def _grants_by_role(session: AsyncSession, tenant_id: UUID) -> dict[UUID, list[Grant]]:
    rows = (
        await session.execute(
            select(RolePermission.role_id, RolePermission.permission, RolePermission.scope)
            .where(RolePermission.tenant_id == tenant_id)
            .order_by(RolePermission.permission)
        )
    ).all()
    result: dict[UUID, list[Grant]] = {}
    for role_id, permission, scope in rows:
        result.setdefault(role_id, []).append(Grant(permission, Scope(scope)))
    return result


def _view(role: Role, grants: list[Grant]) -> RoleView:
    return RoleView(role.id, role.code, role.name, role.requires_2fa, role.is_system, grants)


async def list_roles(session: AsyncSession, tenant_id: UUID) -> list[RoleView]:
    roles = (
        await session.scalars(
            select(Role)
            .where(Role.tenant_id == tenant_id, Role.deleted_at.is_(None))
            .order_by(Role.is_system.desc(), Role.code)
        )
    ).all()
    grants = await _grants_by_role(session, tenant_id)
    return [_view(role, grants.get(role.id, [])) for role in roles]


async def get_roles_by_codes(
    session: AsyncSession, tenant_id: UUID, codes: Iterable[str]
) -> list[RoleView]:
    wanted = list(dict.fromkeys(codes))
    by_code = {role.code: role for role in await list_roles(session, tenant_id)}
    missing = [code for code in wanted if code not in by_code]
    if missing:
        raise ValidationFailed("validation.unknown_role", details={"roles": missing})
    return [by_code[code] for code in wanted]


async def _get_role(session: AsyncSession, tenant_id: UUID, role_id: UUID) -> Role:
    role = (
        await session.execute(
            select(Role).where(
                Role.id == role_id, Role.tenant_id == tenant_id, Role.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if role is None:
        raise NotFound()
    return role


async def _replace_grants(session: AsyncSession, role: Role, grants: list[Grant]) -> None:
    await session.execute(delete(RolePermission).where(RolePermission.role_id == role.id))
    session.add_all(
        RolePermission(
            tenant_id=role.tenant_id, role_id=role.id, permission=g.permission, scope=g.scope.value
        )
        for g in grants
    )
    await session.flush()


def _grants_payload(grants: Iterable[Grant]) -> dict[str, str]:
    return {g.permission: g.scope.value for g in grants}


async def create_role(
    session: AsyncSession,
    principal: Principal,
    *,
    code: str,
    name: dict[str, str],
    requires_2fa: bool,
    grants: list[Grant],
) -> RoleView:
    grants = _validate_grants(grants)
    assert_can_grant(principal, grants)
    taken = (
        await session.execute(
            select(func.count())
            .select_from(Role)
            .where(
                Role.tenant_id == principal.tenant_id,
                Role.code == code,
                Role.deleted_at.is_(None),
            )
        )
    ).scalar_one()
    if taken:
        raise Conflict("roles.code_taken")

    role = Role(
        tenant_id=principal.tenant_id,
        code=code,
        name=name,
        requires_2fa=requires_2fa,
        is_system=False,
        created_by=principal.account_id,
    )
    session.add(role)
    await session.flush()
    await _replace_grants(session, role, grants)
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="role.created",
        object_type="role",
        object_id=role.id,
        new={"code": code, "requires_2fa": requires_2fa, "grants": _grants_payload(grants)},
    )
    return _view(role, grants)


async def update_role(
    session: AsyncSession,
    principal: Principal,
    role_id: UUID,
    *,
    name: dict[str, str] | None = None,
    requires_2fa: bool | None = None,
    grants: list[Grant] | None = None,
) -> RoleView:
    role = await _get_role(session, principal.tenant_id, role_id)
    if role.code == OWNER:
        raise Conflict("roles.owner_immutable")
    current = (await _grants_by_role(session, principal.tenant_id)).get(role.id, [])
    # Rolni o'zgartirish uchun uning hozirgi ruxsatlariga ham ega bo'lish kerak.
    assert_can_grant(principal, current)

    old: dict[str, Any] = {}
    new: dict[str, Any] = {}
    if name is not None and name != role.name:
        old["name"], new["name"] = role.name, name
        role.name = name
    if requires_2fa is not None and requires_2fa != role.requires_2fa:
        # Shablondan kelgan (tizim) rolda 2FA majburiy bo'lsa — yumshatib bo'lmaydi (CLAUDE.md 4.2).
        if role.is_system and role.requires_2fa:
            raise Conflict("roles.mfa_locked")
        old["requires_2fa"], new["requires_2fa"] = role.requires_2fa, requires_2fa
        role.requires_2fa = requires_2fa
    if grants is not None:
        grants = _validate_grants(grants)
        assert_can_grant(principal, grants)
        if _grants_payload(grants) != _grants_payload(current):
            old["grants"], new["grants"] = _grants_payload(current), _grants_payload(grants)
            await _replace_grants(session, role, grants)
            current = grants

    if new:
        await session.flush()
        await audit.record(
            session,
            tenant_id=principal.tenant_id,
            actor=principal,
            action="role.updated",
            object_type="role",
            object_id=role.id,
            old=old,
            new=new,
        )
    return _view(role, sorted(current, key=lambda g: g.permission))


async def delete_role(session: AsyncSession, principal: Principal, role_id: UUID) -> None:
    role = await _get_role(session, principal.tenant_id, role_id)
    if role.is_system:
        raise Conflict("roles.system_role")
    in_use = (
        await session.execute(
            select(func.count())
            .select_from(MembershipRole)
            .where(MembershipRole.role_id == role.id)
        )
    ).scalar_one()
    if in_use:
        raise Conflict("roles.in_use")
    role.deleted_at = datetime.now(UTC)
    await session.execute(delete(RolePermission).where(RolePermission.role_id == role.id))
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="role.deleted",
        object_type="role",
        object_id=role.id,
        old={"code": role.code},
    )
