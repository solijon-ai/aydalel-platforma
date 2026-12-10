"""Mijozlar va kompaniyalar (CLAUDE.md 7.1): karta, dublikatlar (telefon bo'yicha),
birlashtirish, kanal identifikatorlari va yagona vaqt chizig'i."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import or_, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.db.base import Base
from platform_core.errors import Conflict, ValidationFailed
from platform_core.models.crm import Company, Contact, ContactIdentity
from platform_core.phones import normalize_phone
from platform_core.rbac import Principal
from platform_core.schemas.crm import CompanyIn, ContactIn, IdentityIn, TimelineEntry
from platform_core.services import audit, outbox, settings


def capitalize_name(value: str) -> str:
    """Ism bosh harf bilan: "mirzodbek aliyev" → "Mirzodbek Aliyev", "o'g'li" → "O'g'li".

    Hammasi kichik harf bilan yozilgan bo'lsa — har so'z (va chiziqcha bilan ajratilgan qism) ning
    birinchi harfi katta qilinadi. Katta harf ataylab ishlatilgan bo'lsa ("Alisher aka", "McDonald")
    — faqat birinchi harf. Qolgan harflar o'zgarmaydi; "@user" va raqamlar tegilmaydi.
    """

    def part(word: str) -> str:
        return word[:1].upper() + word[1:] if word[:1].islower() else word

    text = " ".join(value.split())
    if any(ch.isupper() for ch in text):
        return part(text)
    return " ".join("-".join(part(p) for p in word.split("-")) for word in text.split(" "))


async def _country_code(session: AsyncSession, tenant_id: UUID) -> str:
    return str(await settings.get_value(session, tenant_id, "phone_country_code"))


async def find_by_phone(
    session: AsyncSession, tenant_id: UUID, phone: str, *, exclude: UUID | None = None
) -> Contact | None:
    query = select(Contact).where(
        Contact.tenant_id == tenant_id,
        Contact.deleted_at.is_(None),
        or_(Contact.phone == phone, Contact.phone2 == phone),
    )
    if exclude is not None:
        query = query.where(Contact.id != exclude)
    contact: Contact | None = (await session.scalars(query.limit(1))).first()
    return contact


async def _normalize_contact(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Contact | None
) -> dict[str, Any]:
    if data.get("full_name"):
        data["full_name"] = capitalize_name(data["full_name"]) or data["full_name"]
    code = await _country_code(session, principal.tenant_id)
    for key in ("phone", "phone2"):
        if data.get(key) is not None:
            data[key] = normalize_phone(data[key], code)
    if data.get("phone"):
        duplicate = await find_by_phone(
            session, principal.tenant_id, data["phone"], exclude=existing.id if existing else None
        )
        if duplicate is not None:
            raise Conflict("crm.duplicate_phone", details={"existing_id": str(duplicate.id)})
    return data


async def _normalize_company(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Company | None
) -> dict[str, Any]:
    if data.get("phone") is not None:
        data["phone"] = normalize_phone(
            data["phone"], await _country_code(session, principal.tenant_id)
        )
    return data


COMPANIES = resources.register(
    resources.ResourceSpec(
        key="companies",
        object_type="company",
        model=Company,
        fields=CompanyIn,
        read="crm.read",
        manage="crm.manage",
        tag="crm",
        owner_field="owner_id",
        search=("name", "inn", "phone", "email"),
        filters=("kind", "owner_id", "source_id", "city", "country", "tags"),
        ranges=("created_at",),
        custom_fields_entity="company",
        before_save=_normalize_company,
    )
)

CONTACTS = resources.register(
    resources.ResourceSpec(
        key="contacts",
        object_type="contact",
        model=Contact,
        fields=ContactIn,
        read="crm.read",
        manage="crm.manage",
        tag="crm",
        owner_field="owner_id",
        search=("full_name", "phone", "phone2", "email"),
        filters=(
            "kind",
            "company_id",
            "owner_id",
            "source_id",
            "partner_id",
            "retention_status",
            "city",
            "country",
            "tags",
            "consent_marketing",
        ),
        ranges=("created_at", "last_purchase_at"),
        readonly={
            "partner_id": UUID,
            "merged_into_id": UUID,
            "purchase_count": int,
            "first_purchase_at": datetime,
            "last_purchase_at": datetime,
            "retention_status": str,
            "lifetime_revenue_base": Any,
            "lifetime_profit_base": Any,
            "memory": dict[str, Any],
        },
        custom_fields_entity="contact",
        before_save=_normalize_contact,
    )
)


async def _identity_in_scope(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    contact_id = data.get("contact_id")
    if contact_id is not None:
        await resources.load(session, principal, CONTACTS, contact_id, permission=CONTACTS.manage)
    return data


IDENTITIES = resources.register(
    resources.ResourceSpec(
        key="contact-identities",
        object_type="contact_identity",
        model=ContactIdentity,
        fields=IdentityIn,
        read="crm.read",
        manage="crm.manage",
        tag="crm",
        filters=("contact_id", "channel", "external_id"),
        before_save=_identity_in_scope,
    )
)


async def find_by_identity(
    session: AsyncSession, tenant_id: UUID, channel: str, external_id: str
) -> Contact | None:
    contact: Contact | None = await session.scalar(
        select(Contact)
        .join(ContactIdentity, ContactIdentity.contact_id == Contact.id)
        .where(
            ContactIdentity.tenant_id == tenant_id,
            ContactIdentity.channel == channel,
            ContactIdentity.external_id == external_id,
            ContactIdentity.deleted_at.is_(None),
            Contact.deleted_at.is_(None),
        )
    )
    return contact


async def resolve_contact(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    channel: str | None = None,
    external_id: str | None = None,
    phone: str | None = None,
    full_name: str | None = None,
    owner_id: UUID | None = None,
    source_id: UUID | None = None,
    language: str | None = None,
    email: str | None = None,
) -> tuple[Contact, bool]:
    """Tizim nomidan (xabar, forma, qo'ng'iroq) mijozni topadi yoki yaratadi.

    Tartib: kanal identifikatori → telefon → yangi karta. Topilgan kartaga yangi kanal
    identifikatori qo'shiladi — bir odamning barcha kanallari bitta kartada (CLAUDE.md 6).
    """
    contact: Contact | None = None
    if channel and external_id:
        contact = await find_by_identity(session, tenant_id, channel, external_id)
    normalized = normalize_phone(phone, await _country_code(session, tenant_id)) if phone else None
    if normalized and contact is None:
        contact = await find_by_phone(session, tenant_id, normalized)
    created = False
    if contact is None:
        contact = Contact(
            tenant_id=tenant_id,
            full_name=(
                (capitalize_name(full_name) if full_name else None)
                or normalized
                or external_id
                or "—"
            )[:300],
            phone=normalized,
            email=email.lower() if email else None,
            owner_id=owner_id,
            source_id=source_id,
            language=language,
        )
        session.add(contact)
        await session.flush()
        created = True
        await audit.record(
            session,
            tenant_id=tenant_id,
            action="contact.created",
            object_type="contact",
            object_id=contact.id,
            new={"channel": channel or "", "source_id": str(source_id or "")},
        )
        await outbox.emit(
            session,
            tenant_id=tenant_id,
            event_type="contact.created",
            payload={"id": str(contact.id), "channel": channel},
        )
    else:
        if normalized and not contact.phone:
            contact.phone = normalized
        if full_name and contact.full_name in {contact.phone, external_id, "—"}:
            contact.full_name = (capitalize_name(full_name) or full_name)[:300]
    if channel and external_id:
        exists = await session.scalar(
            select(ContactIdentity.id).where(
                ContactIdentity.tenant_id == tenant_id,
                ContactIdentity.channel == channel,
                ContactIdentity.external_id == external_id,
                ContactIdentity.deleted_at.is_(None),
            )
        )
        if exists is None:
            session.add(
                ContactIdentity(
                    tenant_id=tenant_id,
                    contact_id=contact.id,
                    channel=channel,
                    external_id=external_id,
                    display_name=full_name,
                )
            )
    await session.flush()
    return contact, created


_FILLABLE = ("phone", "phone2", "email", "company_id", "kind", "city", "address", "country")


def _tables_with_contact_id() -> list[str]:
    return sorted(
        table.name
        for table in Base.metadata.tables.values()
        if "contact_id" in table.columns and "tenant_id" in table.columns
    )


async def merge(
    session: AsyncSession, principal: Principal, source_id: UUID, target_id: UUID
) -> Contact:
    """Ikki kartani birlashtiradi: barcha bog'liq yozuvlar `target` ga o'tadi."""
    if source_id == target_id:
        raise ValidationFailed("crm.merge_same")
    source: Contact = await resources.load(
        session, principal, CONTACTS, source_id, permission=CONTACTS.manage, for_update=True
    )
    target: Contact = await resources.load(
        session, principal, CONTACTS, target_id, permission=CONTACTS.manage, for_update=True
    )
    moved: dict[str, int] = {}
    for table in _tables_with_contact_id():
        result = await session.execute(
            text(
                f"UPDATE {table} SET contact_id = :target "  # noqa: S608 - jadval nomi metadata'dan
                "WHERE tenant_id = :tenant AND contact_id = :source"
            ),
            {"target": target.id, "source": source.id, "tenant": principal.tenant_id},
        )
        count = int(getattr(result, "rowcount", 0) or 0)
        if count:
            moved[table] = count
    filled = {}
    for key in _FILLABLE:
        if getattr(target, key) is None and getattr(source, key) is not None:
            value = getattr(source, key)
            if key in {"phone", "phone2"}:
                setattr(source, key, None)
            setattr(target, key, value)
            filled[key] = value
    target.tags = sorted(set(target.tags or []) | set(source.tags or []))
    target.custom_fields = {**(source.custom_fields or {}), **(target.custom_fields or {})}
    target.consent_marketing = target.consent_marketing or source.consent_marketing
    source.merged_into_id = target.id
    source.deleted_at = datetime.now(UTC)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="contact.merged",
        object_type="contact",
        object_id=target.id,
        old={"source_id": str(source.id)},
        new={"moved": moved, "filled": sorted(filled)},
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type="contact.merged",
        payload={"source_id": str(source.id), "target_id": str(target.id)},
    )
    return target


# --- Vaqt chizig'i: modullar o'z manbasini ro'yxatga qo'shadi ---

TimelineSource = Callable[[AsyncSession, Principal, UUID], Awaitable[list[TimelineEntry]]]
TIMELINE_SOURCES: list[TimelineSource] = []


def timeline_source(fn: TimelineSource) -> TimelineSource:
    TIMELINE_SOURCES.append(fn)
    return fn


async def timeline(
    session: AsyncSession, principal: Principal, contact_id: UUID, *, limit: int = 100
) -> list[TimelineEntry]:
    """Mijozning bitimlari, xabarlari, qo'ng'iroqlari, tashriflari, to'lovlari — bitta qatorda."""
    await resources.load(session, principal, CONTACTS, contact_id)
    entries: list[TimelineEntry] = []
    for source in TIMELINE_SOURCES:
        entries.extend(await source(session, principal, contact_id))
    entries.sort(key=lambda e: e.at, reverse=True)
    return entries[:limit]


async def reassign_owner(
    session: AsyncSession, tenant_id: UUID, from_member: UUID, to_member: UUID
) -> dict[str, int]:
    """Xodim ishdan ketganda uning mijozlari va bitimlari boshqasiga o'tadi (CLAUDE.md 4.8)."""
    moved: dict[str, int] = {}
    for model in (Contact, Company):
        result = await session.execute(
            update(model)
            .where(model.tenant_id == tenant_id, model.owner_id == from_member)
            .values(owner_id=to_member)
        )
        moved[model.__tablename__] = int(getattr(result, "rowcount", 0) or 0)
    return moved
