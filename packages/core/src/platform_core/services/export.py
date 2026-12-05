"""Eksport (CLAUDE.md 7.15): xorijiy xaridorlar, namunalar, narx kalkulyatori (zavod narxi +
qadoqlash ISPM 15 + yuk + sug'urta; Navoiyda yuklash va manzilgacha), hujjatlar (proforma,
invoys, packing list, CE DoP ilovasi, sertifikatlar), valyuta tushumi muddati, outbound xatlar
(rozilik va obunadan chiqish bilan, GDPR)."""

from __future__ import annotations

import hashlib
import html
import math
import secrets as pysecrets
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.db.session import db_context
from platform_core.errors import Conflict, NotFound, PermissionDenied, ValidationFailed
from platform_core.i18n import localized, translate
from platform_core.models import Tenant
from platform_core.models.crm import Company, Contact, Deal, Product
from platform_core.models.radar import (
    EmailSequence,
    ExportDocument,
    ExportShipment,
    Sample,
    SequenceEnrollment,
)
from platform_core.money import q2
from platform_core.rbac import Principal
from platform_core.schemas.finance import StoneCalcIn
from platform_core.schemas.radar import EmailSequenceIn, SampleIn, ShipmentIn
from platform_core.services import audit, catalog, deals, finance, notifications, outbox, settings
from platform_core.timeutil import tenant_today, tenant_today_for


async def _shipment_defaults(
    session: AsyncSession,
    principal: Principal,
    data: dict[str, Any],
    existing: ExportShipment | None,
) -> dict[str, Any]:
    if existing is None:
        deal = await deals.load_deal(session, principal, data["deal_id"])
        data["currency"] = data.get("currency") or deal.currency
        if data.get("area_m2") is None and deal.quantity_total:
            data["area_m2"] = deal.quantity_total
        if data.get("fx_due_date") is None and data.get("etd"):
            days = int(
                (await settings.get_settings_for(session, principal.tenant_id))["export"].get(
                    "fx_due_days", 180
                )
            )
            data["fx_due_date"] = data["etd"] + timedelta(days=days)
    return data


SHIPMENTS = resources.register(
    resources.ResourceSpec(
        key="export-shipments",
        object_type="export_shipment",
        model=ExportShipment,
        fields=ShipmentIn,
        read="export.read",
        manage="export.manage",
        tag="export",
        filters=("deal_id", "status", "destination_country", "incoterm"),
        ranges=("etd", "eta", "fx_due_date"),
        immutable=("deal_id",),
        before_save=_shipment_defaults,
    )
)


async def _sample_effects(
    session: AsyncSession,
    principal: Principal,
    item: Sample,
    changes: dict[str, Any],
    created: bool,
) -> None:
    if changes.get("status") == "ordered" and item.deal_id is None:
        contact = await session.get(Contact, item.contact_id)
        deal = await deals.open_deal_of(session, principal.tenant_id, item.contact_id)
        if deal is None and contact is not None:
            deal = await deals.create_system_deal(
                session,
                tenant_id=principal.tenant_id,
                title=f"Eksport buyurtma: {contact.full_name}",
                contact=contact,
                source_id=contact.source_id,
                owner_id=contact.owner_id or principal.membership_id,
                pipeline_kind="export",
                market="export",
            )
        item.deal_id = deal.id if deal else None
        await session.flush()


SAMPLES = resources.register(
    resources.ResourceSpec(
        key="samples",
        object_type="sample",
        model=Sample,
        fields=SampleIn,
        read="export.read",
        manage="export.manage",
        tag="export",
        filters=("contact_id", "deal_id", "status", "product_id"),
        ranges=("sent_on",),
        after_save=_sample_effects,
    )
)


class _DocFields(BaseModel):
    pass


DOCUMENTS = resources.register(
    resources.ResourceSpec(
        key="export-documents",
        object_type="export_document",
        model=ExportDocument,
        fields=_DocFields,
        read="export.read",
        manage="export.manage",
        tag="export",
        filters=("deal_id", "shipment_id", "kind"),
        readonly={
            "shipment_id": UUID,
            "deal_id": UUID,
            "kind": str,
            "number": str,
            "data": dict[str, Any],
        },
        creatable=False,
        updatable=False,
        deletable=False,
    )
)
SEQUENCES = resources.register(
    resources.ResourceSpec(
        key="email-sequences",
        object_type="email_sequence",
        model=EmailSequence,
        fields=EmailSequenceIn,
        read="export.read",
        manage="export.manage",
        tag="export",
        reference=True,
        filters=("active", "market"),
    )
)


async def price(
    session: AsyncSession,
    principal: Principal,
    *,
    product_id: UUID,
    area_m2: Decimal,
    destination_country: str,
    thickness_cm: Decimal | None,
) -> dict[str, Any]:
    """Eksport narxi: ikki variant (Navoiyda yuklash / manzilgacha), m² va jami."""
    if not principal.can("export.read"):
        raise PermissionDenied()
    tenant = await session.get(Tenant, principal.tenant_id)
    assert tenant is not None  # noqa: S101
    config = (await settings.get_settings_for(session, tenant.id))["export"]
    product = await catalog.get_product(session, tenant.id, product_id)
    export_list = await catalog.find_price_list(session, tenant.id, "export")
    currency = export_list.currency if export_list else tenant.base_currency
    factory = None
    if export_list is not None:
        from platform_core.models.crm import Price

        factory = await session.scalar(
            select(Price.amount).where(
                Price.tenant_id == tenant.id,
                Price.price_list_id == export_list.id,
                Price.product_id == product.id,
                Price.deleted_at.is_(None),
            )
        )
    if factory is None:
        found = await catalog.price_for(session, tenant.id, product.id, currency)
        factory = found.amount if found else None
    if factory is None:
        raise ValidationFailed("deals.no_price", details={"product_id": str(product.id)})
    packaging = Decimal(str(config.get("packaging_per_m2", 0)))
    insurance_pct = Decimal(str(config.get("insurance_pct", 0)))
    container_m2 = Decimal(str(config.get("container_m2", 500)))
    freight_table: dict[str, Any] = config.get("freight_per_container") or {}
    freight_container = Decimal(
        str(freight_table.get(destination_country, freight_table.get("default", 0)))
    )
    thickness = (
        thickness_cm or Decimal(str((product.attributes or {}).get("thickness_cm") or 0)) or None
    )
    containers = max(1, math.ceil(area_m2 / container_m2))
    if thickness:
        from platform_core.services import warehouse

        calc = await warehouse.stone_calculation(
            session, tenant.id, StoneCalcIn(area_m2=area_m2, thickness_cm=thickness, export=True)
        )
        containers = max(containers, calc.containers)
    freight_m2 = q2(freight_container * containers / area_m2)
    fca_m2 = q2(factory + packaging)
    insurance_m2 = q2((fca_m2 + freight_m2) * insurance_pct / 100)
    delivered_m2 = q2(fca_m2 + freight_m2 + insurance_m2)
    return {
        "product": localized(product.name, principal.locale),
        "currency": currency,
        "area_m2": str(area_m2),
        "containers": containers,
        "components_per_m2": {
            "factory": str(q2(factory)),
            "packaging": str(packaging),
            "freight": str(freight_m2),
            "insurance": str(insurance_m2),
        },
        "variants": [
            {
                "code": "FCA",
                "label": "FCA Navoiy",
                "per_m2": str(fca_m2),
                "total": str(q2(fca_m2 * area_m2)),
            },
            {
                # Manzilgacha: yuk + sug'urta narxda (sug'urta sotuvchida — CIP).
                "code": "CIP",
                "label": f"CIP {destination_country}",
                "per_m2": str(delivered_m2),
                "total": str(q2(delivered_m2 * area_m2)),
            },
        ],
    }


async def generate_document(
    session: AsyncSession, principal: Principal, shipment_id: UUID, kind: str
) -> ExportDocument:
    shipment: ExportShipment = await resources.load(
        session, principal, SHIPMENTS, shipment_id, permission="export.manage"
    )
    deal = await deals.load_deal(session, principal, shipment.deal_id)
    items = await deals.list_items(session, principal, deal.id)
    if not items and kind in {"proforma", "invoice", "packing_list"}:
        raise Conflict("documents.no_items")
    contact = await session.get(Contact, deal.contact_id) if deal.contact_id else None
    company = await session.get(Company, deal.company_id) if deal.company_id else None
    tenant = await session.get(Tenant, principal.tenant_id)
    config = (await settings.get_settings_for(session, principal.tenant_id))["export"]
    prefix = {
        "proforma": "PI",
        "invoice": "CI",
        "packing_list": "PL",
        "dop": "DOP",
        "certificates": "CERT",
    }[kind]
    number = await finance.next_number(session, principal.tenant_id, f"export:{kind}", prefix)
    lines = []
    for item in items:
        product = await session.get(Product, item.product_id) if item.product_id else None
        lines.append(
            {
                "description": item.description,
                "sku": product.sku if product else None,
                "quantity": str(item.quantity),
                "unit": item.unit_code,
                "unit_price": str(item.unit_price),
                "total": str(item.total),
                "attributes": (product.attributes if product else {}) or {},
            }
        )
    data: dict[str, Any] = {
        "seller": {"name": tenant.name if tenant else "", **(config.get("seller") or {})},
        "buyer": {
            "name": company.name if company else (contact.full_name if contact else ""),
            "country": shipment.destination_country,
            "address": company.address if company else (contact.address if contact else None),
        },
        "incoterm": shipment.incoterm,
        "destination_port": shipment.destination_port,
        "currency": deal.currency,
        "lines": lines,
        "total": str(deal.amount),
        "containers": shipment.containers,
        "pallets": shipment.pallets,
        "weight_kg": str(shipment.weight_kg) if shipment.weight_kg is not None else None,
        "area_m2": str(shipment.area_m2) if shipment.area_m2 is not None else None,
        "certificates": list(config.get("certificates") or []),
        "issued_on": tenant_today(tenant.timezone if tenant else None).isoformat(),
    }
    document = ExportDocument(
        tenant_id=principal.tenant_id,
        shipment_id=shipment.id,
        deal_id=deal.id,
        kind=kind,
        number=number,
        data=data,
        created_by=principal.membership_id,
    )
    session.add(document)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="export.document_generated",
        object_type="export_document",
        object_id=document.id,
        new={"kind": kind, "number": number},
    )
    return document


def _e(value: Any) -> str:
    return html.escape("" if value is None else str(value))


async def render_document(session: AsyncSession, principal: Principal, document_id: UUID) -> str:
    document: ExportDocument = await resources.load(session, principal, DOCUMENTS, document_id)
    data = document.data
    titles = {
        "proforma": "PROFORMA INVOICE",
        "invoice": "COMMERCIAL INVOICE",
        "packing_list": "PACKING LIST",
        "dop": "DECLARATION OF PERFORMANCE (annex)",
        "certificates": "CERTIFICATES",
    }
    rows = "".join(
        f"<tr><td>{_e(line['description'])}</td><td>{_e(line['sku'])}</td>"
        f"<td class=r>{_e(line['quantity'])} {_e(line['unit'])}</td>"
        + (
            ""
            if document.kind == "packing_list"
            else f"<td class=r>{_e(line['unit_price'])}</td><td class=r>{_e(line['total'])}</td>"
        )
        + "</tr>"
        for line in data.get("lines", [])
    )
    price_head = "" if document.kind == "packing_list" else "<th>Unit price</th><th>Amount</th>"
    certificates = "".join(f"<li>{_e(c)}</li>" for c in data.get("certificates", []))
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{_e(document.number)}</title>
<style>body{{font-family:system-ui,sans-serif;margin:32px}}table{{border-collapse:collapse;width:100%}}
td,th{{border:1px solid #bbb;padding:6px}}.r{{text-align:right}}@media print{{button{{display:none}}}}</style>
</head><body><button onclick="print()">PDF</button>
<h1>{_e(titles[document.kind])} № {_e(document.number)}</h1>
<p>Date: {_e(data.get("issued_on"))} · Incoterms: {_e(data.get("incoterm"))} {_e(data.get("destination_port"))}</p>
<p><b>Seller:</b> {_e(data.get("seller", {}).get("name"))}<br><b>Buyer:</b> {_e(data.get("buyer", {}).get("name"))},
{_e(data.get("buyer", {}).get("country"))}</p>
<table><thead><tr><th>Description</th><th>SKU</th><th>Quantity</th>{price_head}</tr></thead><tbody>{rows}</tbody></table>
<p>Total: <b>{_e(data.get("total"))} {_e(data.get("currency"))}</b> · Containers: {_e(data.get("containers"))}
· Pallets: {_e(data.get("pallets"))} · Gross weight: {_e(data.get("weight_kg"))} kg</p>
{f"<h3>Certificates</h3><ul>{certificates}</ul>" if certificates else ""}
</body></html>"""


async def fx_receipt_control(session: AsyncSession, tenant_id: UUID) -> int:
    """Valyuta tushumi muddati: 7 kun qolganda va muddat o'tganda — buxgalter va egaga."""
    today = await tenant_today_for(session, tenant_id)
    shipments = (
        await session.scalars(
            select(ExportShipment).where(
                ExportShipment.tenant_id == tenant_id,
                ExportShipment.fx_due_date.is_not(None),
                ExportShipment.fx_received_on.is_(None),
                ExportShipment.status != "canceled",
                ExportShipment.deleted_at.is_(None),
            )
        )
    ).all()
    recipients = await notifications.members_with_permission(session, tenant_id, "finance.manage")
    alerted = 0
    for shipment in shipments:
        assert shipment.fx_due_date is not None  # noqa: S101
        left = (shipment.fx_due_date - today).days
        if left not in (7, 1) and not (left < 0 and (-left) % 7 == 0):
            continue
        await notifications.notify(
            session,
            tenant_id=tenant_id,
            membership_ids=recipients,
            kind="export.fx_due",
            title_key="notify.export_fx_due" if left >= 0 else "notify.export_fx_overdue",
            params={"days": abs(left), "country": shipment.destination_country},
            link=f"/export/shipments/{shipment.id}",
        )
        alerted += 1
    return alerted


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def enroll(
    session: AsyncSession, principal: Principal, sequence_id: UUID, contact_id: UUID
) -> SequenceEnrollment:
    """Xatlar ketma-ketligiga qo'shish: faqat marketing roziligi bilan (GDPR)."""
    if not principal.can("export.manage"):
        raise PermissionDenied()
    sequence: EmailSequence = await resources.load(session, principal, SEQUENCES, sequence_id)
    contact = await session.get(Contact, contact_id)
    if contact is None or contact.tenant_id != principal.tenant_id:
        raise NotFound()
    if not contact.email:
        raise ValidationFailed("export.email_required")
    if not contact.consent_marketing:
        raise Conflict("export.consent_required")
    existing = await session.scalar(
        select(SequenceEnrollment).where(
            SequenceEnrollment.tenant_id == principal.tenant_id,
            SequenceEnrollment.sequence_id == sequence.id,
            SequenceEnrollment.contact_id == contact.id,
        )
    )
    if existing is not None:
        return existing
    first_delay = int(sequence.steps[0].get("delay_days", 0)) if sequence.steps else 0
    enrollment = SequenceEnrollment(
        tenant_id=principal.tenant_id,
        sequence_id=sequence.id,
        contact_id=contact.id,
        next_send_at=datetime.now(UTC) + timedelta(days=first_delay),
        unsubscribe_token_hash=_token_hash(pysecrets.token_urlsafe(24)),
        created_by=principal.membership_id,
    )
    session.add(enrollment)
    await session.flush()
    return enrollment


def unsubscribe_token(enrollment: SequenceEnrollment) -> str:
    """Token bazada faqat xesh ko'rinishida; xat yuborilganda yangisi yaratiladi."""
    token = pysecrets.token_urlsafe(24)
    enrollment.unsubscribe_token_hash = _token_hash(token)
    return token


async def due_messages(
    session: AsyncSession, tenant_id: UUID, *, limit: int = 50
) -> list[dict[str, Any]]:
    """Yuborilishi kerak bo'lgan xatlar (worker SMTP ulagichi bilan yuboradi, keyin `advance`)."""
    now = datetime.now(UTC)
    rows = (
        await session.execute(
            select(SequenceEnrollment, EmailSequence, Contact)
            .join(EmailSequence, EmailSequence.id == SequenceEnrollment.sequence_id)
            .join(Contact, Contact.id == SequenceEnrollment.contact_id)
            .where(
                SequenceEnrollment.tenant_id == tenant_id,
                SequenceEnrollment.status == "active",
                SequenceEnrollment.next_send_at <= now,
                EmailSequence.active.is_(True),
            )
            .limit(limit)
        )
    ).all()
    messages = []
    for enrollment, sequence, contact in rows:
        if (
            not contact.consent_marketing
            or not contact.email
            or enrollment.step >= len(sequence.steps)
        ):
            enrollment.status = (
                "completed" if enrollment.step >= len(sequence.steps) else "unsubscribed"
            )
            continue
        step = sequence.steps[enrollment.step]
        lang = contact.language or "en"
        token = unsubscribe_token(enrollment)
        messages.append(
            {
                "enrollment_id": enrollment.id,
                "to": contact.email,
                "subject": localized(step.get("subject"), lang).format_map(
                    {"name": contact.full_name}
                ),
                "body": localized(step.get("body"), lang).format_map({"name": contact.full_name}),
                "token": token,
                "lang": lang,
            }
        )
    await session.flush()
    return messages


async def advance(session: AsyncSession, enrollment_id: UUID) -> None:
    enrollment = await session.get(SequenceEnrollment, enrollment_id)
    if enrollment is None:
        return
    sequence = await session.get(EmailSequence, enrollment.sequence_id)
    enrollment.step += 1
    enrollment.last_sent_at = datetime.now(UTC)
    if sequence is None or enrollment.step >= len(sequence.steps):
        enrollment.status = "completed"
        enrollment.next_send_at = None
    else:
        delay = int(sequence.steps[enrollment.step].get("delay_days", 3))
        enrollment.next_send_at = datetime.now(UTC) + timedelta(days=delay)
    await session.flush()


async def unsubscribe(token: str) -> bool:
    """Kirishsiz havola: token xeshi bo'yicha bitta yozuv — obunadan chiqadi, rozilik bekor."""
    if not token or len(token) > 100:
        return False
    digest = _token_hash(token)
    async with db_context(login_lookup=f"unsub:{digest}") as session:
        enrollment = await session.scalar(
            select(SequenceEnrollment).where(SequenceEnrollment.unsubscribe_token_hash == digest)
        )
        if enrollment is None:
            return False
        tenant_id, contact_id = enrollment.tenant_id, enrollment.contact_id
    async with db_context(tenant_id=tenant_id) as session:
        rows = (
            await session.scalars(
                select(SequenceEnrollment).where(
                    SequenceEnrollment.tenant_id == tenant_id,
                    SequenceEnrollment.contact_id == contact_id,
                )
            )
        ).all()
        for row in rows:
            row.status = "unsubscribed"
            row.next_send_at = None
        contact = await session.get(Contact, contact_id)
        if contact is not None:
            contact.consent_marketing = False
            from platform_core.models.ads import Consent

            session.add(
                Consent(
                    tenant_id=tenant_id,
                    contact_id=contact_id,
                    purpose="marketing",
                    granted=False,
                    source="unsubscribe",
                )
            )
        await audit.record(
            session,
            tenant_id=tenant_id,
            action="contact.unsubscribed",
            object_type="contact",
            object_id=contact_id,
        )
        await outbox.emit(
            session,
            tenant_id=tenant_id,
            event_type="contact.unsubscribed",
            payload={"id": str(contact_id)},
        )
    return True


def unsubscribe_footer(base_url: str, token: str, lang: str) -> str:
    return (
        "\n\n—\n"
        + translate("export.unsubscribe_footer", lang if lang in {"uz", "ru", "en"} else "en")
        + f" {base_url}/api/v1/public/unsubscribe/{token}"
    )


def deal_of(session: AsyncSession, deal_id: UUID) -> Any:
    return session.get(Deal, deal_id)
