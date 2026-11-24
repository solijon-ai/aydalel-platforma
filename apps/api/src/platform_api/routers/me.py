from __future__ import annotations

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from platform_api.deps import AUTHENTICATED, AnyPrincipalDep, PrincipalDep, SessionDep
from platform_api.routers.tenant import tenant_out
from platform_api.schemas import MeOut, PasswordChangeIn
from platform_core.services import auth as auth_service
from platform_core.services import tenants

router = APIRouter(prefix="/me", tags=["me"])


@router.get("", response_model=MeOut, openapi_extra=AUTHENTICATED)
async def me(session: SessionDep, principal: AnyPrincipalDep) -> MeOut:
    """Joriy foydalanuvchi, uning rollari, ruxsatlari va kompaniyasi (interfeys shunga tayanadi)."""
    tenant = await tenants.get_tenant(session, principal.tenant_id)
    return MeOut(
        account_id=principal.account_id,
        membership_id=principal.membership_id,
        display_name=principal.display_name,
        locale=principal.locale,
        roles=sorted(principal.roles),
        # 2FA sozlanmaguncha hech qaysi ruxsat ishlamaydi.
        permissions={} if principal.mfa_pending else principal.effective_permissions(),
        mfa_setup_required=principal.mfa_pending,
        tenant=tenant_out(tenant),
    )


class MePatchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    locale: Literal["uz", "ru", "en"] | None = None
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
    return MeOut(
        account_id=principal.account_id,
        membership_id=principal.membership_id,
        display_name=body.display_name or principal.display_name,
        locale=body.locale or principal.locale,
        roles=sorted(principal.roles),
        permissions=principal.effective_permissions(),
        mfa_setup_required=False,
        tenant=tenant_out(tenant),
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
