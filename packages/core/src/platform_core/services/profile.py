"""Xodimning o'z profili: profil rasmi.

Rasm shu kompaniyadagi a'zolikka (`memberships.avatar_file_id`) bog'lanadi — boshqa kompaniyaga
ko'rinmaydi. Fayl maxfiy (`tenants/{id}/avatar/...`), ko'rsatish faqat vaqtli imzolangan havola
orqali. Faqat rasm (JPEG/PNG/WebP, sehrli baytlar bo'yicha) va kichik hajm; antivirus
`files.upload` ichida. Eski rasm o'chirilgan deb belgilanadi (jurnal uchun fayl qoladi).
"""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.errors import NotFound, ValidationFailed
from platform_core.models import Membership
from platform_core.models.ai import StoredFile
from platform_core.rbac import Principal
from platform_core.services import audit, files

AVATAR_MAX_BYTES = 5 * 1024 * 1024
AVATAR_MIMES = frozenset({"image/jpeg", "image/png", "image/webp"})
# Ilova `me` ni keshlaydi: havola bir ish kuni yetadigan bo'lsin
AVATAR_URL_TTL_SECONDS = 12 * 3600


async def _own_membership(session: AsyncSession, principal: Principal) -> Membership:
    membership = await session.scalar(
        select(Membership).where(
            Membership.tenant_id == principal.tenant_id,
            Membership.id == principal.membership_id,
        )
    )
    if membership is None:
        raise NotFound()
    return membership


async def _retire(session: AsyncSession, tenant_id: UUID, file_id: UUID | None) -> None:
    if file_id is None:
        return
    old = await session.scalar(
        select(StoredFile).where(StoredFile.tenant_id == tenant_id, StoredFile.id == file_id)
    )
    if old is not None and old.deleted_at is None:
        old.deleted_at = datetime.now(UTC)


async def set_avatar(
    session: AsyncSession, principal: Principal, *, filename: str, content: bytes
) -> str:
    """Profil rasmini qo'yadi yoki almashtiradi; yangi rasm havolasini qaytaradi."""
    if not content or len(content) > AVATAR_MAX_BYTES:
        raise ValidationFailed(
            "files.too_large", details={"max_mb": AVATAR_MAX_BYTES // 1024 // 1024}
        )
    if files.sniff(content) not in AVATAR_MIMES:
        raise ValidationFailed("files.unsupported_type")
    item = await files.upload(
        session, principal, filename=filename, content=content, purpose="avatar"
    )
    membership = await _own_membership(session, principal)
    old_id = membership.avatar_file_id
    membership.avatar_file_id = item.id
    await _retire(session, principal.tenant_id, old_id)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="member.avatar_changed",
        object_type="membership",
        object_id=membership.id,
        old={"avatar_file_id": str(old_id) if old_id else None},
        new={"avatar_file_id": str(item.id)},
    )
    return files.signed_url(item, ttl_seconds=AVATAR_URL_TTL_SECONDS, relative=True)


async def remove_avatar(session: AsyncSession, principal: Principal) -> None:
    membership = await _own_membership(session, principal)
    old_id = membership.avatar_file_id
    if old_id is None:
        return
    membership.avatar_file_id = None
    await _retire(session, principal.tenant_id, old_id)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="member.avatar_removed",
        object_type="membership",
        object_id=membership.id,
        old={"avatar_file_id": str(old_id)},
    )


async def avatar_url(session: AsyncSession, principal: Principal) -> str | None:
    """Joriy xodim rasmining vaqtli havolasi (rasm yo'q bo'lsa — `None`)."""
    item = await session.scalar(
        select(StoredFile)
        .join(
            Membership,
            (Membership.tenant_id == StoredFile.tenant_id)
            & (Membership.avatar_file_id == StoredFile.id),
        )
        .where(
            Membership.tenant_id == principal.tenant_id,
            Membership.id == principal.membership_id,
            StoredFile.deleted_at.is_(None),
        )
    )
    return (
        files.signed_url(item, ttl_seconds=AVATAR_URL_TTL_SECONDS, relative=True) if item else None
    )
