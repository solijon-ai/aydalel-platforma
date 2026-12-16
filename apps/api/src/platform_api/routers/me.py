from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, File, UploadFile
from pydantic import BaseModel, ConfigDict, Field

from platform_api.deps import AUTHENTICATED, AnyPrincipalDep, PrincipalDep, SessionDep
from platform_api.routers.tenant import tenant_out
from platform_api.schemas import MeOut, PasswordChangeIn, TelegramLinkOut
from platform_core.services import accounts, billing, platform_settings, profile, tenants
from platform_core.services import auth as auth_service
from platform_core.services import settings as settings_service

router = APIRouter(prefix="/me", tags=["me"])


@router.get("", response_model=MeOut, openapi_extra=AUTHENTICATED)
async def me(session: SessionDep, principal: AnyPrincipalDep) -> MeOut:
    """Joriy foydalanuvchi, uning rollari, ruxsatlari va kompaniyasi (interfeys shunga tayanadi)."""
    tenant = await tenants.get_tenant(session, principal.tenant_id)
    account = await accounts.get_own_account(session, principal.account_id)
    return MeOut(
        account_id=principal.account_id,
        membership_id=principal.membership_id,
        display_name=principal.display_name,
        locale=principal.locale,
        roles=sorted(principal.roles),
        telegram_linked=account.telegram_id is not None,
        mfa_enabled=account.totp_enabled_at is not None,
        has_password=account.password_hash is not None,
        avatar_url=await profile.avatar_url(session, principal),
        platform_admin=await platform_settings.is_admin(session, principal.account_id),
        # 2FA sozlanmaguncha hech qaysi ruxsat ishlamaydi.
        permissions={} if principal.mfa_pending else principal.effective_permissions(),
        mfa_setup_required=principal.mfa_pending,
        tenant=tenant_out(tenant),
        has_subscription=await billing.current(session, principal.tenant_id) is not None,
        hidden_sections=settings_service.hidden_sections(tenant.settings, principal.roles),
    )


class MePatchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    locale: Literal["uz", "ru", "en", "zh"] | None = None
    display_name: str | None = Field(default=None, min_length=1, max_length=200)


@router.patch("", response_model=MeOut, openapi_extra=AUTHENTICATED)
async def update_me(body: MePatchIn, session: SessionDep, principal: PrincipalDep) -> MeOut:
    """O'z tili va ismi (interfeys tili barcha qurilmalarda saqlanadi)."""
    from platform_core.models import Account, Membership
    from platform_core.services import audit

    if body.locale is not None:
        account = await session.get(Account, principal.account_id)
        if account is not None:
            account.locale = body.locale
    if body.display_name is not None:
        membership = await session.get(Membership, principal.membership_id)
        if membership is not None:
            membership.display_name = body.display_name
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="me.updated",
        object_type="account",
        object_id=principal.account_id,
        new=body.model_dump(exclude_none=True),
    )
    tenant = await tenants.get_tenant(session, principal.tenant_id)
    account = await accounts.get_own_account(session, principal.account_id)
    return MeOut(
        account_id=principal.account_id,
        membership_id=principal.membership_id,
        telegram_linked=account.telegram_id is not None,
        mfa_enabled=account.totp_enabled_at is not None,
        has_password=account.password_hash is not None,
        avatar_url=await profile.avatar_url(session, principal),
        platform_admin=await platform_settings.is_admin(session, principal.account_id),
        display_name=body.display_name or principal.display_name,
        locale=body.locale or principal.locale,
        roles=sorted(principal.roles),
        permissions=principal.effective_permissions(),
        mfa_setup_required=False,
        tenant=tenant_out(tenant),
        has_subscription=await billing.current(session, principal.tenant_id) is not None,
        hidden_sections=settings_service.hidden_sections(tenant.settings, principal.roles),
    )


@router.put("/password", status_code=204, openapi_extra=AUTHENTICATED)
async def change_password(
    body: PasswordChangeIn, session: SessionDep, principal: PrincipalDep
) -> None:
    await auth_service.change_password(
        session,
        principal,
        current_password=body.current_password,
        new_password=body.new_password,
    )


class AvatarOut(BaseModel):
    avatar_url: str


@router.post("/avatar", response_model=AvatarOut, openapi_extra=AUTHENTICATED)
async def set_avatar(
    session: SessionDep, principal: PrincipalDep, file: Annotated[UploadFile, File()]
) -> AvatarOut:
    """Profil rasmini qo'yish yoki almashtirish (JPEG/PNG/WebP, ≤5 MB, faqat o'ziniki)."""
    content = await file.read(profile.AVATAR_MAX_BYTES + 1)
    url = await profile.set_avatar(
        session, principal, filename=file.filename or "avatar", content=content
    )
    return AvatarOut(avatar_url=url)


@router.delete("/avatar", status_code=204, openapi_extra=AUTHENTICATED)
async def remove_avatar(session: SessionDep, principal: PrincipalDep) -> None:
    await profile.remove_avatar(session, principal)


@router.post("/telegram-link", response_model=TelegramLinkOut, openapi_extra=AUTHENTICATED)
async def telegram_link(principal: PrincipalDep) -> TelegramLinkOut:
    """Telegram'ni shu shaxsga ulash: havola xodimlar botida ochiladi, 15 daqiqa amal qiladi.

    Bot yuboruvchining Telegram ID sini bog'laydi — shundan keyin Mini App'ga kirish mumkin.
    """
    from datetime import UTC, datetime

    # Telegram allaqachon ulangan bo'lsa, almashtirish — muhim amal: faqat yangi kirishdan keyin
    # (o'g'irlangan qisqa token bilan hujumchi o'z Telegram'ini ulab, doimiy kirish ololmasin).
    await auth_service.require_fresh_for_telegram_relink(principal)
    token, expires = accounts.telegram_link_token(principal.account_id)
    username = (await platform_settings.get("staff_bot_username")).lstrip("@")
    return TelegramLinkOut(
        url=f"https://t.me/{username}?start={token}" if username else None,
        start_parameter=token,
        expires_at=datetime.fromtimestamp(expires, UTC),
    )
