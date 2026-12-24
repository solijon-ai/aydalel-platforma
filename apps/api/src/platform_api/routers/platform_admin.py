"""Platforma sozlamalari (super admin): umumiy AI kaliti va xodimlar boti tokeni.

Faqat platforma admini (serverda tayinlanadi, 2FA majburiy). Sir qiymati hech qachon
qaytarilmaydi — faqat holati: panel orqali kiritilgan, `.env`dan olingan yoki yo'q.
"""

from __future__ import annotations

import logging
from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from platform_api.deps import PlatformAdminDep, SessionDep
from platform_connectors import telegram
from platform_connectors.http import ConnectorError
from platform_core.config import get_settings
from platform_core.errors import Conflict
from platform_core.schemas.ai import BillingOut
from platform_core.services import platform_admin, platform_settings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/platform", tags=["platform-admin"])

SecretKey = Literal["llm_api_key", "staff_bot_token"]
# set — webhook o'rnatildi; skipped — PUBLIC_API_URL yo'q; failed — Telegram rad etdi.
WebhookState = Literal["set", "skipped", "failed"]


class SettingOut(BaseModel):
    key: str
    source: Literal["panel", "env", "none"]
    is_set: bool
    updated_at: datetime | None = None
    value: str | None = None


class SettingsOut(BaseModel):
    items: list[SettingOut]
    # Xodimlar boti webhooki shu manzilga o'rnatiladi (PUBLIC_API_URL sozlanmagan bo'lsa — None).
    staff_webhook_url: str | None = None
    webhook: WebhookState | None = None


class SecretIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    value: str = Field(min_length=1, max_length=400)


def _staff_webhook_url() -> str | None:
    return platform_settings.staff_webhook_url()


async def _out(session: SessionDep, webhook: WebhookState | None = None) -> SettingsOut:
    return SettingsOut(
        items=[
            SettingOut(
                key=s.key,
                source=s.source,
                is_set=s.is_set,
                updated_at=s.updated_at,
                value=s.value,
            )
            for s in await platform_settings.statuses(session)
        ],
        staff_webhook_url=_staff_webhook_url(),
        webhook=webhook,
    )


@router.get("/settings", response_model=SettingsOut)
async def list_settings(session: SessionDep, _: PlatformAdminDep) -> SettingsOut:
    return await _out(session)


@router.put("/settings/{key}", response_model=SettingsOut)
async def put_setting(
    key: SecretKey, body: SecretIn, session: SessionDep, principal: PlatformAdminDep
) -> SettingsOut:
    """Sirni saqlaydi. Bot tokeni avval Telegram'da tekshiriladi, keyin webhook o'rnatiladi."""
    value = platform_settings.check_secret(key, body.value)
    if key != "staff_bot_token":
        await platform_settings.put_secret(session, principal, key, value)
        return await _out(session)

    bot = telegram.TelegramBot(value)
    try:
        me = await bot.get_me()
    except ConnectorError as exc:
        # Noto'g'ri token saqlanmaydi: aks holda Mini App'ga kirish hamma uchun to'xtab qolardi.
        raise Conflict("platform.bot_token_rejected") from exc
    await platform_settings.put_secret(session, principal, key, value)
    username = str(me.get("username") or "")
    if username:
        await platform_settings.put_plain(session, principal, "staff_bot_username", username)

    # Webhook + Mini App menyu tugmasi + buyruqlar; menyu/buyruqlar xatosi webhookni buzmaydi
    setup = await telegram.configure_staff_bot(
        bot,
        webhook_url=_staff_webhook_url(),
        secret_token=telegram.webhook_secret(value, "staff"),
        tma_url=get_settings().tma_url or None,
    )
    logger.info(
        "xodimlar boti sozlandi",
        extra={
            "menu_button": setup.menu_button,
            "commands": setup.commands,
            "profile": setup.profile,
        },
    )
    return await _out(session, setup.webhook)


@router.delete("/settings/{key}", response_model=SettingsOut)
async def clear_setting(
    key: SecretKey, session: SessionDep, principal: PlatformAdminDep
) -> SettingsOut:
    """Paneldagi qiymatni olib tashlaydi (`.env`dagisi bo'lsa — o'sha ishlaydi)."""
    await platform_settings.clear(session, principal, key)
    return await _out(session)


# --- Kompaniyalar va obuna ---


class TenantAdminOut(BaseModel):
    """Kompaniya haqida faqat boshqaruv ma'lumoti — biznes ma'lumoti (mijoz, bitim, pul) yo'q."""

    id: UUID
    slug: str
    name: str
    template_key: str
    status: str
    created_at: datetime
    billing: BillingOut


class SubscriptionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # None — obunani olib tashlash (cheklovsiz rejim)
    plan_code: str | None = Field(default=None, pattern=r"^[a-z0-9][a-z0-9_-]{1,40}$")
    status: Literal["trial", "active"] = "active"


def _tenant_out(row: platform_admin.TenantRow) -> TenantAdminOut:
    return TenantAdminOut(
        id=row.id,
        slug=row.slug,
        name=row.name,
        template_key=row.template_key,
        status=row.status,
        created_at=row.created_at,
        billing=BillingOut.model_validate(row.billing),
    )


@router.get("/tenants", response_model=list[TenantAdminOut], response_model_exclude_unset=True)
async def list_tenants(session: SessionDep, principal: PlatformAdminDep) -> list[TenantAdminOut]:
    """Barcha kompaniyalar: shablon, xodimlar soni, tarif va tarif so'rovi."""
    return [_tenant_out(row) for row in await platform_admin.list_tenants(session, principal)]


@router.put(
    "/tenants/{tenant_id}/subscription",
    response_model=TenantAdminOut,
    response_model_exclude_unset=True,
)
async def set_subscription(
    tenant_id: UUID, body: SubscriptionIn, session: SessionDep, principal: PlatformAdminDep
) -> TenantAdminOut:
    """Tarif biriktirish yoki olib tashlash; kompaniyaning audit jurnaliga yoziladi."""
    row = await platform_admin.set_subscription(
        session, principal, tenant_id, plan_code=body.plan_code, status=body.status
    )
    return _tenant_out(row)
