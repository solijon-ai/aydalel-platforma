"""FastAPI bog'liqliklari: token → tenant konteksti → foydalanuvchi → ruxsat.

Har bir `/api/v1` endpointi `require_permission(...)` ishlatishi yoki `PUBLIC` /
`AUTHENTICATED` deb belgilanishi shart — buni `tests/test_route_guard.py` tekshiradi.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Annotated, Any

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from redis.exceptions import RedisError
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.config import get_settings
from platform_core.context import get_request_context
from platform_core.db.session import db_context
from platform_core.errors import AuthError, PermissionDenied, RateLimited
from platform_core.modules import module_of
from platform_core.rbac import Principal, Scope, load_principal
from platform_core.security.ratelimit import RateLimiter
from platform_core.security.tokens import AccessClaims, decode_access_token
from platform_core.services import audit

logger = logging.getLogger(__name__)

# Endpoint kirish turi (`openapi_extra=`): ruxsat talab qilmaydigan endpointlar ochiq belgilanadi.
PUBLIC: dict[str, Any] = {"x-access": "public"}
AUTHENTICATED: dict[str, Any] = {"x-access": "authenticated"}

_bearer = HTTPBearer(auto_error=False)


async def get_claims(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> AccessClaims:
    if credentials is None:
        raise AuthError()
    return decode_access_token(credentials.credentials)


ClaimsDep = Annotated[AccessClaims, Depends(get_claims)]


async def get_session(claims: ClaimsDep) -> AsyncIterator[AsyncSession]:
    """So'rov uchun bitta tranzaksiya, RLS konteksti tokendan olinadi."""
    async with db_context(tenant_id=claims.tenant_id, account_id=claims.account_id) as session:
        yield session


# scope="function": tranzaksiya javob yuborilishidan OLDIN yopiladi, shuning uchun commit
# xatosi mijozga 200 bo'lib ketmaydi.
SessionDep = Annotated[AsyncSession, Depends(get_session, scope="function")]


async def get_any_principal(claims: ClaimsDep, session: SessionDep) -> Principal:
    """2FA sozlanmagan foydalanuvchini ham qaytaradi (faqat 2FA va /me endpointlari uchun)."""
    return await load_principal(
        session,
        tenant_id=claims.tenant_id,
        account_id=claims.account_id,
        membership_id=claims.membership_id,
        session_id=claims.session_id,
    )


AnyPrincipalDep = Annotated[Principal, Depends(get_any_principal)]


async def get_principal(principal: AnyPrincipalDep) -> Principal:
    if principal.mfa_pending:
        raise PermissionDenied("auth.mfa_setup_required")
    return principal


PrincipalDep = Annotated[Principal, Depends(get_principal)]


def require_permission(
    permission: str, at_least: Scope = Scope.OWN
) -> Callable[..., Awaitable[Principal]]:
    """Ruxsatni backendda tekshiradi; rad etilgan urinish auditga yoziladi."""
    module_of(permission)  # noto'g'ri yozilgan ruxsat ilova ishga tushishidayoq xato beradi

    async def dependency(request: Request, principal: PrincipalDep) -> Principal:
        if not principal.can(permission, at_least):
            await audit.record_denied(principal, permission, request.url.path)
            raise PermissionDenied()
        return principal

    dependency.__permission__ = permission  # type: ignore[attr-defined]
    return dependency


async def require_platform_admin(
    request: Request, session: SessionDep, principal: PrincipalDep
) -> Principal:
    """Platforma admini (super admin): serverda tayinlangan shaxs + yoqilgan 2FA.

    Tenant rollariga bog'liq emas — kompaniya egasi ham bu yerga kira olmaydi.
    """
    from platform_core.services import platform_settings

    try:
        await platform_settings.require_admin(session, principal)
    except PermissionDenied:
        await audit.record_denied(principal, "platform.admin", request.url.path)
        raise
    return principal


PlatformAdminDep = Annotated[Principal, Depends(require_platform_admin)]


async def auth_rate_limit(request: Request) -> None:
    """Kirish endpointlari uchun IP bo'yicha qattiq limit (CLAUDE.md 4.5)."""
    await _ip_rate_limit(request, "auth", get_settings().auth_rate_limit_per_minute)


async def refresh_rate_limit(request: Request) -> None:
    """Sessiyani yangilash: login limitidan alohida — ofisdagi xodimlar kirishdan chiqarilmasin."""
    await _ip_rate_limit(request, "refresh", get_settings().refresh_rate_limit_per_minute)


async def _ip_rate_limit(request: Request, bucket: str, limit: int) -> None:
    limiter: RateLimiter = request.app.state.rate_limiter
    ip = get_request_context().ip or "unknown"
    try:
        allowed = await limiter.allow(f"{bucket}:{ip}", limit=limit, window_seconds=60)
    except RedisError:
        # Redis ishlamasa kirish to'xtamaydi: parol terish bazadagi qulf bilan baribir cheklangan.
        logger.exception("rate limiter ishlamayapti")
        return
    if not allowed:
        raise RateLimited()


async def track_rows(request: Request, principal: Principal, rows: int) -> None:
    """Ro'yxat endpointi qaytargan qatorlar: ommaviy o'qishni aniqlash (CLAUDE.md 4.2, 4.4)."""
    from platform_core.services import read_guard

    await read_guard.track_rows_read(
        request.app.state.rate_limiter, principal, rows, path=request.url.path
    )


def page_limit(limit: int) -> int:
    """Sahifa hajmi `LIST_MAX_PAGE_SIZE` dan oshmaydi (Query `le=` ga qo'shimcha)."""
    return max(1, min(limit, get_settings().list_max_page_size))


async def enforce_ai_limits(request: Request, principal: Principal) -> None:
    """LLM chaqiradigan amal: xodim va kompaniya bo'yicha daqiqalik limit + kunlik byudjet.

    Limitdan oshsa 429 `ai.rate_limited` yoki `ai.budget_exceeded` (CLAUDE.md 4.5, 4.6).
    """
    from platform_core.services import ai_budget

    settings = get_settings()
    limiter: RateLimiter = request.app.state.rate_limiter
    checks = (
        (f"ai:m:{principal.membership_id}", settings.ai_rate_limit_per_user_per_minute),
        (f"ai:t:{principal.tenant_id}", settings.ai_rate_limit_per_tenant_per_minute),
    )
    for key, limit in checks:
        if limit <= 0:
            continue
        try:
            allowed = await limiter.allow(key, limit=limit, window_seconds=60)
        except RedisError:
            logger.exception("AI rate limiter ishlamayapti")
            break
        if not allowed:
            raise RateLimited("ai.rate_limited")
    async with db_context(tenant_id=principal.tenant_id, account_id=principal.account_id) as s:
        await ai_budget.require(s, principal.tenant_id)


async def ai_rate_limit(request: Request, principal: PrincipalDep) -> None:
    """Endpoint bog'liqligi sifatida: `dependencies=[Depends(ai_rate_limit)]`."""
    await enforce_ai_limits(request, principal)
