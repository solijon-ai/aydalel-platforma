from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response

from platform_api.deps import (
    AUTHENTICATED,
    PUBLIC,
    AnyPrincipalDep,
    PrincipalDep,
    SessionDep,
    auth_rate_limit,
    refresh_rate_limit,
)
from platform_api.schemas import (
    PasswordLoginIn,
    TelegramLoginIn,
    TokenOut,
    TotpDisableIn,
    TotpEnableIn,
    TotpSetupIn,
    TotpSetupOut,
)
from platform_core.config import get_settings
from platform_core.errors import AuthError, PermissionDenied
from platform_core.services import auth as auth_service
from platform_core.services.auth import LoginResult

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE = "refresh_token"
_COOKIE_PATH = "/api/v1/auth"

RefreshCookie = Annotated[str | None, Cookie(alias=REFRESH_COOKIE)]


def _issue(response: Response, result: LoginResult) -> TokenOut:
    # Refresh token JavaScript'ga ko'rinmaydi (httpOnly) va faqat /auth yo'liga yuboriladi.
    response.set_cookie(
        REFRESH_COOKIE,
        result.refresh_token,
        httponly=True,
        secure=get_settings().cookie_secure,
        samesite="strict",
        path=_COOKIE_PATH,
        expires=result.refresh_expires_at,
    )
    return TokenOut(
        access_token=result.access_token,
        expires_in=result.expires_in,
        tenant_id=result.tenant_id,
        mfa_setup_required=result.mfa_setup_required,
    )


def _check_origin(request: Request) -> None:
    """Cookie bilan ishlaydigan endpointlar uchun CSRF himoyasi (SameSite=Strict ga qo'shimcha)."""
    origin = request.headers.get("origin")
    if origin is not None and origin not in get_settings().cors_origins:
        raise PermissionDenied("auth.bad_origin")


@router.post(
    "/telegram",
    response_model=TokenOut,
    openapi_extra=PUBLIC,
    dependencies=[Depends(auth_rate_limit)],
)
async def login_telegram(body: TelegramLoginIn, response: Response) -> TokenOut:
    """Telegram Mini App orqali kirish (`initData` imzosi serverda tekshiriladi)."""
    result = await auth_service.login_with_telegram(
        body.init_data, tenant_id=body.tenant_id, totp_code=body.totp_code
    )
    return _issue(response, result)


@router.post(
    "/login",
    response_model=TokenOut,
    openapi_extra=PUBLIC,
    dependencies=[Depends(auth_rate_limit)],
)
async def login_password(body: PasswordLoginIn, response: Response) -> TokenOut:
    """Email yoki telefon + parol bilan kirish."""
    result = await auth_service.login_with_password(
        body.login, body.password, tenant_id=body.tenant_id, totp_code=body.totp_code
    )
    return _issue(response, result)


@router.post(
    "/refresh",
    response_model=TokenOut,
    openapi_extra=PUBLIC,
    dependencies=[Depends(refresh_rate_limit)],
)
async def refresh(
    request: Request, response: Response, refresh_token: RefreshCookie = None
) -> TokenOut:
    """Access tokenni yangilaydi; refresh token har safar almashtiriladi."""
    _check_origin(request)
    if not refresh_token:
        raise AuthError("auth.session_invalid")
    return _issue(response, await auth_service.refresh_session(refresh_token))


@router.post("/logout", status_code=204, openapi_extra=PUBLIC)
async def logout(request: Request, response: Response, refresh_token: RefreshCookie = None) -> None:
    _check_origin(request)
    if refresh_token:
        await auth_service.logout(refresh_token)
    response.delete_cookie(REFRESH_COOKIE, path=_COOKIE_PATH)


@router.post("/2fa/setup", response_model=TotpSetupOut, openapi_extra=AUTHENTICATED)
async def totp_setup(
    session: SessionDep, principal: AnyPrincipalDep, body: TotpSetupIn | None = None
) -> TotpSetupOut:
    """2FA sozlashni boshlaydi: autentifikator ilovasiga qo'shiladigan havolani qaytaradi.

    Joriy parol yoki yaqinda (`MFA_FRESH_LOGIN_MINUTES`) ochilgan sessiya talab qilinadi.
    """
    uri = await auth_service.totp_setup(
        session, principal, current_password=body.current_password if body else None
    )
    return TotpSetupOut(otpauth_uri=uri)


@router.post("/2fa/enable", status_code=204, openapi_extra=AUTHENTICATED)
async def totp_enable(body: TotpEnableIn, session: SessionDep, principal: AnyPrincipalDep) -> None:
    """Ilovadagi kod bilan 2FA'ni yoqadi; joriy sessiya to'liq huquqli bo'ladi."""
    await auth_service.totp_enable(session, principal, body.code)


@router.post("/2fa/disable", status_code=204, openapi_extra=AUTHENTICATED)
async def totp_disable(body: TotpDisableIn, session: SessionDep, principal: PrincipalDep) -> None:
    """2FA'ni o'chiradi (parol/yangi kirish + amaldagi kod). 2FA majburiy rolda — mumkin emas."""
    await auth_service.totp_disable(
        session, principal, current_password=body.current_password, code=body.code
    )
