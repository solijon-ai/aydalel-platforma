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
from platform_core.services.accounts import (
    PASSWORD_PROVEN,
    AccountLookup,
    find_account,
    get_own_account,
    mark_telegram_verified,
    password_allows_tenant,
    tenant_password_origin,
)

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


@dataclass(frozen=True, slots=True)
class _FailureStats:
    ip_failures: int
    account_failures: int
    last_failure_at: datetime | None
    trusted_ip: bool


async def _failures_since_success(
    session: AsyncSession, key: str, since: datetime, ip: str | None, *, by_ip: bool
) -> tuple[int, datetime | None]:
    """Oyna ichidagi, oxirgi muvaffaqiyatli kirishdan keyingi muvaffaqiyatsiz urinishlar.

    `by_ip` — faqat shu IP'dan (va shu IP'dagi muvaffaqiyat hisoblagichni nolga qaytaradi).
    """
    lookup = _lookup_hash(key)
    conditions = [AuthEvent.lookup_hash == lookup, AuthEvent.created_at >= since]
    if by_ip:
        conditions.append(AuthEvent.ip.is_(None) if ip is None else AuthEvent.ip == ip)
    last_ok = await session.scalar(
        select(AuthEvent.id)
        .where(*conditions, AuthEvent.kind == "login_ok")
        .order_by(AuthEvent.id.desc())
        .limit(1)
    )
    failure_conditions = [*conditions, AuthEvent.kind.in_(_FAILURE_KINDS)]
    if last_ok is not None:
        failure_conditions.append(AuthEvent.id > last_ok)
    count, last_at = (
        await session.execute(
            select(func.count(), func.max(AuthEvent.created_at)).where(*failure_conditions)
        )
    ).one()
    return int(count), last_at


async def _totp_ok(session: AsyncSession, account_id: UUID, secret: str, code: str) -> bool:
    """2FA kodi to'g'ri va hali ishlatilmagan. Bir kod (~90 s amal qiladi) ikkinchi marta qabul
    qilinmaydi: yelkadan ko'rilgan yoki ushlab qolingan kod bilan qayta kirib bo'lmaydi."""
    if not totp.verify(secret, code):
        return False
    key = f"totp:{account_id}:{code.strip()}"
    used = await session.scalar(
        select(AuthEvent.id)
        .where(
            AuthEvent.lookup_hash == _lookup_hash(key),
            AuthEvent.account_id == account_id,
            AuthEvent.created_at >= datetime.now(UTC) - timedelta(seconds=120),
        )
        .limit(1)
    )
    if used is not None:
        return False
    await _record_event(session, key, "totp_used", account_id)
    return True


async def _failure_stats(session: AsyncSession, key: str) -> _FailureStats:
    settings = get_settings()
    ip = get_request_context().ip
    now = datetime.now(UTC)
    since = now - timedelta(minutes=settings.login_failure_window_minutes)
    ip_failures, _ = await _failures_since_success(session, key, since, ip, by_ip=True)
    account_failures, last_at = await _failures_since_success(session, key, since, ip, by_ip=False)
    trusted = False
    if ip is not None:
        trusted = (
            await session.scalar(
                select(AuthEvent.id)
                .where(
                    AuthEvent.lookup_hash == _lookup_hash(key),
                    AuthEvent.kind == "login_ok",
                    AuthEvent.ip == ip,
                    AuthEvent.created_at >= now - timedelta(days=settings.login_trusted_ip_days),
                )
                .limit(1)
            )
        ) is not None
    return _FailureStats(ip_failures, account_failures, last_at, trusted)


def _is_locked(stats: _FailureStats) -> bool:
    """Qulf: (hisob + IP) bo'yicha `login_max_failures`; hisob bo'yicha umumiy chegaradan
    oshsa — ishonchsiz IP'lar uchun oxirgi urinishdan keyin qisqa kutish."""
    settings = get_settings()
    if stats.ip_failures >= settings.login_max_failures:
        return True
    if stats.trusted_ip or stats.account_failures < settings.login_account_max_failures:
        return False
    if stats.last_failure_at is None:
        return False
    backoff = timedelta(seconds=settings.login_account_backoff_seconds)
    return datetime.now(UTC) - stats.last_failure_at < backoff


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
    if account is None:
        return
    # Chegaraga aynan yetgan paytda bir marta ogohlantiramiz (CLAUDE.md 4.4: 5+ noto'g'ri parol).
    settings = get_settings()
    stats = await _failure_stats(session, key)
    ip = get_request_context().ip
    if stats.ip_failures == settings.login_max_failures:
        await _alert_account_tenants(session, account, "security.bruteforce_suspected", {"ip": ip})
    if stats.account_failures == settings.login_account_max_failures:
        await _alert_account_tenants(
            session, account, "security.bruteforce_suspected", {"ip": ip, "scope": "account"}
        )


async def _open_session(
    session: AsyncSession,
    account: Account,
    lookup: AccountLookup,
    *,
    tenant_id: UUID | None,
    totp_code: str | None,
    method: str = "password",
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
    if method == "password":
        # Admin bergan parol faqat o'sha kompaniyaga kiritadi (boshqa kompaniya admini shaxsning
        # parolini bilsa ham, uning boshqa kompaniyalariga kira olmaydi). Qolganlariga — Telegram
        # orqali, yoki parolni Telegram'dan kirib o'zi yangilaganda.
        allowed = [(m, t) for m, t in choices if password_allows_tenant(account, t.id)]
        if not allowed:
            raise PermissionDenied("auth.password_not_for_tenant")
        requested = {t.id for _, t in choices} & ({tenant_id} if tenant_id else set())
        if requested and not any(t.id == tenant_id for _, t in allowed):
            raise PermissionDenied("auth.password_not_for_tenant")
        choices = allowed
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
    if method == "telegram":
        # initData imzosi Telegram'niki: shu Telegram ID shaxsning o'ziniki
        mark_telegram_verified(account)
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
        if not await _totp_ok(session, account.id, secret, totp_code):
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
        method=method,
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
    method: str = "password",
) -> LoginResult:
    failure: AppError | None = None
    result: LoginResult | None = None
    async with db_context(login_lookup=lookup.key) as session:
        if _is_locked(await _failure_stats(session, lookup.key)):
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
                        session,
                        account,
                        lookup,
                        tenant_id=tenant_id,
                        totp_code=totp_code,
                        method=method,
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
        method="telegram",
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


async def _reauthenticate(
    session: AsyncSession, principal: Principal, account: Account, current_password: str | None
) -> None:
    """Muhim amaldan oldin shaxsni qayta tasdiqlash: joriy parol yoki yangi ochilgan sessiya.

    Noto'g'ri parol alohida tranzaksiyada jurnalga yoziladi (so'rov tranzaksiyasi xato bilan
    bekor bo'ladi) va `login_max_failures` dan keyin 429 — sessiya orqali parol terib bo'lmaydi.
    """
    settings = get_settings()
    key = f"reauth:{account.id}"
    since = datetime.now(UTC) - timedelta(minutes=settings.login_failure_window_minutes)
    failures = await session.scalar(
        select(func.count()).where(
            AuthEvent.lookup_hash == _lookup_hash(key),
            AuthEvent.account_id == account.id,
            AuthEvent.kind == "reauth_failed",
            AuthEvent.created_at >= since,
        )
    )
    if (failures or 0) >= settings.login_max_failures:
        raise RateLimited("auth.locked")
    if current_password:
        if account.password_hash is not None and verify_password(
            account.password_hash, current_password
        ):
            return
        async with db_context(account_id=account.id) as own:
            await _record_event(own, key, "reauth_failed", account.id)
        # 422: sessiya haqiqiy, faqat parol noto'g'ri (401 mijozni tizimdan chiqarib yuboradi).
        raise ValidationFailed("auth.invalid_credentials")
    if principal.session_id is not None:
        created_at = await session.scalar(
            select(AuthSession.created_at).where(
                AuthSession.id == principal.session_id,
                AuthSession.account_id == account.id,
            )
        )
        fresh = timedelta(minutes=settings.mfa_fresh_login_minutes)
        if created_at is not None and datetime.now(UTC) - created_at <= fresh:
            return
    raise PermissionDenied("auth.reauth_required")


async def require_fresh_for_telegram_relink(principal: Principal) -> None:
    """Telegram ulangan hisobda boshqa Telegram ulash havolasi faqat yangi sessiyada beriladi."""
    async with db_context(account_id=principal.account_id) as session:
        account = await get_own_account(session, principal.account_id)
        if account.telegram_id is not None:
            await _reauthenticate(session, principal, account, None)


async def _account_memberships(session: AsyncSession, account_id: UUID) -> list[tuple[UUID, UUID]]:
    """Shaxsning faol a'zoliklari: (tenant_id, membership_id)."""
    await set_scope(session, account_id=account_id)
    rows = await session.execute(
        select(Membership.tenant_id, Membership.id).where(
            Membership.account_id == account_id,
            Membership.status == "active",
            Membership.deleted_at.is_(None),
        )
    )
    return [(t, m) for t, m in rows.all()]


async def _emit_to_account_tenants(
    session: AsyncSession, principal: Principal, event_type: str, payload: dict[str, str | None]
) -> None:
    """Xavfsizlik hodisasini shaxs a'zo bo'lgan har bir kompaniyaga yuboradi (egasiga va
    shaxsning o'ziga xabar). So'rov tenant konteksti oxirida tiklanadi."""
    try:
        for tenant_id, membership_id in await _account_memberships(session, principal.account_id):
            await set_scope(session, tenant_id=tenant_id)
            await outbox.emit(
                session,
                tenant_id=tenant_id,
                event_type=event_type,
                payload={
                    "account_id": str(principal.account_id),
                    "membership_id": str(membership_id),
                    **payload,
                },
            )
    finally:
        await set_scope(session, tenant_id=principal.tenant_id, account_id=principal.account_id)


async def _mfa_required_anywhere(session: AsyncSession, principal: Principal) -> bool:
    """Shaxs biror kompaniyada 2FA majburiy rolga ega yoki platforma admini."""
    from platform_core.services import platform_settings

    if await platform_settings.is_admin(session, principal.account_id):
        return True
    try:
        for tenant_id, membership_id in await _account_memberships(session, principal.account_id):
            await set_scope(session, tenant_id=tenant_id)
            count = await session.scalar(
                select(func.count())
                .select_from(MembershipRole)
                .join(Role, Role.id == MembershipRole.role_id)
                .where(
                    MembershipRole.membership_id == membership_id,
                    MembershipRole.tenant_id == tenant_id,
                    Role.requires_2fa.is_(True),
                    Role.deleted_at.is_(None),
                )
            )
            if count:
                return True
        return False
    finally:
        await set_scope(session, tenant_id=principal.tenant_id, account_id=principal.account_id)


async def totp_setup(
    session: AsyncSession, principal: Principal, *, current_password: str | None = None
) -> str:
    """Yangi TOTP sirini yaratadi va autentifikator ilovasi uchun `otpauth://` havola qaytaradi.

    Faqat qayta tasdiqlangan shaxs (joriy parol yoki yangi kirish) boshlay oladi; sir
    `mfa_pending_ttl_minutes` ichida kod bilan tasdiqlanmasa yaroqsiz bo'ladi.
    """
    account = await get_own_account(session, principal.account_id)
    if account.totp_enabled_at is not None:
        raise Conflict("auth.mfa_already_enabled")
    await _reauthenticate(session, principal, account, current_password)
    secret = totp.new_secret()
    account.totp_secret_enc = encrypt(secret, context=_totp_context(account.id))
    account.totp_pending_at = datetime.now(UTC)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="auth.mfa_setup_started",
        object_type="account",
        object_id=account.id,
    )
    tenant = await session.get_one(Tenant, principal.tenant_id)
    label = account.email or account.phone or principal.display_name
    return totp.provisioning_uri(secret, account_label=label, issuer=tenant.name)


async def totp_enable(session: AsyncSession, principal: Principal, code: str) -> None:
    account = await get_own_account(session, principal.account_id)
    if account.totp_enabled_at is not None:
        raise Conflict("auth.mfa_already_enabled")
    if not account.totp_secret_enc:
        raise Conflict("auth.mfa_not_started")
    ttl = timedelta(minutes=get_settings().mfa_pending_ttl_minutes)
    if account.totp_pending_at is None or datetime.now(UTC) - account.totp_pending_at > ttl:
        # Eskirgan (yoki boshqa joyda boshlangan) sir: sozlashni qaytadan boshlash kerak.
        raise Conflict("auth.mfa_setup_expired")
    secret = decrypt(account.totp_secret_enc, context=_totp_context(account.id))
    if not totp.verify(secret, code):
        # 422, 401 emas: sessiya haqiqiy, faqat kod noto'g'ri. 401 bo'lsa mijoz uni "sessiya
        # tugadi" deb tushunib, foydalanuvchini QR ekranidan chiqarib yuboradi.
        raise ValidationFailed("auth.mfa_invalid")

    account.totp_enabled_at = datetime.now(UTC)
    account.totp_pending_at = None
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
    await _emit_to_account_tenants(
        session, principal, "security.mfa_enabled", {"ip": get_request_context().ip}
    )


async def totp_disable(
    session: AsyncSession, principal: Principal, *, current_password: str | None, code: str
) -> None:
    """2FA'ni o'chirish: qayta tasdiqlash + amaldagi kod. 2FA majburiy rol (yoki platforma
    admini) bo'lsa — hech qachon o'chirilmaydi."""
    account = await get_own_account(session, principal.account_id)
    if account.totp_enabled_at is None or not account.totp_secret_enc:
        raise Conflict("auth.mfa_not_enabled")
    if await _mfa_required_anywhere(session, principal):
        raise Conflict("auth.mfa_required_by_role")
    await _reauthenticate(session, principal, account, current_password)
    secret = decrypt(account.totp_secret_enc, context=_totp_context(account.id))
    if not totp.verify(secret, code):
        raise ValidationFailed("auth.mfa_invalid")
    account.totp_enabled_at = None
    account.totp_secret_enc = None
    account.totp_pending_at = None
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="auth.mfa_disabled",
        object_type="account",
        object_id=account.id,
    )
    await _emit_to_account_tenants(
        session, principal, "security.mfa_disabled", {"ip": get_request_context().ip}
    )


async def change_password(
    session: AsyncSession, principal: Principal, *, current_password: str | None, new_password: str
) -> None:
    """Parolni o'rnatadi yoki almashtiradi; boshqa qurilmalardagi sessiyalar yopiladi.

    Parol bor bo'lsa — joriy parol (noto'g'ri urinishlar sanaladi, chegaradan keyin 429).
    Parol yo'q bo'lsa — faqat yangi ochilgan sessiyada: o'g'irlangan 15 daqiqalik token bilan
    Telegram'li hisobga doimiy parol qo'yib bo'lmaydi.
    """
    account = await get_own_account(session, principal.account_id)
    if account.password_hash is not None:
        if not current_password:
            raise ValidationFailed("auth.invalid_credentials")
        await _reauthenticate(session, principal, account, current_password)
    else:
        await _reauthenticate(session, principal, account, None)
    method = (
        await session.scalar(
            select(AuthSession.method).where(AuthSession.id == principal.session_id)
        )
        if principal.session_id is not None
        else None
    )
    if method == "telegram" or (
        account.password_hash is not None and account.password_origin in (None, PASSWORD_PROVEN)
    ):
        # Telegram orqali kirgan shaxsning o'zi yoki o'zi bilgan (umumiy) parolni almashtirdi
        account.password_origin = PASSWORD_PROVEN
    else:
        # Admin bergan parol bilan kirib almashtirgan: hali ham faqat shu kompaniya uchun
        account.password_origin = tenant_password_origin(principal.tenant_id)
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
