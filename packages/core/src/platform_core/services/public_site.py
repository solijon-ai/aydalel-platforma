"""Kompaniya sayti uchun ochiq API (CLAUDE.md 9): katalog, narx, formalar → bitim + manba.

Kirishsiz ishlaydi, shuning uchun faqat ommaga mo'ljallangan ma'lumot qaytariladi:
`is_public` mahsulotlar, ommaviy narx turlari, tasdiqlangan sayt kontenti. Tannarx, minimal
narx, qoldiq soni chiqmaydi (faqat "bor / buyurtmaga").
"""

from __future__ import annotations

import re
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.config import get_settings
from platform_core.db.session import db_context
from platform_core.errors import NotFound, ValidationFailed
from platform_core.i18n import localized, translate
from platform_core.models import Tenant
from platform_core.models.ads import Consent, SiteContent
from platform_core.models.crm import Company, CustomFieldDefinition, Price, PriceList, Product
from platform_core.models.furniture import FurnitureCollectionItem, FurnitureProductLink
from platform_core.models.inbox import Channel
from platform_core.schemas.ads import LeadIn
from platform_core.services import (
    assignment,
    attribution,
    audit,
    contacts,
    deals,
    outbox,
    settings,
)

# Katalogni boyitish (masalan, ombor: "bor / buyurtmaga") — modullar qo'shadi.
Enricher = Callable[[AsyncSession, UUID, list[dict[str, Any]]], Awaitable[None]]
CATALOG_ENRICHERS: list[Enricher] = []

_EXPORT_KINDS = {"export_inquiry"}


def media_url(key: str) -> str:
    """Ommaviy mahsulot rasmi: CDN / ommaviy bucket manzili (`MEDIA_PUBLIC_URL`) + kalit.

    Shaxsiy fayllar (shartnoma, hujjat) bu yo'l bilan berilmaydi — ular vaqtli imzolangan havola
    orqali (CLAUDE.md 4.1). Ommaviyga faqat `tenants/{id}/public/...` kalitlari qo'yiladi.
    """
    if key.startswith(("http://", "https://")):
        return key
    base = get_settings().media_public_url.rstrip("/")
    return f"{base}/{key.lstrip('/')}" if base else key


async def tenant_by_slug(slug: str) -> UUID:
    if not slug or len(slug) > 63:
        raise NotFound()
    async with db_context(login_lookup=f"slug:{slug}") as session:
        tenant_id: UUID | None = await session.scalar(
            select(Tenant.id).where(
                Tenant.slug == slug, Tenant.status == "active", Tenant.deleted_at.is_(None)
            )
        )
    if tenant_id is None:
        raise NotFound()
    return tenant_id


async def profile(session: AsyncSession, tenant_id: UUID, lang: str) -> dict[str, Any]:
    from platform_core.services import yard  # yard → public_site (aylana import bo'lmasin)

    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        raise NotFound()
    content = (
        await session.scalars(
            select(SiteContent).where(
                SiteContent.tenant_id == tenant_id,
                SiteContent.locale == lang,
                SiteContent.published.is_(True),
                SiteContent.deleted_at.is_(None),
            )
        )
    ).all()
    stored = await settings.get_settings_for(session, tenant_id)
    site = dict(stored.get("site") or {})
    # Panelda yuklangan logotip (kalit) → ommaviy havola; eski qo'lda yozilgan `logo_url` ustidan
    logo = settings.logo_key(tenant_id, stored)
    site.pop("logo_key", None)
    if logo:
        site["logo_url"] = media_url(logo)
    return {
        "name": tenant.name,
        "languages": tenant.languages,
        "default_language": tenant.default_language,
        "currency": tenant.base_currency,
        "modules": [
            m
            for m in tenant.enabled_modules
            if m in {"stone_tools", "modular_houses", "export", "partners", "furniture"}
        ],
        "site": {k: v for k, v in site.items() if not k.startswith("_")},
        "content": {c.key: c.content for c in content},
        # Saytdan botga yo'naltirish: ulangan mijozlar botining nomi (yo'q bo'lsa — tugma chiqmaydi)
        "client_bot": await client_bot_username(session, tenant_id),
        "yard": await yard.is_enabled(session, tenant_id),
    }


_BOT_USERNAME = re.compile(r"^[A-Za-z][A-Za-z0-9_]{3,31}$")


async def client_bot_username(session: AsyncSession, tenant_id: UUID) -> str | None:
    """Oxirgi ulangan faol Telegram mijozlar botining nomi (`@` siz)."""
    rows = await session.scalars(
        select(Channel)
        .where(
            Channel.tenant_id == tenant_id,
            Channel.kind == "telegram",
            Channel.status == "active",
            Channel.integration_id.is_not(None),
            Channel.deleted_at.is_(None),
        )
        .order_by(Channel.updated_at.desc())
    )
    for channel in rows:
        name = str((channel.settings or {}).get("bot_username") or "")
        if _BOT_USERNAME.match(name):
            return name
    return None


async def _public_attribute_labels(
    session: AsyncSession, tenant_id: UUID, lang: str
) -> dict[str, dict[str, Any]]:
    rows = (
        await session.scalars(
            select(CustomFieldDefinition).where(
                CustomFieldDefinition.tenant_id == tenant_id,
                CustomFieldDefinition.entity == "product",
                CustomFieldDefinition.deleted_at.is_(None),
            )
        )
    ).all()
    return {
        d.key: {
            "label": localized(d.label, lang),
            "options": {o["code"]: localized(o.get("label"), lang) for o in d.options or []},
        }
        for d in rows
    }


async def catalog(
    session: AsyncSession, tenant_id: UUID, lang: str, *, sku: str | None = None
) -> list[dict[str, Any]]:
    query = select(Product).where(
        Product.tenant_id == tenant_id,
        Product.is_public.is_(True),
        Product.active.is_(True),
        Product.deleted_at.is_(None),
        # Mebel katalogiga bog'langan mahsulotlar faqat "Mening mebelim"da ko'rinadi.
        ~Product.id.in_(
            select(FurnitureProductLink.product_id).where(
                FurnitureProductLink.tenant_id == tenant_id,
                FurnitureProductLink.deleted_at.is_(None),
            )
        ),
        ~Product.id.in_(
            select(FurnitureCollectionItem.product_id).where(
                FurnitureCollectionItem.tenant_id == tenant_id,
                FurnitureCollectionItem.deleted_at.is_(None),
            )
        ),
    )
    if sku is not None:
        query = query.where(Product.sku == sku)
    products = (await session.scalars(query.order_by(Product.id))).all()
    category_names: dict[str, Any] = (
        await settings.get_value(session, tenant_id, "product_categories") or {}
    )
    prices = dict(
        (
            (product_id, currency),
            amount,
        )
        for product_id, currency, amount in (
            await session.execute(
                select(Price.product_id, Price.currency, func.min(Price.amount))
                .join(PriceList, PriceList.id == Price.price_list_id)
                .where(
                    Price.tenant_id == tenant_id,
                    Price.deleted_at.is_(None),
                    PriceList.is_public.is_(True),
                    PriceList.active.is_(True),
                    PriceList.deleted_at.is_(None),
                )
                .group_by(Price.product_id, Price.currency)
            )
        ).all()
    )
    labels = await _public_attribute_labels(session, tenant_id, lang)
    items: list[dict[str, Any]] = []
    for product in products:
        from_prices = {
            currency: str(amount)
            for (product_id, currency), amount in prices.items()
            if product_id == product.id
        }
        attributes = []
        for key, value in (product.attributes or {}).items():
            meta = labels.get(key)
            if meta is None:
                continue
            shown = meta["options"].get(value, value) if isinstance(value, str) else value
            attributes.append({"key": key, "label": meta["label"], "value": shown, "raw": value})
        items.append(
            {
                "sku": product.sku,
                "name": localized(product.name, lang),
                "category": product.category,
                "category_name": localized(category_names.get(product.category or ""), lang)
                or None,
                "unit": product.unit_code,
                "description": (product.description or {}).get(lang)
                or (product.description or {}).get("uz", ""),
                "photos": [media_url(key) for key in product.photo_keys],
                "attributes": attributes,
                "price_from": from_prices,
                "availability": None,
            }
        )
    for enricher in CATALOG_ENRICHERS:
        await enricher(session, tenant_id, items)
    return items


async def submit_lead(
    session: AsyncSession, tenant_id: UUID, lead: LeadIn, *, ip: str | None
) -> str:
    """Forma → mijoz (telefon bo'yicha) → tegish va manba → bitim → hodisa. Ma'lumot tekshiriladi."""
    if lead.website:
        # Bot tuzog'i: javob haqiqiysidan farq qilmaydi, lekin hech narsa saqlanmaydi.
        return uuid4().hex
    if not lead.phone and not lead.email:
        raise ValidationFailed("site.contact_required")
    contact, created = await contacts.resolve_contact(
        session,
        tenant_id=tenant_id,
        channel="site",
        external_id=None,
        phone=lead.phone,
        email=lead.email,
        full_name=lead.name,
        language=lead.lang,
    )
    if lead.city and not contact.city:
        contact.city = lead.city
    if lead.country and not contact.country:
        contact.country = lead.country
    if lead.company and contact.company_id is None:
        company = Company(tenant_id=tenant_id, name=lead.company[:300], country=lead.country)
        session.add(company)
        await session.flush()
        contact.company_id = company.id
    now = datetime.now(UTC)
    for purpose, granted in (
        ("processing", lead.consent.processing),
        ("marketing", lead.consent.marketing),
    ):
        session.add(
            Consent(
                tenant_id=tenant_id,
                contact_id=contact.id,
                purpose=purpose,
                granted=granted,
                source=f"site:{lead.kind}",
                ip=ip,
            )
        )
    contact.consent_marketing = lead.consent.marketing or contact.consent_marketing
    if lead.message:
        stamp = now.strftime("%Y-%m-%d %H:%M")
        contact.notes = (
            (contact.notes or "") + f"\n[{stamp}] {lead.kind}: {lead.message}"
        ).strip()[-20000:]

    if lead.partner_code and created:
        # Faqat YANGI mijoz hamkorga bog'lanadi: aks holda hamkor formaga kompaniyaning mavjud
        # mijozlari telefonini yozib, ularning keyingi xaridlaridan keshbek olib qo'yardi.
        from platform_core.services import partners

        await partners.attach_code(session, contact, lead.partner_code)
    await attribution.link_visitor(session, tenant_id, lead.attribution.visitor_id, contact.id)
    touch = await attribution.record(
        session,
        tenant_id=tenant_id,
        attribution=lead.attribution,
        channel="site",
        contact_id=contact.id,
    )
    source_id, decisive = await attribution.choose_source(session, tenant_id, contact.id)
    if contact.source_id is None:
        contact.source_id = source_id

    deal = await deals.open_deal_of(session, tenant_id, contact.id)
    if deal is None:
        owner_id = await assignment.pick_owner(
            session, tenant_id, contact=contact, source_id=source_id
        )
        if contact.owner_id is None:
            contact.owner_id = owner_id
        export = lead.kind in _EXPORT_KINDS or (lead.country not in (None, "UZ"))
        tenant = await session.get(Tenant, tenant_id)
        language = tenant.default_language if tenant is not None else "uz"
        deal = await deals.create_system_deal(
            session,
            tenant_id=tenant_id,
            title=f"{lead.name} — {translate(f'lead.kind.{lead.kind}', language)}"[:300],
            contact=contact,
            source_id=source_id,
            owner_id=owner_id,
            pipeline_kind="export" if export else None,
            market="export" if export else "domestic",
        )
        await _add_requested_items(session, deal, lead)
    touch.deal_id = deal.id
    await session.flush()
    await audit.record(
        session,
        tenant_id=tenant_id,
        action="lead.received",
        object_type="deal",
        object_id=deal.id,
        new={"kind": lead.kind, "source_id": str(source_id or ""), "new_contact": created},
    )
    await outbox.emit(
        session,
        tenant_id=tenant_id,
        event_type="lead.received",
        payload={
            "deal_id": str(deal.id),
            "contact_id": str(contact.id),
            "kind": lead.kind,
            "source_id": str(source_id) if source_id else None,
            "owner_id": str(deal.owner_id) if deal.owner_id else None,
            "skus": lead.product_skus[:20],
            "quantity": lead.quantity,
            "decisive_touch": attribution.summary(decisive) if decisive else None,
        },
    )
    # Har bir forma uchun noyob (Pixel/CAPI event_id): bir mijozning ikkinchi so'rovi ham alohida.
    return touch.id.hex


def _parse_quantity(raw: str | None) -> Decimal | None:
    if not raw:
        return None
    text = raw.strip().replace(" ", "").replace(" ", "").replace(",", ".")
    try:
        value = Decimal(text)
    except ArithmeticError:
        return None
    return value if 0 < value < Decimal("1000000") else None


async def _add_requested_items(session: AsyncSession, deal: Any, lead: LeadIn) -> None:
    """Mijoz formada mahsulot va hajm ko'rsatgan bo'lsa — bitimga qator (summa voronkada ko'rinadi).

    Hajm faqat bitta mahsulot tanlanganda ishlatiladi: bir nechta mahsulotga bitta "m²" ni
    bo'lib bo'lmaydi — u holda menejer qatorlarni o'zi to'ldiradi (xabar mijoz kartasida).
    """
    quantity = _parse_quantity(lead.quantity)
    skus = list(dict.fromkeys(lead.product_skus))
    if quantity is None or len(skus) != 1:
        return
    product = await session.scalar(
        select(Product).where(
            Product.tenant_id == deal.tenant_id,
            Product.sku == skus[0],
            Product.is_public.is_(True),
            Product.deleted_at.is_(None),
        )
    )
    if product is not None:
        await deals.add_system_item(session, deal, product.id, quantity)


async def record_visit(session: AsyncSession, tenant_id: UUID, data: Any) -> None:
    await attribution.record(session, tenant_id=tenant_id, attribution=data, channel="site")


def from_price(prices: dict[str, str], currency: str) -> Decimal | None:
    value = prices.get(currency)
    return Decimal(value) if value is not None else None
