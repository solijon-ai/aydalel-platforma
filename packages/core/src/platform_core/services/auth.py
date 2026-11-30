"""Kirish: Telegram Mini App yoki login + parol, 2FA, sessiyalar (CLAUDE.md 4.2).

Kirish funksiyalari o'z tranzaksiyasini o'zi boshqaradi: muvaffaqiyatsiz urinish ham bazaga
yozilishi kerak, shuning uchun xato tranzaksiya yopilgandan keyin ko'tariladi.
"""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import rbac
from platform_core.config import get_settings
from platform_core.context import get_request_context
from platform_core.db.session import db_context, set_scope
from platform_core.errors import (
    AppError,
    AuthError,
    Conflict,
    PermissionDenied,
    RateLimited,
    ValidationFailed,
)
from platform_core.models import (
    Account,
    AuthEvent,
    AuthSession,
    Membership,
    MembershipRole,
    Role,
    Tenant,
)
from platform_core.rbac import Principal
from platform_core.security import totp
from platform_core.security.crypto import decrypt, encrypt
from platform_core.security.passwords import hash_password, needs_rehash, verify_password
from platform_core.security.telegram import verify_init_data
from platform_core.security.tokens import (
    AccessClaims,
    create_access_token,
    hash_token,
    new_refresh_token,
)
from platform_core.services import audit, outbox
from platform_core.services.accounts import AccountLookup, find_account, get_own_account

_FAILURE_KINDS = ("login_failed", "mfa_failed")


@dataclass(frozen=True, slots=True)
class LoginResult:
    access_token: str
    expires_in: int
    refresh_token: str
    refresh_expires_at: datetime
    tenant_id: UUID
    mfa_setup_required: bool


def _lookup_hash(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def _totp_context(account_id: UUID) -> str:
    return f"totp:{account_id}"


async def _record_event(
    session: AsyncSession, key: str, kind: str, account_id: UUID | None = None
) -> None:
    ctx = get_request_context()
    session.add(
        AuthEvent(
            lookup_hash=_lookup_hash(key),
            account_id=account_id,
            kind=kind,
            ip=ctx.ip,
            user_agent=ctx.user_agent,
        )
    )
    await session.flush()


async def record_event(
    session: AsyncSession, key: str, kind: str, account_id: UUID | None = None
) -> None:
    """Kirish jurnaliga (auth_events) yozuv — boshqa servislar uchun."""
    await _record_event(session, key, kind, account_id)


async def _recent_failures(session: AsyncSession, key: str) -> int:
    """Oxirgi muvaffaqiyatli kirishdan keyingi, oyna ichidagi muvaffaqiyatsiz urinishlar."""
    settings = get_settings()
    since = datetime.now(UTC) - timedelta(minutes=settings.login_failure_window_minutes)
    kinds = (
        await session.scalars(
            select(AuthEvent.kind)
            .where(
                AuthEvent.lookup_hash == _lookup_hash(key),
                AuthEvent.created_at >= since,
                AuthEvent.kind.in_((*_FAILURE_KINDS, "login_ok")),
            )
            .order_by(AuthEvent.id.desc())
            .limit(settings.login_max_failures * 4)
        )
    ).all()
    failures = 0
    for kind in kinds:
        if kind == "login_ok":
            break
        failures += 1
    return failures


async def _alert_account_tenants(
    session: AsyncSession, account: Account, event_type: str, payload: dict[str, str | None]
) -> None:
    """Shaxs a'zo bo'lgan har bir tenantga xavfsizlik hodisasini yuboradi."""
    await set_scope(session, account_id=account.id)
    tenant_ids = (
        await session.scalars(
            select(Membership.tenant_id).where(
                Membership.account_id == account.id, Membership.status == "active"
            )
        )
    ).all()
    for tenant_id in tenant_ids:
        await set_scope(session, tenant_id=tenant_id)
        await outbox.emit(
            session,
            tenant_id=tenant_id,
            event_type=event_type,
            payload={"account_id": str(account.id), **payload},
        )
    await set_scope(session, tenant_id=None)


async def _register_failure(
    session: AsyncSession, key: str, account: Account | None, kind: str
) -> None:
    await _record_event(session, key, kind, account.id if account else None)
    # Chegaraga aynan yetgan paytda bir marta ogohlantiramiz (CLAUDE.md 4.4).
    if account is not None and await _recent_failures(session, key) == (
        get_settings().login_max_failures
    ):
        await _alert_account_tenants(
            session, account, "security.bruteforce_suspected", {"ip": get_request_context().ip}
        )


async def _open_session(
    session: AsyncSession,
    account: Account,
    lookup: AccountLookup,
    *,
    tenant_id: UUID | None,
    totp_code: str | None,
) -> LoginResult:
    settings = get_settings()
    await set_scope(session, account_id=account.id)

    rows = (
        await session.execute(
            select(Membership, Tenant)
            .join(Tenant, Tenant.id == Membership.tenant_id)
            .where(
                Membership.account_id == account.id,
                Membership.status == "active",
                Membership.deleted_at.is_(None),
                Tenant.status == "active",
                Tenant.deleted_at.is_(None),
            )
            .order_by(Tenant.name)
        )
    ).all()
    choices = [(m, t) for m, t in rows]
    if not choices:
        raise PermissionDenied("auth.no_membership")
    if tenant_id is not None:
        choices = [(m, t) for m, t in choices if t.id == tenant_id]
        if not choices:
            raise PermissionDenied("auth.no_membership")
    elif len(choices) > 1:
        raise Conflict(
            "auth.tenant_selection_required",
            details={"tenants": [{"id": str(t.id), "name": t.name} for _, t in choices]},
        )
    membership, tenant = choices[0]
    await set_scope(session, tenant_id=tenant.id)

    requires_2fa = bool(
        (
            await session.execute(
                select(func.count())
                .select_from(MembershipRole)
                .join(Role, Role.id == MembershipRole.role_id)
                .where(
                    MembershipRole.membership_id == membership.id,
                    MembershipRole.tenant_id == tenant.id,
                    Role.requires_2fa.is_(True),
                    Role.deleted_at.is_(None),
                )
            )
        ).scalar_one()
    )

    # 2FA har bir yangi sessiyada so'raladi. `mfa_passed` faqat kod haqiqatan tekshirilganda
    # true bo'ladi: xodimga keyinroq 2FA talab qiladigan rol berilsa, ochiq sessiyasi ham
    # darhol cheklanadi. Rol talab qilsa-yu 2FA hali yoqilmagan bo'lsa — sessiya ochiladi,
    # lekin faqat 2FA'ni sozlash endpointlari ishlaydi.
    mfa_passed = False
    if account.totp_enabled_at is not None and account.totp_secret_enc:
        if not totp_code:
            raise AuthError("auth.mfa_required")
        secret = decrypt(account.totp_secret_enc, context=_totp_context(account.id))
        if not totp.verify(secret, totp_code):
            await _register_failure(session, lookup.key, account, "mfa_failed")
            raise AuthError("auth.mfa_invalid")
        mfa_passed = True

    ctx = get_request_context()
    now = datetime.now(UTC)
    known_agents = (
        await session.scalars(
            select(AuthSession.user_agent).where(AuthSession.account_id == account.id).limit(500)
        )
    ).all()
    new_device = bool(known_agents) and ctx.user_agent not in known_agents

    refresh_token = new_refresh_token()
    auth_session = AuthSession(
        tenant_id=tenant.id,
        account_id=account.id,
        membership_id=membership.id,
        token_hash=hash_token(refresh_token),
        mfa_passed=mfa_passed,
        ip=ctx.ip,
        user_agent=ctx.user_agent,
        last_used_at=now,
        expires_at=now + timedelta(days=settings.refresh_token_ttl_days),
    )
    session.add(auth_session)
    await session.flush()

    await _record_event(session, lookup.key, "login_ok", account.id)
    await audit.record(
        session,
        tenant_id=tenant.id,
        actor_account_id=account.id,
        actor_membership_id=auth_session.membership_id,
        action="auth.login",
        object_type="session",
        object_id=auth_session.id,
        new={"method": lookup.kind, "new_device": new_device},
    )
    if new_device:
        await outbox.emit(
            session,
            tenant_id=tenant.id,
            event_type="auth.new_device_login",
            payload={
                "account_id": str(account.id),
                "membership_id": str(membership.id),
                "ip": ctx.ip,
                "user_agent": ctx.user_agent,
            },
        )

    access_token, expires_in = create_access_token(
        AccessClaims(account.id, tenant.id, membership.id, auth_session.id)
    )
    return LoginResult(
        access_token=access_token,
        expires_in=expires_in,
        refresh_token=refresh_token,
        refresh_expires_at=auth_session.expires_at,
        tenant_id=tenant.id,
        mfa_setup_required=requires_2fa and not mfa_passed,
    )


async def _authenticate(
    lookup: AccountLookup,
    check: Callable[[Account | None], bool],
    *,
    tenant_id: UUID | None,
    totp_code: str | None,
    unknown_account_error: AppError,
    count_failures: bool,
) -> LoginResult:
    failure: AppError | None = None
    result: LoginResult | None = None
    async with db_context(login_lookup=lookup.key) as session:
        if await _recent_failures(session, lookup.key) >= get_settings().login_max_failures:
            failure = RateLimited("auth.locked")
        else:
            account = await find_account(session, lookup)
            verified = check(account)
            if account is None or account.status != "active" or not verified:
                failure = unknown_account_error
                if count_failures:
                    await _register_failure(session, lookup.key, account, "login_failed")
            else:
                try:
                    result = await _open_session(
                        session, account, lookup, tenant_id=tenant_id, totp_code=totp_code
                    )
                except AppError as exc:
                    failure = exc
    if failure is not None:
        raise failure
    assert result is not None  # noqa: S101
    return result


async def login_with_telegram(
    init_data: str, *, tenant_id: UUID | None = None, totp_code: str | None = None
) -> LoginResult:
    """Mini App: `initData` imzosi serverda tekshiriladi. Notanish foydalanuvchi kira olmaydi —
    avval kompaniya uni xodim sifatida qo'shishi kerak."""
    from platform_core.services import platform_settings

    settings = get_settings()
    user = verify_init_data(
        init_data,
        await platform_settings.get("staff_bot_token"),
        max_age_seconds=settings.telegram_auth_max_age_seconds,
    )
    return await _authenticate(
        AccountLookup.telegram(user.id),
        lambda account: account is not None,
        tenant_id=tenant_id,
        totp_code=totp_code,
        unknown_account_error=PermissionDenied("auth.no_membership"),
        count_failures=False,
    )


async def login_with_password(
    login: str, password: str, *, tenant_id: UUID | None = None, totp_code: str | None = None
) -> LoginResult:
    try:
        lookup = AccountLookup.from_login(login)
    except AppError as exc:
        raise AuthError("auth.invalid_credentials") from exc

    def check(account: Account | None) -> bool:
        return verify_password(account.password_hash if account else None, password)

    result = await _authenticate(
        lookup,
        check,
        tenant_id=tenant_id,
        totp_code=totp_code,
        unknown_account_error=AuthError("auth.invalid_credentials"),
        count_failures=True,
    )
    await _rehash_if_needed(lookup, password)
    return result


async def _rehash_if_needed(lookup: AccountLookup, password: str) -> None:
    """Argon2 parametrlari kuchaytirilgan bo'lsa, xeshni yangilaydi."""
    async with db_context(login_lookup=lookup.key) as session:
        account = await find_account(session, lookup)
        if account and account.password_hash and needs_rehash(account.password_hash):
            await set_scope(session, account_id=account.id)
            account.password_hash = hash_password(password)


async def _find_session_by_token(session: AsyncSession, token_hash: str) -> AuthSession | None:
    """Avval qulfsiz topadi, RLS kontekstini o'rnatadi, keyin qatorni qulflab qayta o'qiydi.
    (`FOR UPDATE` yozish policy'sini talab qiladi, u esa tenant konteksti bilan ishlaydi.)"""
    condition = or_(AuthSession.token_hash == token_hash, AuthSession.prev_token_hash == token_hash)
    found = (await session.execute(select(AuthSession).where(condition))).scalar_one_or_none()
    if found is None:
        return None
    await set_scope(session, tenant_id=found.tenant_id, account_id=found.account_id)
    return (
        await session.execute(
            select(AuthSession)
            .where(AuthSession.id == found.id, condition)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()


async def refresh_session(refresh_token: str) -> LoginResult:
    """Refresh tokenni almashtiradi (rotatsiya). Eski token qayta kelsa — sessiya yopiladi."""
    settings = get_settings()
    token_hash = hash_token(refresh_token)
    key = f"rt:{token_hash}"
    invalid = AuthError("auth.session_invalid")
    failure: AppError | None = None
    result: LoginResult | None = None

    async with db_context(login_lookup=key) as session:
        auth_session = await _find_session_by_token(session, token_hash)
        now = datetime.now(UTC)
        if (
            auth_session is None
            or auth_session.revoked_at is not None
            or auth_session.expires_at <= now
        ):
            failure = invalid
        elif auth_session.prev_token_hash == token_hash:
            rotated_at = auth_session.rotated_at or now
            grace = timedelta(seconds=settings.refresh_reuse_grace_seconds)
            if now - rotated_at <= grace:
                # Ikki so'rov bir vaqtda kelgan (masalan, ikkita oyna): o'g'irlik emas.
                failure = Conflict("auth.refresh_race")
            else:
                auth_session.revoked_at = now
                auth_session.revoke_reason = "refresh_token_reuse"
                await _record_event(session, key, "refresh_reuse", auth_session.account_id)
                await audit.record(
                    session,
                    tenant_id=auth_session.tenant_id,
                    actor_account_id=auth_session.account_id,
                    actor_membership_id=auth_session.membership_id,
                    action="auth.session_revoked",
                    object_type="session",
                    object_id=auth_session.id,
                    new={"reason": "refresh_token_reuse"},
                )
                await outbox.emit(
                    session,
                    tenant_id=auth_session.tenant_id,
                    event_type="security.refresh_token_reuse",
                    payload={
                        "account_id": str(auth_session.account_id),
                        "ip": get_request_context().ip,
                    },
                )
                failure = invalid
        else:
            try:
                principal = await rbac.load_principal(
                    session,
                    tenant_id=auth_session.tenant_id,
                    account_id=auth_session.account_id,
                    membership_id=auth_session.membership_id,
                    session_id=auth_session.id,
                )
            except AuthError as exc:
                failure = exc
            else:
                new_token = new_refresh_token()
                auth_session.prev_token_hash = token_hash
                auth_session.token_hash = hash_token(new_token)
                auth_session.rotated_at = now
                auth_session.last_used_at = now
                await session.flush()
                access_token, expires_in = create_access_token(
                    AccessClaims(
                        auth_session.account_id,
                        auth_session.tenant_id,
                        auth_session.membership_id,
                        auth_session.id,
                    )
                )
                result = LoginResult(
                    access_token=access_token,
                    expires_in=expires_in,
                    refresh_token=new_token,
                    refresh_expires_at=auth_session.expires_at,
                    tenant_id=auth_session.tenant_id,
                    mfa_setup_required=principal.mfa_pending,
                )

    if failure is not None:
        raise failure
    assert result is not None  # noqa: S101
    return result


async def logout(refresh_token: str) -> None:
    token_hash = hash_token(refresh_token)
    async with db_context(login_lookup=f"rt:{token_hash}") as session:
        auth_session = await _find_session_by_token(session, token_hash)
        if auth_session is None or auth_session.revoked_at is not None:
            return
        auth_session.revoked_at = datetime.now(UTC)
        auth_session.revoke_reason = "logout"
        await audit.record(
            session,
            tenant_id=auth_session.tenant_id,
            actor_account_id=auth_session.account_id,
            actor_membership_id=auth_session.membership_id,
            action="auth.logout",
            object_type="session",
            object_id=auth_session.id,
        )


async def revoke_sessions(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    membership_id: UUID,
    reason: str,
    except_session_id: UUID | None = None,
) -> int:
    """Xodimning shu tenantdagi barcha faol sessiyalarini yopadi."""
    statement = (
        update(AuthSession)
        .where(
            AuthSession.tenant_id == tenant_id,
            AuthSession.membership_id == membership_id,
            AuthSession.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(UTC), revoke_reason=reason)
        .returning(AuthSession.id)
    )
    if except_session_id is not None:
        statement = statement.where(AuthSession.id != except_session_id)
    return len((await session.scalars(statement)).all())


async def totp_setup(session: AsyncSession, principal: Principal) -> str:
    """Yangi TOTP sirini yaratadi va autentifikator ilovasi uchun `otpauth://` havola qaytaradi."""
    account = await get_own_account(session, principal.account_id)
    if account.totp_enabled_at is not None:
        raise Conflict("auth.mfa_already_enabled")
    secret = totp.new_secret()
    account.totp_secret_enc = encrypt(secret, context=_totp_context(account.id))
    await session.flush()
    tenant = await session.get_one(Tenant, principal.tenant_id)
    label = account.email or account.phone or principal.display_name
    return totp.provisioning_uri(secret, account_label=label, issuer=tenant.name)


async def totp_enable(session: AsyncSession, principal: Principal, code: str) -> None:
    account = await get_own_account(session, principal.account_id)
    if account.totp_enabled_at is not None:
        raise Conflict("auth.mfa_already_enabled")
    if not account.totp_secret_enc:
        raise Conflict("auth.mfa_not_started")
    secret = decrypt(account.totp_secret_enc, context=_totp_context(account.id))
    if not totp.verify(secret, code):
        # 422, 401 emas: sessiya haqiqiy, faqat kod noto'g'ri. 401 bo'lsa mijoz uni "sessiya
        # tugadi" deb tushunib, foydalanuvchini QR ekranidan chiqarib yuboradi.
        raise ValidationFailed("auth.mfa_invalid")

    account.totp_enabled_at = datetime.now(UTC)
    if principal.session_id is not None:
        await session.execute(
            update(AuthSession)
            .where(
                AuthSession.id == principal.session_id,
                AuthSession.account_id == principal.account_id,
            )
            .values(mfa_passed=True)
        )
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="auth.mfa_enabled",
        object_type="account",
        object_id=account.id,
    )


async def change_password(
    session: AsyncSession, principal: Principal, *, current_password: str | None, new_password: str
) -> None:
    """Parolni o'rnatadi yoki almashtiradi; boshqa qurilmalardagi sessiyalar yopiladi."""
    account = await get_own_account(session, principal.account_id)
    if account.password_hash is not None and not verify_password(
        account.password_hash, current_password or ""
    ):
        raise AuthError("auth.invalid_credentials")
    account.password_hash = hash_password(new_password)
    await session.flush()
    await revoke_sessions(
        session,
        tenant_id=principal.tenant_id,
        membership_id=principal.membership_id,
        reason="password_changed",
        except_session_id=principal.session_id,
    )
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="auth.password_changed",
        object_type="account",
        object_id=account.id,
    )
