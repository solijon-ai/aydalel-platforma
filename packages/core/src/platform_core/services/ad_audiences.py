"""Sotuv → marketing aylanmasi (CLAUDE.md 7.16): savdo ma'lumotidan reklama auditoriyalari.

Turlar (`ad_audiences.kind`):
- `buyers`   — kamida bir marta xarid qilganlar (o'xshash yangi mijozlarni topish, istisno qilish);
- `high_ltv` — eng foydali `top_pct`% xaridorlar (LTV = umrbod foyda) → lookalike urug'i;
- `at_risk`, `churned` — retention holati bo'yicha qayta jalb qilish.

Kim kiradi: faqat **marketing roziligi bor** mijoz — kartadagi belgi (`consent_marketing`) va
`consents` jadvalidagi eng oxirgi "marketing" yozuvi berilgan va bekor qilinmagan bo'lishi shart.
O'chirilgan (GDPR) yoki birlashtirilgan karta kirmaydi; har sinxronlashda auditoriya to'liq
almashtiriladi (`usersreplace`), shuning uchun rozilikni qaytarib olgan yoki o'chirilgan odam
keyingi sinxronlashda Meta'dan ham chiqadi. Bo'sh qolgan auditoriya Meta'dan o'chiriladi.

Shaxsiy ma'lumot Meta'ga faqat SHA-256 xesh ko'rinishida ketadi va faqat ulanish sozlamasida
`send_pii: true` bo'lsa (CLAUDE.md 16 — huquqshunos tasdig'idan keyin egasi yoqadi).

Tashqi chaqiruvlar shu yerda emas: worker `AudienceGateway` (Meta ulagichi) ni beradi.
"""

from __future__ import annotations

import hashlib
import math
from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any, Protocol
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import NotFound, ValidationFailed
from platform_core.models.ads import AdAccount, AdAudience, Consent
from platform_core.models.crm import Contact
from platform_core.rbac import Principal
from platform_core.schemas.ads import AdAudienceIn
from platform_core.services import audit, outbox

SYNC_REQUESTED = "ad_audience.sync_requested"


class AudienceGateway(Protocol):
    """Reklama tizimi (Meta) bilan aloqa — worker ulagich orqali amalga oshiradi."""

    async def create(self, name: str, description: str) -> str: ...

    async def upload(
        self, audience_id: str, rows: list[list[str]], *, session_id: int, replace: bool
    ) -> int: ...

    async def delete(self, audience_id: str) -> None: ...

    async def lookalike(
        self, origin_audience_id: str, *, name: str, country: str, ratio: Decimal
    ) -> str: ...


# (email, telefon) → [email_xesh, telefon_xesh] | None — ulagich Meta qoidasi bo'yicha normallashtiradi.
Hasher = Callable[[str | None, str | None], list[str] | None]
SessionIdFor = Callable[[str], int]


async def _defaults(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: AdAudience | None
) -> dict[str, Any]:
    if existing is None:
        account = await session.scalar(
            select(AdAccount).where(
                AdAccount.tenant_id == principal.tenant_id,
                AdAccount.id == data["ad_account_id"],
                AdAccount.deleted_at.is_(None),
            )
        )
        if account is None or account.platform != "meta":
            raise ValidationFailed(
                "validation.invalid_reference", details={"field": "ad_account_id"}
            )
    country = data.get("lookalike_country", existing.lookalike_country if existing else None)
    ratio = data.get("lookalike_ratio", existing.lookalike_ratio if existing else None)
    if (country is None) != (ratio is None):
        raise ValidationFailed(
            "marketing.lookalike_incomplete", details={"field": "lookalike_ratio"}
        )
    return data


AUDIENCES = resources.register(
    resources.ResourceSpec(
        key="ad-audiences",
        object_type="ad_audience",
        model=AdAudience,
        fields=AdAudienceIn,
        read="marketing.read",
        manage="marketing.manage",
        tag="marketing",
        reference=True,
        filters=("ad_account_id", "kind", "status", "auto_sync"),
        immutable=("ad_account_id", "kind"),
        readonly={
            "external_id": str,
            "lookalike_external_id": str,
            "status": str,
            "member_count": int,
            "last_synced_at": datetime,
            "last_error": str,
        },
        before_save=_defaults,
        description="Savdo ma'lumotidan Meta Custom Audience (faqat rozilik berganlar).",
    )
)


async def _consented(session: AsyncSession, tenant_id: UUID, contact_ids: list[UUID]) -> set[UUID]:
    """Eng oxirgi "marketing" roziligi berilgan va bekor qilinmagan kontaktlar."""
    if not contact_ids:
        return set()
    latest: dict[UUID, Consent] = {}
    rows = await session.scalars(
        select(Consent)
        .where(
            Consent.tenant_id == tenant_id,
            Consent.purpose == "marketing",
            Consent.contact_id.in_(contact_ids),
            Consent.deleted_at.is_(None),
        )
        .order_by(Consent.created_at, Consent.id)
    )
    for row in rows:
        latest[row.contact_id] = row
    return {cid for cid, c in latest.items() if c.granted and c.revoked_at is None}


async def members(
    session: AsyncSession, audience: AdAudience
) -> list[tuple[str | None, str | None]]:
    """Auditoriyaga kiradigan (email, telefon) juftlari — faqat rozilik berganlar."""
    query = select(Contact.id, Contact.email, Contact.phone, Contact.consent_marketing).where(
        Contact.tenant_id == audience.tenant_id,
        Contact.deleted_at.is_(None),
        Contact.merged_into_id.is_(None),
    )
    if audience.kind in {"buyers", "high_ltv"}:
        query = query.where(Contact.purchase_count > 0)
    elif audience.kind in {"at_risk", "churned"}:
        query = query.where(Contact.retention_status == audience.kind)
    else:
        raise ValidationFailed("retention.unknown_audience")
    if audience.kind == "high_ltv":
        # Eng foydali N% — barcha xaridorlar ichidan, keyin rozilik bo'yicha saralanadi.
        query = query.order_by(Contact.lifetime_profit_base.desc(), Contact.id)
    rows = (await session.execute(query)).all()
    if audience.kind == "high_ltv":
        rows = rows[: math.ceil(len(rows) * audience.top_pct / 100)]
    flagged = [r for r in rows if r.consent_marketing]
    allowed = await _consented(session, audience.tenant_id, [r.id for r in flagged])
    return [(r.email, r.phone) for r in flagged if r.id in allowed]


def _digest(rows: list[list[str]]) -> str:
    h = hashlib.sha256()
    for row in rows:
        h.update(("|".join(row) + "\n").encode())
    return h.hexdigest()


async def sync(
    session: AsyncSession,
    audience: AdAudience,
    gateway: AudienceGateway,
    hasher: Hasher,
    session_id_for: SessionIdFor,
    *,
    force: bool = False,
) -> int:
    """Bitta auditoriyani Meta bilan sinxronlash. Qaytaradi: a'zolar soni.

    Tarkib o'zgarmagan bo'lsa (`force` siz) — hech narsa yuborilmaydi. `session_id` tarkibdan
    hosil bo'ladi: takror ishga tushish (worker qulasa) Meta'da ikki marta yozmaydi.
    """
    rows = sorted(r for r in (hasher(e, p) for e, p in await members(session, audience)) if r)
    digest = _digest(rows)
    session_id = session_id_for(f"{audience.id}:{digest}")
    if audience.status == "failed" and audience.last_session_id == session_id:
        # Oldingi urinish shu sessiyada yiqilgan — Meta sessiyani yopgan bo'lishi mumkin.
        session_id = session_id_for(f"{audience.id}:{digest}:{datetime.now(UTC).isoformat()}")
    unchanged = (
        audience.status == "synced"
        and audience.last_session_id == session_id
        and audience.external_id is not None
    )
    if unchanged and not force:
        return audience.member_count
    old = {"status": audience.status, "member_count": audience.member_count}
    audience.status, audience.last_session_id = "syncing", session_id
    await session.flush()
    if not rows:
        for external in (audience.lookalike_external_id, audience.external_id):
            if external:
                await gateway.delete(external)
        audience.external_id = audience.lookalike_external_id = None
        audience.status = "empty"
    else:
        created = audience.external_id is None
        if created:
            audience.external_id = await gateway.create(audience.name, f"platform:{audience.kind}")
            await session.flush()
        await gateway.upload(
            str(audience.external_id), rows, session_id=session_id, replace=not created
        )
        if (
            audience.lookalike_country
            and audience.lookalike_ratio is not None
            and audience.lookalike_external_id is None
        ):
            audience.lookalike_external_id = await gateway.lookalike(
                str(audience.external_id),
                name=f"{audience.name} — lookalike {audience.lookalike_country}",
                country=audience.lookalike_country,
                ratio=audience.lookalike_ratio,
            )
        audience.status = "synced"
    audience.member_count = len(rows)
    audience.last_synced_at = datetime.now(UTC)
    audience.last_error = None
    await audit.record(
        session,
        tenant_id=audience.tenant_id,
        action="ad_audience.synced",
        object_type="ad_audience",
        object_id=audience.id,
        old=old,
        new={"status": audience.status, "member_count": audience.member_count},
    )
    await session.flush()
    return len(rows)


async def mark_failed(session: AsyncSession, audience: AdAudience, error: str) -> None:
    audience.status = "failed"
    audience.last_error = error[:300]
    await audit.record(
        session,
        tenant_id=audience.tenant_id,
        action="ad_audience.sync_failed",
        object_type="ad_audience",
        object_id=audience.id,
        new={"error": audience.last_error},
    )
    await session.flush()


async def request_sync(
    session: AsyncSession, principal: Principal, audience_id: UUID
) -> AdAudience:
    """Qo'lda sinxronlash: worker navbatiga (outbox), audit bilan."""
    audience = await session.scalar(
        select(AdAudience).where(
            AdAudience.tenant_id == principal.tenant_id,
            AdAudience.id == audience_id,
            AdAudience.deleted_at.is_(None),
        )
    )
    if audience is None:
        raise NotFound()
    audience.status = "syncing"
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type=SYNC_REQUESTED,
        payload={"id": str(audience.id), "force": True},
    )
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="ad_audience.sync_requested",
        object_type="ad_audience",
        object_id=audience.id,
    )
    await session.flush()
    return audience


async def active_for_sync(
    session: AsyncSession, tenant_id: UUID, *, scheduled: bool = True
) -> list[AdAudience]:
    query = select(AdAudience).where(
        AdAudience.tenant_id == tenant_id, AdAudience.deleted_at.is_(None)
    )
    if scheduled:
        query = query.where(AdAudience.auto_sync.is_(True))
    return list((await session.scalars(query.order_by(AdAudience.id))).all())
