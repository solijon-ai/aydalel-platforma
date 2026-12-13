"""Rol asosidagi ruxsatlar: kim, qaysi tenantda, nimaga va qaysi doirada haqli."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.errors import AuthError
from platform_core.models import (
    Account,
    AuthSession,
    Membership,
    MembershipRole,
    Role,
    RolePermission,
    Tenant,
)
from platform_core.modules import WILDCARD, all_permissions, module_of


class Scope(StrEnum):
    """Ruxsat doirasi: o'ziniki, jamoasiniki (o'ziga bo'ysunuvchilar) yoki hammasi."""

    OWN = "own"
    TEAM = "team"
    ALL = "all"

    @property
    def rank(self) -> int:
        return _RANK[self]


_RANK = {Scope.OWN: 0, Scope.TEAM: 1, Scope.ALL: 2}


@dataclass(frozen=True, slots=True)
class Principal:
    """Autentifikatsiyadan o'tgan foydalanuvchi, bitta tenant doirasida."""

    account_id: UUID
    tenant_id: UUID
    membership_id: UUID
    session_id: UUID | None
    display_name: str
    locale: str
    roles: frozenset[str]
    grants: Mapping[str, Scope]
    enabled_modules: frozenset[str]
    mfa_pending: bool = False

    @property
    def is_superuser(self) -> bool:
        return WILDCARD in self.grants

    def scope_of(self, permission: str) -> Scope | None:
        """Ruxsat doirasi yoki None. Moduli o'chirilgan ruxsat hech kimda ishlamaydi."""
        if module_of(permission) not in self.enabled_modules:
            return None
        if self.is_superuser:
            return Scope.ALL
        return self.grants.get(permission)

    def can(self, permission: str, at_least: Scope = Scope.OWN) -> bool:
        scope = self.scope_of(permission)
        return scope is not None and scope.rank >= at_least.rank

    def holds(self, permission: str, at_least: Scope = Scope.OWN) -> bool:
        """Ruxsat rollarda bormi — modul yoqilganidan qat'i nazar (berish huquqini tekshirish uchun).

        O'chirilgan modul ruxsati hech kimda ishlamaydi, lekin rolda turadi: egasi (yoki shu
        ruxsat rolida bor odam) uni o'z ichiga olgan rolni bera olishi kerak.
        """
        if self.is_superuser:
            return True
        scope = self.grants.get(permission)
        return scope is not None and scope.rank >= at_least.rank

    def effective_permissions(self) -> dict[str, str]:
        result: dict[str, str] = {}
        for permission in all_permissions():
            scope = self.scope_of(permission)
            if scope is not None:
                result[permission] = scope.value
        return result


def merge_grants(rows: list[tuple[str, str]]) -> dict[str, Scope]:
    """Bir nechta roldan kelgan ruxsatlarni birlashtiradi: eng keng doira qoladi."""
    grants: dict[str, Scope] = {}
    for permission, raw_scope in rows:
        scope = Scope(raw_scope)
        current = grants.get(permission)
        if current is None or scope.rank > current.rank:
            grants[permission] = scope
    return grants


async def load_principal(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    account_id: UUID,
    membership_id: UUID,
    session_id: UUID | None,
) -> Principal:
    """Har so'rovda bazadan o'qiladi: xodim o'chirilsa yoki roli o'zgarsa darhol kuchga kiradi."""
    invalid = AuthError("auth.session_invalid")
    row = (
        await session.execute(
            select(Membership, Account, Tenant)
            .join(Account, Account.id == Membership.account_id)
            .join(Tenant, Tenant.id == Membership.tenant_id)
            .where(
                Membership.id == membership_id,
                Membership.tenant_id == tenant_id,
                Membership.account_id == account_id,
                Membership.deleted_at.is_(None),
            )
        )
    ).one_or_none()
    if row is None:
        raise invalid
    membership, account, tenant = row
    if not (membership.status == account.status == tenant.status == "active"):
        raise invalid

    mfa_passed = True
    if session_id is not None:
        auth_session = (
            await session.execute(
                select(AuthSession).where(
                    AuthSession.id == session_id,
                    AuthSession.account_id == account_id,
                    AuthSession.tenant_id == tenant_id,
                )
            )
        ).scalar_one_or_none()
        if (
            auth_session is None
            or auth_session.revoked_at is not None
            or auth_session.expires_at <= datetime.now(UTC)
        ):
            raise invalid
        mfa_passed = auth_session.mfa_passed

    role_rows = (
        await session.execute(
            select(Role.code, Role.requires_2fa, RolePermission.permission, RolePermission.scope)
            .select_from(MembershipRole)
            .join(Role, Role.id == MembershipRole.role_id)
            .outerjoin(RolePermission, RolePermission.role_id == Role.id)
            .where(
                MembershipRole.membership_id == membership.id,
                MembershipRole.tenant_id == tenant_id,
                Role.deleted_at.is_(None),
            )
        )
    ).all()

    requires_2fa = any(r.requires_2fa for r in role_rows)
    return Principal(
        account_id=account.id,
        tenant_id=tenant.id,
        membership_id=membership.id,
        session_id=session_id,
        display_name=membership.display_name,
        locale=account.locale,
        roles=frozenset(r.code for r in role_rows),
        grants=merge_grants([(r.permission, r.scope) for r in role_rows if r.permission]),
        enabled_modules=frozenset(tenant.enabled_modules) | {"platform"},
        mfa_pending=requires_2fa and not mfa_passed,
    )
