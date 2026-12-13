"""Tenantlar: shablondan ochish va sozlamalarini boshqarish."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.db.session import db_context
from platform_core.errors import Conflict, NotFound, ValidationFailed
from platform_core.i18n import SUPPORTED
from platform_core.models import Membership, MembershipRole, Role, RolePermission, Tenant
from platform_core.modules import CORE_MODULES, MODULES, missing_dependencies
from platform_core.rbac import Principal
from platform_core.services import audit, outbox, template_data
from platform_core.services.accounts import (
    AccountLookup,
    find_or_create_account,
    tenant_password_origin,
)
from platform_core.templates import load_template


@dataclass(frozen=True, slots=True)
class ProvisionedTenant:
    tenant_id: UUID
    owner_account_id: UUID
    owner_membership_id: UUID
    # Egasi yangi shaxsmi (vaqtinchalik parol faqat shunda qo'yiladi)
    owner_created: bool = True


async def provision_tenant(
    *,
    name: str,
    slug: str,
    template_key: str,
    owner: AccountLookup,
    owner_name: str,
    owner_password: str | None = None,
    tenant_id: UUID | None = None,
    base_currency: str | None = None,
) -> ProvisionedTenant:
    """Yangi kompaniya: tenant + shablon rollari + egasi. Bitta tranzaksiyada."""
    template = load_template(template_key)
    new_id = tenant_id or uuid4()

    async with db_context(tenant_id=new_id) as session:
        tenant = Tenant(
            id=new_id,
            slug=slug,
            name=name,
            template_key=template.key,
            enabled_modules=template.enabled_modules,
            languages=template.languages,
            default_language=template.default_language,
            base_currency=base_currency or template.base_currency,
            timezone=template.timezone,
            settings={},
        )
        session.add(tenant)
        try:
            await session.flush()
        except IntegrityError as exc:
            raise Conflict("tenant.slug_taken") from exc

        owner_role: Role | None = None
        for spec in template.roles:
            role = Role(
                tenant_id=new_id,
                code=spec.code,
                name=spec.name.model_dump(),
                requires_2fa=spec.requires_2fa,
                is_system=True,
            )
            session.add(role)
            await session.flush()
            session.add_all(
                RolePermission(tenant_id=new_id, role_id=role.id, permission=p.code, scope=p.scope)
                for p in spec.permissions
            )
            if spec.code == "owner":
                owner_role = role
        assert owner_role is not None  # noqa: S101 - shablon tekshiruvi kafolatlaydi

        account, owner_created = await find_or_create_account(
            session,
            owner,
            full_name=owner_name,
            locale=template.default_language,
            password=owner_password,
            password_origin=tenant_password_origin(new_id),
        )
        membership = Membership(tenant_id=new_id, account_id=account.id, display_name=owner_name)
        session.add(membership)
        await session.flush()
        session.add(
            MembershipRole(tenant_id=new_id, membership_id=membership.id, role_id=owner_role.id)
        )

        await template_data.apply(session, new_id, settings=template.settings, seed=template.seed)

        await audit.record(
            session,
            tenant_id=new_id,
            action="tenant.created",
            object_type="tenant",
            object_id=new_id,
            new={"name": name, "slug": slug, "template": template.key},
        )
        await outbox.emit(
            session,
            tenant_id=new_id,
            event_type="tenant.created",
            payload={"tenant_id": str(new_id), "template": template.key},
        )
        return ProvisionedTenant(new_id, account.id, membership.id, owner_created)


async def get_tenant(session: AsyncSession, tenant_id: UUID) -> Tenant:
    tenant = (
        await session.execute(
            select(Tenant).where(Tenant.id == tenant_id, Tenant.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if tenant is None:
        raise NotFound()
    return tenant


def _validate_modules(modules: list[str]) -> list[str]:
    requested = set(modules)
    unknown = sorted(requested - set(MODULES))
    if unknown:
        raise ValidationFailed("validation.unknown_module", details={"modules": unknown})
    required = CORE_MODULES - {"platform"}
    if not required <= requested:
        raise ValidationFailed(
            "tenant.core_module_required", details={"modules": sorted(required - requested)}
        )
    problems = missing_dependencies(requested | {"platform"})
    if problems:
        raise ValidationFailed("tenant.module_dependency", details={"missing": problems})
    return sorted(requested - {"platform"})


async def update_tenant(
    session: AsyncSession,
    principal: Principal,
    *,
    name: str | None = None,
    languages: list[str] | None = None,
    default_language: str | None = None,
    timezone: str | None = None,
    enabled_modules: list[str] | None = None,
) -> Tenant:
    tenant = await get_tenant(session, principal.tenant_id)
    old = {
        "name": tenant.name,
        "languages": tenant.languages,
        "default_language": tenant.default_language,
        "timezone": tenant.timezone,
        "enabled_modules": tenant.enabled_modules,
    }

    if name is not None:
        tenant.name = name
    if languages is not None:
        if not languages or any(lang not in SUPPORTED for lang in languages):
            raise ValidationFailed("validation.language")
        tenant.languages = list(dict.fromkeys(languages))
    if default_language is not None:
        tenant.default_language = default_language
    if tenant.default_language not in tenant.languages:
        raise ValidationFailed("validation.language")
    if timezone is not None:
        try:
            ZoneInfo(timezone)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValidationFailed("validation.timezone") from exc
        tenant.timezone = timezone
    if enabled_modules is not None:
        from platform_core.services import billing

        tenant.enabled_modules = _validate_modules(enabled_modules)
        await billing.assert_modules_allowed(session, tenant.id, tenant.enabled_modules)

    new = {key: getattr(tenant, key) for key in old}
    changed = {key: value for key, value in new.items() if value != old[key]}
    if changed:
        await session.flush()
        await audit.record(
            session,
            tenant_id=tenant.id,
            actor=principal,
            action="tenant.updated",
            object_type="tenant",
            object_id=tenant.id,
            old={key: old[key] for key in changed},
            new=changed,
        )
        await outbox.emit(
            session,
            tenant_id=tenant.id,
            event_type="tenant.updated",
            payload={"changed": sorted(changed)},
        )
    return tenant


async def reapply_template(tenant_id: UUID) -> dict[str, int]:
    """Shablondagi yangi bo'limlarni mavjud tenantga qo'shadi (o'zgartirilganlarga tegmaydi)."""
    async with db_context(tenant_id=tenant_id) as session:
        tenant = await get_tenant(session, tenant_id)
        template = load_template(tenant.template_key)
        added_permissions = await _sync_system_roles(session, tenant_id, template)
        counts = await template_data.apply(
            session, tenant_id, settings=template.settings, seed=template.seed
        )
        return {**counts, "role_permissions": added_permissions}


async def _sync_system_roles(session: AsyncSession, tenant_id: UUID, template: Any) -> int:
    """Shablonga qo'shilgan yangi ruxsatlarni tizim rollariga qo'shadi (olib tashlamaydi)."""
    added = 0
    for spec in template.roles:
        role = (
            await session.scalars(
                select(Role).where(
                    Role.tenant_id == tenant_id, Role.code == spec.code, Role.deleted_at.is_(None)
                )
            )
        ).first()
        if role is None:
            role = Role(
                tenant_id=tenant_id,
                code=spec.code,
                name=spec.name.model_dump(),
                requires_2fa=spec.requires_2fa,
                is_system=True,
            )
            session.add(role)
            await session.flush()
        if not role.is_system:
            continue
        existing = set(
            (
                await session.scalars(
                    select(RolePermission.permission).where(RolePermission.role_id == role.id)
                )
            ).all()
        )
        for permission in spec.permissions:
            if permission.code not in existing:
                session.add(
                    RolePermission(
                        tenant_id=tenant_id,
                        role_id=role.id,
                        permission=permission.code,
                        scope=permission.scope,
                    )
                )
                added += 1
    await session.flush()
    return added
