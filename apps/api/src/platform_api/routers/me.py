from __future__ import annotations

from fastapi import APIRouter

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
