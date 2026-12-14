"""Yadro modellari. DDL (RLS, policy, trigger) — migrations/versions ichida."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import BigInteger, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, CreatedAtMixin, IdMixin, TenantMixin, TimestampMixin

__all__ = [
    "Account",
    "AuditLog",
    "AuthEvent",
    "AuthSession",
    "Base",
    "Membership",
    "MembershipRole",
    "OutboxEvent",
    "Role",
    "RolePermission",
    "Tenant",
]


class Tenant(IdMixin, TimestampMixin, Base):
    """Kompaniya. Sozlamalari soha shablonidan olinadi."""

    __tablename__ = "tenants"

    slug: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]
    template_key: Mapped[str]
    enabled_modules: Mapped[list[str]]
    languages: Mapped[list[str]]
    default_language: Mapped[str]
    base_currency: Mapped[str]
    timezone: Mapped[str] = mapped_column(default="Asia/Tashkent")
    settings: Mapped[dict[str, Any]] = mapped_column(default=dict)
    status: Mapped[str] = mapped_column(default="active")
    deleted_at: Mapped[datetime | None]


class Account(IdMixin, TimestampMixin, Base):
    """Umumiy shaxs (tenantdan tashqari). Kompaniyaga `Membership` orqali bog'lanadi."""

    __tablename__ = "accounts"

    telegram_id: Mapped[int | None] = mapped_column(BigInteger, unique=True)
    email: Mapped[str | None] = mapped_column(unique=True)
    phone: Mapped[str | None] = mapped_column(unique=True)
    full_name: Mapped[str]
    password_hash: Mapped[str | None]
    # Parolni kim o'rnatgan: `proven` — shaxsning o'zi, Telegram orqali ochilgan sessiyada (yoki
    # eski yozuv); `tenant:<id>` — shu kompaniya admini (vaqtinchalik parol) yoki shu kompaniya
    # sessiyasida parol bilan almashtirilgan. Bunday parol faqat o'sha kompaniyaga kiritadi:
    # bir kompaniya admini boshqa kompaniyadagi shaxs hisobiga parol bilan kira olmaydi.
    password_origin: Mapped[str | None]
    # Kalit shaxsning o'ziniki ekani tasdiqlangan vaqt: Telegram — Mini App'ga kirganda yoki botda
    # ulaganda; telefon — botga "Raqamni yuborish" bilan (Telegram raqam egasini kafolatlaydi).
    # Boshqa kompaniya mavjud shaxsni faqat tasdiqlangan kalit bo'yicha qo'sha oladi.
    telegram_verified_at: Mapped[datetime | None]
    phone_verified_at: Mapped[datetime | None]
    totp_secret_enc: Mapped[str | None]
    # 2FA sozlash boshlangan vaqt: tasdiqlanmagan sir `mfa_pending_ttl_minutes` dan keyin eskiradi.
    totp_pending_at: Mapped[datetime | None]
    totp_enabled_at: Mapped[datetime | None]
    locale: Mapped[str] = mapped_column(default="uz")
    status: Mapped[str] = mapped_column(default="active")


class Membership(IdMixin, TenantMixin, TimestampMixin, Base):
    """Shaxsning bitta kompaniyadagi a'zoligi (xodim)."""

    __tablename__ = "memberships"

    account_id: Mapped[UUID] = mapped_column(ForeignKey("accounts.id"), index=True)
    display_name: Mapped[str]
    # Xodim kartasi (ishga qabul buyrug'idagi ma'lumot) — faqat shu kompaniyada, ixtiyoriy
    last_name: Mapped[str | None]
    middle_name: Mapped[str | None]
    birth_date: Mapped[date | None]
    position: Mapped[str | None]
    hired_on: Mapped[date | None]
    # Profil rasmi (`stored_files`, maqsad `avatar`)
    avatar_file_id: Mapped[UUID | None]
    reports_to_id: Mapped[UUID | None]
    status: Mapped[str] = mapped_column(default="active")
    deactivated_at: Mapped[datetime | None]
    created_by: Mapped[UUID | None]
    deleted_at: Mapped[datetime | None]


class Role(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "roles"

    code: Mapped[str]
    name: Mapped[dict[str, Any]]
    requires_2fa: Mapped[bool] = mapped_column(default=False)
    is_system: Mapped[bool] = mapped_column(default=False)
    created_by: Mapped[UUID | None]
    deleted_at: Mapped[datetime | None]


class RolePermission(IdMixin, TenantMixin, CreatedAtMixin, Base):
    __tablename__ = "role_permissions"

    role_id: Mapped[UUID] = mapped_column(index=True)
    permission: Mapped[str]
    scope: Mapped[str] = mapped_column(default="all")


class MembershipRole(IdMixin, TenantMixin, CreatedAtMixin, Base):
    __tablename__ = "membership_roles"

    membership_id: Mapped[UUID] = mapped_column(index=True)
    role_id: Mapped[UUID]
    created_by: Mapped[UUID | None]


class AuthSession(IdMixin, TenantMixin, CreatedAtMixin, Base):
    """Refresh token sessiyasi. Tokenning o'zi emas, faqat SHA-256 xeshi saqlanadi."""

    __tablename__ = "auth_sessions"

    account_id: Mapped[UUID] = mapped_column(ForeignKey("accounts.id"), index=True)
    membership_id: Mapped[UUID]
    token_hash: Mapped[str] = mapped_column(unique=True)
    prev_token_hash: Mapped[str | None]
    rotated_at: Mapped[datetime | None]
    mfa_passed: Mapped[bool] = mapped_column(default=False)
    # Qanday kirilgan: `password` yoki `telegram` (refresh bilan yangilanganda o'zgarmaydi)
    method: Mapped[str] = mapped_column(default="password")
    ip: Mapped[str | None]
    user_agent: Mapped[str | None]
    last_used_at: Mapped[datetime | None]
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    revoke_reason: Mapped[str | None]


class AuthEvent(IdMixin, CreatedAtMixin, Base):
    """Kirish urinishlari (tenant aniqlanishidan oldin ham yoziladi). Faqat qo'shiladi."""

    __tablename__ = "auth_events"

    lookup_hash: Mapped[str] = mapped_column(index=True)
    account_id: Mapped[UUID | None]
    kind: Mapped[str]
    ip: Mapped[str | None]
    user_agent: Mapped[str | None]


class AuditLog(IdMixin, TenantMixin, CreatedAtMixin, Base):
    """Harakatlar jurnali. Faqat qo'shiladi: UPDATE/DELETE trigger bilan taqiqlangan."""

    __tablename__ = "audit_log"

    actor_account_id: Mapped[UUID | None]
    actor_membership_id: Mapped[UUID | None]
    action: Mapped[str]
    object_type: Mapped[str]
    object_id: Mapped[str | None]
    old_values: Mapped[dict[str, Any] | None]
    new_values: Mapped[dict[str, Any] | None]
    ip: Mapped[str | None]
    user_agent: Mapped[str | None]
    request_id: Mapped[str | None]


class OutboxEvent(IdMixin, TenantMixin, CreatedAtMixin, Base):
    """Domen hodisasi: o'zgarish bilan bir tranzaksiyada yoziladi, worker tarqatadi."""

    __tablename__ = "outbox_events"

    event_type: Mapped[str]
    payload: Mapped[dict[str, Any]]
    processed_at: Mapped[datetime | None]
    attempts: Mapped[int] = mapped_column(default=0)
    last_error: Mapped[str | None]


# Modul modellari: metadata to'liq bo'lishi uchun shu yerda yuklanadi.
from platform_core.models import ads as ads  # noqa: E402
from platform_core.models import ai as ai  # noqa: E402
from platform_core.models import crm as crm  # noqa: E402
from platform_core.models import finance as finance  # noqa: E402
from platform_core.models import furniture as furniture  # noqa: E402
from platform_core.models import inbox as inbox  # noqa: E402
from platform_core.models import lego as lego  # noqa: E402
from platform_core.models import marketing as marketing  # noqa: E402
from platform_core.models import platform as platform  # noqa: E402
from platform_core.models import radar as radar  # noqa: E402
from platform_core.models import reports as reports  # noqa: E402
from platform_core.models import sales as sales  # noqa: E402
