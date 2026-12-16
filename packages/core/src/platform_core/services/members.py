"""Xodimlar (a'zolik): qo'shish, rol berish, kirishni bir amal bilan o'chirish (CLAUDE.md 4.8)."""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime
from uuid import UUID

from sqlalchemy import ColumnElement, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from platform_core.db.session import set_scope
from platform_core.errors import Conflict, NotFound, PermissionDenied, ValidationFailed
from platform_core.models import Account, Membership, MembershipRole, Role
from platform_core.models.crm import Company, Contact, Deal, Task
from platform_core.models.inbox import Conversation
from platform_core.rbac import Principal, Scope
from platform_core.security.passwords import hash_password
from platform_core.services import audit, outbox
from platform_core.services.accounts import (
    AccountLookup,
    find_account,
    find_or_create_account,
    tenant_password_origin,
)
from platform_core.services.auth import revoke_sessions
from platform_core.services.roles import OWNER, RoleView, assert_can_grant, get_roles_by_codes


@dataclass(frozen=True, slots=True)
class MemberView:
    id: UUID
    account_id: UUID
    display_name: str
    status: str
    roles: list[str]
    reports_to_id: UUID | None
    telegram_id: int | None
    email: str | None
    phone: str | None
    created_at: datetime
    # Faqat taklif javobida: vaqtinchalik parol qo'yildimi (mavjud shaxsniki o'zgarmaydi).
    password_set: bool = False
    # Xodim kartasi (shu kompaniyada): familiya, otasining ismi, tug'ilgan sana, lavozim
    last_name: str | None = None
    middle_name: str | None = None
    birth_date: date | None = None
    position: str | None = None
    hired_on: date | None = None


# Xodim kartasining tahrirlanadigan maydonlari (`memberships` ustunlari bilan bir xil nom)
PROFILE_FIELDS = ("last_name", "middle_name", "birth_date", "position", "hired_on")


def _audit_value(value: object) -> object:
    return value.isoformat() if isinstance(value, date) else value


def _apply_profile(
    membership: Membership, profile: Mapping[str, object] | None
) -> tuple[dict[str, object], dict[str, object]]:
    """Berilgan maydonlarni yozadi; (eski, yangi) — faqat o'zgarganlari (audit uchun)."""
    old: dict[str, object] = {}
    new: dict[str, object] = {}
    for key, value in (profile or {}).items():
        if key not in PROFILE_FIELDS:
            raise ValueError(f"noma'lum maydon: {key}")
        current = getattr(membership, key)
        if current != value:
            old[key], new[key] = _audit_value(current), _audit_value(value)
            setattr(membership, key, value)
    return old, new


async def _roles_of(
    session: AsyncSession, tenant_id: UUID, membership_ids: Iterable[UUID]
) -> dict[UUID, list[str]]:
    ids = list(membership_ids)
    if not ids:
        return {}
    rows = (
        await session.execute(
            select(MembershipRole.membership_id, Role.code)
            .join(Role, Role.id == MembershipRole.role_id)
            .where(
                MembershipRole.tenant_id == tenant_id,
                MembershipRole.membership_id.in_(ids),
                Role.deleted_at.is_(None),
            )
            .order_by(Role.code)
        )
    ).all()
    result: dict[UUID, list[str]] = {}
    for membership_id, code in rows:
        result.setdefault(membership_id, []).append(code)
    return result


def _view(membership: Membership, account: Account, roles: list[str]) -> MemberView:
    return MemberView(
        id=membership.id,
        account_id=account.id,
        display_name=membership.display_name,
        status=membership.status,
        roles=roles,
        reports_to_id=membership.reports_to_id,
        telegram_id=account.telegram_id,
        email=account.email,
        phone=account.phone,
        created_at=membership.created_at,
        last_name=membership.last_name,
        middle_name=membership.middle_name,
        birth_date=membership.birth_date,
        position=membership.position,
        hired_on=membership.hired_on,
    )


def _visible(principal: Principal, *, include_removed: bool = False) -> list[ColumnElement[bool]]:
    """`members.read` doirasiga mos shart: o'zi, jamoasi yoki hamma."""
    # Tenant sharti RLS'dan tashqari ham ochiq yoziladi: `own_memberships` policy'si
    # foydalanuvchining boshqa tenantlardagi a'zoliklarini ham ko'rsatadi.
    conditions: list[ColumnElement[bool]] = [
        Membership.tenant_id == principal.tenant_id,
    ]
    if not include_removed:
        conditions.append(Membership.deleted_at.is_(None))
    scope = principal.scope_of("members.read")
    if scope is Scope.OWN:
        conditions.append(Membership.id == principal.membership_id)
    elif scope is Scope.TEAM:
        conditions.append(
            or_(
                Membership.id == principal.membership_id,
                Membership.reports_to_id == principal.membership_id,
            )
        )
    elif scope is None:
        raise PermissionDenied()
    return conditions


async def list_members(
    session: AsyncSession,
    principal: Principal,
    *,
    cursor: UUID | None = None,
    limit: int = 50,
    include_removed: bool = False,
) -> tuple[list[MemberView], UUID | None]:
    """`include_removed` — olib tashlanganlar ham (tarixda ularning ismi ko'rinishi uchun)."""
    query = (
        select(Membership, Account)
        .join(Account, Account.id == Membership.account_id)
        .where(*_visible(principal, include_removed=include_removed))
    )
    if cursor is not None:
        query = query.where(Membership.id < cursor)
    rows = (await session.execute(query.order_by(Membership.id.desc()).limit(limit + 1))).all()
    page = [(m, a) for m, a in rows[:limit]]
    roles = await _roles_of(session, principal.tenant_id, (m.id for m, _ in page))
    items = [_view(m, a, roles.get(m.id, [])) for m, a in page]
    return items, (items[-1].id if len(rows) > limit else None)


async def _get(session: AsyncSession, tenant_id: UUID, membership_id: UUID) -> Membership:
    membership = (
        await session.execute(
            select(Membership).where(
                Membership.id == membership_id,
                Membership.tenant_id == tenant_id,
                Membership.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if membership is None:
        raise NotFound()
    return membership


async def _load_view(
    session: AsyncSession, tenant_id: UUID, *conditions: ColumnElement[bool]
) -> MemberView:
    row = (
        await session.execute(
            select(Membership, Account)
            .join(Account, Account.id == Membership.account_id)
            .where(Membership.tenant_id == tenant_id, *conditions)
        )
    ).one_or_none()
    if row is None:
        raise NotFound()
    membership, account = row
    roles = await _roles_of(session, tenant_id, [membership.id])
    return _view(membership, account, roles.get(membership.id, []))


async def get_member(
    session: AsyncSession, principal: Principal, membership_id: UUID
) -> MemberView:
    """Bitta xodim, `members.read` doirasi ichida."""
    return await _load_view(
        session, principal.tenant_id, *_visible(principal), Membership.id == membership_id
    )


async def _set_roles(
    session: AsyncSession, membership: Membership, roles: list[RoleView], created_by: UUID | None
) -> None:
    await session.execute(
        delete(MembershipRole).where(MembershipRole.membership_id == membership.id)
    )
    session.add_all(
        MembershipRole(
            tenant_id=membership.tenant_id,
            membership_id=membership.id,
            role_id=role.id,
            created_by=created_by,
        )
        for role in roles
    )
    await session.flush()


async def _assert_owner_remains(session: AsyncSession, tenant_id: UUID) -> None:
    owners = (
        await session.execute(
            select(func.count())
            .select_from(MembershipRole)
            .join(Role, Role.id == MembershipRole.role_id)
            .join(Membership, Membership.id == MembershipRole.membership_id)
            .where(
                MembershipRole.tenant_id == tenant_id,
                Role.code == OWNER,
                Membership.status == "active",
                Membership.deleted_at.is_(None),
            )
        )
    ).scalar_one()
    if owners < 1:
        raise Conflict("members.last_owner")


async def _assert_can_manage(
    session: AsyncSession, principal: Principal, membership: Membership
) -> None:
    """O'zidan kengroq ruxsatli xodimni (masalan, admin egani) o'zgartirib bo'lmaydi."""
    codes = (await _roles_of(session, principal.tenant_id, [membership.id])).get(membership.id, [])
    try:
        for role in await get_roles_by_codes(session, principal.tenant_id, codes):
            assert_can_grant(principal, role.grants)
    except PermissionDenied as exc:
        raise PermissionDenied("members.cannot_manage_higher") from exc


async def _validate_reports_to(
    session: AsyncSession, tenant_id: UUID, membership_id: UUID | None, reports_to_id: UUID
) -> None:
    if reports_to_id == membership_id:
        raise ValidationFailed("validation.reports_to")
    try:
        manager = await _get(session, tenant_id, reports_to_id)
    except NotFound as exc:
        raise ValidationFailed("validation.reports_to") from exc
    if manager.status != "active":
        raise ValidationFailed("validation.reports_to")


async def add_member(
    session: AsyncSession,
    principal: Principal,
    *,
    lookup: AccountLookup | Sequence[AccountLookup],
    display_name: str,
    role_codes: list[str],
    reports_to_id: UUID | None = None,
    password: str | None = None,
    profile: Mapping[str, object] | None = None,
) -> MemberView:
    """Xodim qo'shadi. Shaxs boshqa kompaniyada allaqachon bo'lsa — o'sha shaxsga bog'lanadi.

    Bir nechta kalit (Telegram ID, email, telefon) birga berilishi mumkin — `find_or_create_account`.
    """
    lookups = [lookup] if isinstance(lookup, AccountLookup) else list(lookup)
    from platform_core.services import billing

    await billing.assert_seat_available(session, principal.tenant_id)
    roles = await get_roles_by_codes(session, principal.tenant_id, role_codes)
    for role in roles:
        assert_can_grant(principal, role.grants)
    if reports_to_id is not None:
        await _validate_reports_to(session, principal.tenant_id, None, reports_to_id)

    account, created = await find_or_create_account(
        session,
        lookups,
        full_name=display_name,
        locale=principal.locale,
        password=password,
        password_origin=tenant_password_origin(principal.tenant_id),
        attach_to_tenant=principal.tenant_id,
    )
    membership = (
        await session.execute(
            select(Membership).where(
                Membership.tenant_id == principal.tenant_id, Membership.account_id == account.id
            )
        )
    ).scalar_one_or_none()
    if membership is not None and membership.status == "active" and membership.deleted_at is None:
        raise Conflict("members.already_exists")

    if membership is None:
        membership = Membership(
            tenant_id=principal.tenant_id,
            account_id=account.id,
            display_name=display_name,
            reports_to_id=reports_to_id,
            created_by=principal.account_id,
        )
        session.add(membership)
    else:  # avval o'chirilgan xodim qayta qo'shilmoqda
        membership.display_name = display_name
        membership.reports_to_id = reports_to_id
        membership.status = "active"
        membership.deactivated_at = None
        membership.deleted_at = None
    _, profile_new = _apply_profile(membership, profile)
    await session.flush()
    await _set_roles(session, membership, roles, principal.account_id)

    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="member.added",
        object_type="membership",
        object_id=membership.id,
        new={
            "display_name": display_name,
            "roles": role_codes,
            "lookup": "+".join(item.kind for item in lookups),
            **profile_new,
        },
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type="member.added",
        payload={"membership_id": str(membership.id), "roles": role_codes},
    )
    view = _view(membership, account, sorted(role_codes))
    return replace(view, password_set=created and bool(password))


async def update_member(
    session: AsyncSession,
    principal: Principal,
    membership_id: UUID,
    *,
    display_name: str | None = None,
    role_codes: list[str] | None = None,
    reports_to_id: UUID | None = None,
    clear_reports_to: bool = False,
    profile: Mapping[str, object] | None = None,
) -> MemberView:
    """`profile` — faqat berilgan kalitlar o'zgaradi (`None` qiymat maydonni tozalaydi)."""
    membership = await _get(session, principal.tenant_id, membership_id)
    await _assert_can_manage(session, principal, membership)
    old, new = _apply_profile(membership, profile)

    if display_name is not None and display_name != membership.display_name:
        old["display_name"], new["display_name"] = membership.display_name, display_name
        membership.display_name = display_name

    target_reports_to = None if clear_reports_to else reports_to_id
    if (clear_reports_to or reports_to_id is not None) and (
        target_reports_to != membership.reports_to_id
    ):
        if target_reports_to is not None:
            await _validate_reports_to(
                session, principal.tenant_id, membership.id, target_reports_to
            )
        old["reports_to_id"] = str(membership.reports_to_id) if membership.reports_to_id else None
        new["reports_to_id"] = str(target_reports_to) if target_reports_to else None
        membership.reports_to_id = target_reports_to

    if role_codes is not None:
        current = (await _roles_of(session, principal.tenant_id, [membership.id])).get(
            membership.id, []
        )
        if sorted(set(role_codes)) != current:
            roles = await get_roles_by_codes(session, principal.tenant_id, role_codes)
            for role in roles:
                assert_can_grant(principal, role.grants)
            await _set_roles(session, membership, roles, principal.account_id)
            await _assert_owner_remains(session, principal.tenant_id)
            old["roles"], new["roles"] = current, sorted(set(role_codes))

    if new:
        await session.flush()
        await audit.record(
            session,
            tenant_id=principal.tenant_id,
            actor=principal,
            action="member.updated",
            object_type="membership",
            object_id=membership.id,
            old=old,
            new=new,
        )
        if "roles" in new:
            await outbox.emit(
                session,
                tenant_id=principal.tenant_id,
                event_type="member.roles_changed",
                payload={"membership_id": str(membership.id), "roles": new["roles"]},
            )
    return await _load_view(session, principal.tenant_id, Membership.id == membership.id)


def _work_of(
    tenant_id: UUID, membership_id: UUID
) -> dict[str, tuple[InstrumentedAttribute[UUID | None], list[ColumnElement[bool]]]]:
    """Xodimning tugallanmagan ishi: (mas'ul ustuni, shartlar). O'tkazish va olib tashlash uchun."""
    return {
        "contacts": (
            Contact.owner_id,
            [Contact.tenant_id == tenant_id, Contact.owner_id == membership_id],
        ),
        "companies": (
            Company.owner_id,
            [Company.tenant_id == tenant_id, Company.owner_id == membership_id],
        ),
        "deals": (
            Deal.owner_id,
            [
                Deal.tenant_id == tenant_id,
                Deal.owner_id == membership_id,
                Deal.stage_kind == "open",
            ],
        ),
        "tasks": (
            Task.assignee_id,
            [
                Task.tenant_id == tenant_id,
                Task.assignee_id == membership_id,
                Task.status == "open",
            ],
        ),
        "conversations": (
            Conversation.assignee_id,
            [Conversation.tenant_id == tenant_id, Conversation.assignee_id == membership_id],
        ),
    }


async def transfer_ownership(
    session: AsyncSession, tenant_id: UUID, from_id: UUID, to_id: UUID
) -> dict[str, int]:
    """Xodimning ishini boshqasiga o'tkazadi: mijozlar, kompaniyalar, ochiq bitimlar, ochiq
    vazifalar va suhbatlar. Yopilgan bitimlar tarixi (KPI, mukofot) o'z egasida qoladi.
    """
    statements = {
        key: update(owner.class_).where(*conditions).values({owner.key: to_id})
        for key, (owner, conditions) in _work_of(tenant_id, from_id).items()
    }
    counts: dict[str, int] = {}
    for key, statement in statements.items():
        result = await session.execute(statement)
        counts[key] = int(getattr(result, "rowcount", 0) or 0)
    return counts


async def deactivate_member(
    session: AsyncSession,
    principal: Principal,
    membership_id: UUID,
    *,
    transfer_to_id: UUID | None = None,
) -> MemberView:
    """Xodim ishdan ketdi: kirish darhol yopiladi, sessiyalar bekor qilinadi.

    `transfer_to_id` berilsa — uning mijozlari, ochiq bitimlari, vazifalari va suhbatlari shu
    xodimga o'tkaziladi (CLAUDE.md 4.8). Allaqachon bo'shatilgan xodim uchun ham chaqirish
    mumkin (o'tkazishni keyinroq bajarish).
    """
    membership = await _get(session, principal.tenant_id, membership_id)
    if membership.id == principal.membership_id:
        raise Conflict("members.cannot_deactivate_self")
    await _assert_can_manage(session, principal, membership)
    if transfer_to_id is not None:
        target = await session.get(Membership, transfer_to_id)
        if (
            target is None
            or target.tenant_id != principal.tenant_id
            or target.id == membership.id
            or target.status != "active"
            or target.deleted_at is not None
        ):
            raise ValidationFailed("members.transfer_invalid")

    if membership.status != "deactivated":
        membership.status = "deactivated"
        membership.deactivated_at = datetime.now(UTC)
        await session.flush()
        await _assert_owner_remains(session, principal.tenant_id)
        revoked = await revoke_sessions(
            session,
            tenant_id=principal.tenant_id,
            membership_id=membership.id,
            reason="member_deactivated",
        )
        await audit.record(
            session,
            tenant_id=principal.tenant_id,
            actor=principal,
            action="member.deactivated",
            object_type="membership",
            object_id=membership.id,
            old={"status": "active"},
            new={"status": "deactivated", "sessions_revoked": revoked},
        )
        await outbox.emit(
            session,
            tenant_id=principal.tenant_id,
            event_type="member.deactivated",
            payload={
                "membership_id": str(membership.id),
                "account_id": str(membership.account_id),
                "reports_to_id": str(membership.reports_to_id)
                if membership.reports_to_id
                else None,
            },
        )
    if transfer_to_id is not None:
        moved = await transfer_ownership(
            session, principal.tenant_id, membership.id, transfer_to_id
        )
        if any(moved.values()):
            await audit.record(
                session,
                tenant_id=principal.tenant_id,
                actor=principal,
                action="member.work_transferred",
                object_type="membership",
                object_id=membership.id,
                new={"to": str(transfer_to_id), **moved},
            )
    return await _load_view(session, principal.tenant_id, Membership.id == membership.id)


async def remove_member(session: AsyncSession, principal: Principal, membership_id: UUID) -> None:
    """Kirishi o'chirilgan xodimni ro'yxatdan olib tashlaydi (soft delete).

    Tarix (audit, yopilgan bitimlar) o'zgarmaydi, shu kalit bilan qayta qo'shilsa — tiklanadi.
    Ishi boshqasiga o'tkazilmagan xodim olib tashlanmaydi: mijozlari egasiz qolib ketmasin.
    """
    membership = await _get(session, principal.tenant_id, membership_id)
    if membership.status != "deactivated":
        raise Conflict("members.remove_active")
    await _assert_can_manage(session, principal, membership)
    for owner, conditions in _work_of(principal.tenant_id, membership.id).values():
        row = (owner.class_.deleted_at.is_(None),) if hasattr(owner.class_, "deleted_at") else ()
        if await session.scalar(select(owner).where(*conditions, *row).limit(1)):
            raise Conflict("members.remove_has_work")
    membership.deleted_at = datetime.now(UTC)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="member.removed",
        object_type="membership",
        object_id=membership.id,
        old={"display_name": membership.display_name},
    )


async def change_contacts(
    session: AsyncSession,
    principal: Principal,
    membership_id: UUID,
    contacts: Mapping[str, AccountLookup | None],
) -> MemberView:
    """Xodimning kirish email/telefonini o'zgartiradi (masalan, taklifda xato yozilgan raqam).

    `contacts`: kalit `email`/`phone`; berilmagani o'zgarmaydi, `None` — o'chiriladi. Shaxs (`accounts`) kompaniyalarga umumiy,
    shuning uchun cheklovlar parol tiklash bilan bir xil: o'zinikini, o'zidan kengroq ruxsatli
    xodimnikini, boshqa kompaniyada ham ishlaydigan yoki platforma admini bo'lgan shaxsnikini
    o'zgartirib bo'lmaydi. Yangi qiymat boshqa shaxsda band bo'lsa — rad etiladi.
    """
    from platform_core.services import platform_settings

    membership = await _get(session, principal.tenant_id, membership_id)
    if membership.id == principal.membership_id:
        raise Conflict("members.contact_self")
    if membership.status != "active":
        raise Conflict("members.password_inactive")
    await _assert_can_manage(session, principal, membership)

    changes = dict(contacts)
    if not set(changes) <= {"email", "phone"}:
        raise ValueError(f"noma'lum maydon: {sorted(changes)}")

    # Band emasligi: boshqa shaxsning qatori faqat aniq kalit bilan ko'rinadi (login_lookup)
    taken: list[Account] = []
    try:
        for lookup in changes.values():
            if lookup is not None:
                await set_scope(session, login_lookup=lookup.key)
                found = await find_account(session, lookup)
                if found is not None and found.id != membership.account_id:
                    taken.append(found)
    finally:
        await set_scope(session, login_lookup=None)
    if taken:
        raise Conflict("members.contact_taken")

    old: dict[str, object] = {}
    new: dict[str, object] = {}
    await set_scope(session, account_id=membership.account_id)
    try:
        elsewhere = await session.scalar(
            select(func.count())
            .select_from(Membership)
            .where(
                Membership.account_id == membership.account_id,
                Membership.tenant_id != principal.tenant_id,
                Membership.status == "active",
                Membership.deleted_at.is_(None),
            )
        )
        if elsewhere or await platform_settings.is_admin(session, membership.account_id):
            raise Conflict("members.contact_shared")
        account = await session.get(Account, membership.account_id)
        if account is None:
            raise NotFound()
        values = {
            key: lookup.value if lookup is not None else None for key, lookup in changes.items()
        }
        final = {"email": account.email, "phone": account.phone, **values}
        if final["email"] is None and final["phone"] is None and account.telegram_id is None:
            raise ValidationFailed("members.contact_required")
        for key, value in values.items():
            if getattr(account, key) != value:
                old[key], new[key] = getattr(account, key), value
                setattr(account, key, value)
        await session.flush()
    finally:
        await set_scope(session, account_id=principal.account_id)

    if new:
        await audit.record(
            session,
            tenant_id=principal.tenant_id,
            actor=principal,
            action="member.contacts_changed",
            object_type="membership",
            object_id=membership.id,
            old=old,
            new=new,
        )
    return await _load_view(session, principal.tenant_id, Membership.id == membership.id)


async def reset_password(
    session: AsyncSession, principal: Principal, membership_id: UUID, *, new_password: str
) -> int:
    """Parolni unutgan xodimga vaqtinchalik parol o'rnatadi; yopilgan sessiyalar sonini qaytaradi.

    Shaxs (`accounts`) kompaniyalarga umumiy, shuning uchun cheklovlar qattiq:
    - o'zinikini bu yerdan almashtirib bo'lmaydi (profil — joriy parol bilan);
    - o'zidan kengroq ruxsatli xodimniki ham (admin egasining parolini almashtira olmaydi);
    - shaxs boshqa kompaniyada ham faol xodim yoki platforma admini bo'lsa — rad etiladi:
      bir kompaniya admini boshqasidagi (yoki platformadagi) kirishni egallab olmasligi kerak.
    2FA o'zgarmaydi: parolni bilgan admin 2FA'li hisobga baribir kira olmaydi.
    """
    from platform_core.services import platform_settings

    membership = await _get(session, principal.tenant_id, membership_id)
    if membership.id == principal.membership_id:
        raise Conflict("members.password_self")
    if membership.status != "active":
        raise Conflict("members.password_inactive")
    await _assert_can_manage(session, principal, membership)

    # Shaxsning boshqa kompaniyalardagi a'zoligi va o'z qatori faqat uning nomidan ko'rinadi
    # (own_memberships / account_self policy). Tekshiruv va yozuv shu qisqa oraliqda bajariladi.
    await set_scope(session, account_id=membership.account_id)
    try:
        elsewhere = await session.scalar(
            select(func.count())
            .select_from(Membership)
            .where(
                Membership.account_id == membership.account_id,
                Membership.tenant_id != principal.tenant_id,
                Membership.status == "active",
                Membership.deleted_at.is_(None),
            )
        )
        if elsewhere or await platform_settings.is_admin(session, membership.account_id):
            raise Conflict("members.password_shared")
        account = await session.get(Account, membership.account_id)
        if account is None:
            raise NotFound()
        if account.email is None and account.phone is None:
            raise Conflict("members.password_no_login")
        account.password_hash = hash_password(new_password)
        account.password_origin = tenant_password_origin(principal.tenant_id)
        await session.flush()
    finally:
        await set_scope(session, account_id=principal.account_id)

    revoked = await revoke_sessions(
        session,
        tenant_id=principal.tenant_id,
        membership_id=membership.id,
        reason="password_reset",
    )
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="member.password_reset",
        object_type="membership",
        object_id=membership.id,
        new={"sessions_revoked": revoked},
    )
    return revoked
