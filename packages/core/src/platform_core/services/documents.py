"""Hujjatlar: narx taklifi (bitim pozitsiyalaridan), shartnoma; chop etiladigan ko'rinish.

Narx taklifi bitta manbadan (`QuoteDoc`) ikki ko'rinishda chiqadi: brauzerda ochiladigan HTML
(barcha matn ekranlanadi) va serverda yaratiladigan PDF (`platform_core.pdf`) — mijozga
to'g'ridan-to'g'ri yuborish uchun.
"""

from __future__ import annotations

import html
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict, NotFound
from platform_core.formatting import doc_lang, fmt_date, fmt_number
from platform_core.i18n import localized, translate
from platform_core.models import Membership, Tenant
from platform_core.models.crm import Company, Contact, Deal, Unit
from platform_core.models.finance import Contract, Invoice, Quote
from platform_core.models.sales import Offer
from platform_core.money import q2
from platform_core.rbac import Principal
from platform_core.schemas.finance import ContractIn, QuoteIn
from platform_core.services import audit, deals, finance, outbox, settings
from platform_core.timeutil import tenant_today_for

QUOTES = resources.register(
    resources.ResourceSpec(
        key="quotes",
        object_type="quote",
        model=Quote,
        fields=QuoteIn,
        read="deals.read",
        manage="deals.manage",
        tag="deals",
        search=("number",),
        filters=("deal_id", "contact_id", "status", "currency"),
        ranges=("created_at", "valid_until"),
        readonly={
            "number": str,
            "deal_id": UUID,
            "contact_id": UUID,
            "currency": str,
            "items": list[dict[str, Any]],
            "gross_amount": Decimal,
            "discount_amount": Decimal,
            "total": Decimal,
            "offer_codes": list[str],
            "lang": str,
            "sent_at": datetime,
        },
        creatable=False,
    )
)


async def _contract_defaults(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Contract | None
) -> dict[str, Any]:
    if existing is None:
        deal = await deals.load_deal(session, principal, data["deal_id"])
        data["amount"] = data.get("amount") or deal.amount
        data["currency"] = data.get("currency") or deal.currency
        data["number"] = await finance.next_number(session, principal.tenant_id, "contract", "CT")
    return data


CONTRACTS = resources.register(
    resources.ResourceSpec(
        key="contracts",
        object_type="contract",
        model=Contract,
        fields=ContractIn,
        read="deals.read",
        manage="deals.manage",
        tag="deals",
        search=("number",),
        filters=("deal_id", "status"),
        ranges=("signed_on",),
        readonly={"number": str},
        immutable=("deal_id",),
        before_save=_contract_defaults,
    )
)


async def create_quote(
    session: AsyncSession,
    principal: Principal,
    *,
    deal_id: UUID,
    valid_days: int,
    lang: str,
    offer_codes: list[str],
    note: str | None,
) -> Quote:
    """Bitim pozitsiyalaridan narx taklifi (nusxa: keyin narx o'zgarsa ham taklif o'zgarmaydi)."""
    deal = await deals.load_deal(session, principal, deal_id, manage=True)
    items = await deals.list_items(session, principal, deal.id)
    if not items:
        raise Conflict("documents.no_items")
    today = await tenant_today_for(session, principal.tenant_id)
    quote = Quote(
        tenant_id=principal.tenant_id,
        number=await finance.next_number(session, principal.tenant_id, "quote", "QT"),
        deal_id=deal.id,
        contact_id=deal.contact_id,
        currency=deal.currency,
        items=[
            {
                "description": i.description or "",
                "quantity": str(i.quantity),
                "unit": i.unit_code,
                "unit_price": str(i.unit_price),
                "discount": str(i.discount_amount),
                "total": str(i.total),
            }
            for i in items
        ],
        gross_amount=deal.gross_amount,
        discount_amount=deal.discount_amount,
        total=deal.amount,
        valid_until=today + timedelta(days=valid_days),
        offer_codes=offer_codes or deal.offer_codes,
        lang=lang,
        note=note,
        created_by=principal.membership_id,
    )
    session.add(quote)
    if offer_codes:
        deal.offer_codes = sorted(set(deal.offer_codes) | set(offer_codes))
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="quote.created",
        object_type="quote",
        object_id=quote.id,
        new={"deal_id": str(deal.id), "total": str(quote.total), "number": quote.number},
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type="quote.created",
        payload={"id": str(quote.id), "deal_id": str(deal.id), "owner_id": str(deal.owner_id)},
    )
    return quote


def _e(value: Any) -> str:
    return html.escape("" if value is None else str(value))


def _site_contacts(site: dict[str, Any], lang: str) -> list[str]:
    """Kompaniya aloqa ma'lumotlari — sayt sozlamalaridan (`settings.site`), bitta manba."""
    raw_phones = site.get("phones") or site.get("phone") or []
    phones = [raw_phones] if isinstance(raw_phones, str) else list(raw_phones)
    address = site.get("address")
    if isinstance(address, dict):
        address = localized(address, lang)
    lines = [str(p) for p in phones if p]
    lines += [str(v) for v in (site.get("email"), address) if v]
    return lines


_QUOTE_CSS = """
*{box-sizing:border-box}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;margin:0;color:#16181d;
background:#eef0f3;font-size:13px;line-height:1.45}
.sheet{max-width:820px;margin:24px auto;background:#fff;padding:40px 44px;border-radius:6px;
box-shadow:0 2px 18px rgba(16,24,40,.12)}
.head{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;
border-bottom:3px solid #16181d;padding-bottom:18px}
.brand{font-size:22px;font-weight:700;letter-spacing:-.01em}
.contacts{text-align:right;color:#4b5563;font-size:12px}
h1{font-size:19px;margin:26px 0 4px;font-weight:650}
.num{color:#6b7280;font-weight:500}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:14px 28px;margin:18px 0 6px}
.meta dt{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#6b7280;margin:0}
.meta dd{margin:2px 0 0;font-weight:550}
.meta small{display:block;font-weight:400;color:#4b5563}
table{border-collapse:collapse;width:100%;margin-top:18px;font-variant-numeric:tabular-nums}
th{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#6b7280;text-align:left;
border-bottom:1px solid #16181d;padding:8px 8px}
td{border-bottom:1px solid #e5e7eb;padding:9px 8px;vertical-align:top}
.r{text-align:right;white-space:nowrap}
.totals{margin:14px 0 0 auto;width:300px;font-variant-numeric:tabular-nums}
.totals div{display:flex;justify-content:space-between;padding:4px 8px;color:#4b5563}
.totals .grand{border-top:2px solid #16181d;margin-top:6px;padding-top:9px;color:#16181d;
font-size:16px;font-weight:700}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#6b7280;margin:28px 0 8px}
.offers{margin:0;padding:0;list-style:none}
.offers li{padding:8px 12px;border-left:3px solid #16181d;background:#f6f7f9;margin-bottom:6px}
.offers b{display:block}
.note{white-space:pre-wrap}
.foot{margin-top:34px;padding-top:12px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:11.5px;
display:flex;justify-content:space-between;gap:16px}
.print{position:fixed;top:14px;right:14px;font:inherit;font-weight:600;padding:9px 16px;border:0;
border-radius:6px;background:#16181d;color:#fff;cursor:pointer}
@page{size:A4;margin:14mm}
@media print{body{background:#fff}.sheet{margin:0;padding:0;box-shadow:none;max-width:none}
.print{display:none}tr,.offers li{break-inside:avoid}}
"""


@dataclass(frozen=True, slots=True)
class QuoteLine:
    n: int
    description: str
    quantity: str
    price: str
    discount: str
    total: str


@dataclass(frozen=True, slots=True)
class QuoteDoc:
    """Narx taklifining tayyor (formatlangan, tarjima qilingan) ko'rinishi — HTML va PDF uchun bitta manba."""

    lang: str
    number: str
    company: str
    contacts: list[str]
    client: str
    client_lines: list[str]
    manager: str
    date: str
    valid_until: str
    currency: str
    lines: list[QuoteLine]
    subtotal: str
    discount: str | None
    total: str
    offers: list[tuple[str, str]]
    note: str
    validity: str
    labels: dict[str, str]


_DOC_LABELS = (
    "quote",
    "print",
    "date",
    "valid_until",
    "client",
    "item",
    "quantity",
    "price",
    "discount",
    "total",
    "grand_total",
    "offers",
    "manager",
    "subtotal",
    "note",
)


async def load_quote_doc(session: AsyncSession, principal: Principal, quote_id: UUID) -> QuoteDoc:
    """Mijozga yuboriladigan narx taklifi: kompaniya aloqasi, menejer, shartlar, tildagi format."""
    quote: Quote = await resources.load(session, principal, QUOTES, quote_id)
    return await build_quote_doc(session, quote)


async def build_quote_doc(session: AsyncSession, quote: Quote) -> QuoteDoc:
    """Yuklangan (ruxsati tekshirilgan) taklifdan hujjat ko'rinishi. Mijozlar boti ham ishlatadi:
    u yerda taklif mijozning o'z bitimlariga tegishliligi oldin tekshiriladi."""
    tenant_id = quote.tenant_id
    tenant = await session.get(Tenant, tenant_id)
    contact = await session.get(Contact, quote.contact_id) if quote.contact_id else None
    company = (
        await session.get(Company, contact.company_id) if contact and contact.company_id else None
    )
    deal = await session.get(Deal, quote.deal_id)
    manager = await session.get(Membership, deal.owner_id) if deal and deal.owner_id else None
    lang = doc_lang(quote.lang)
    site = (await settings.get_settings_for(session, tenant_id)).get("site") or {}

    unit_codes = {str(i["unit"]) for i in quote.items if i.get("unit")}
    units: dict[str, str] = {}
    if unit_codes:
        for unit in await session.scalars(
            select(Unit).where(
                Unit.tenant_id == tenant_id, Unit.code.in_(unit_codes), Unit.deleted_at.is_(None)
            )
        ):
            units[unit.code] = localized(unit.name, quote.lang) or unit.code
    offers_by_code: dict[str, Offer] = {}
    if quote.offer_codes:
        for offer in await session.scalars(
            select(Offer).where(
                Offer.tenant_id == tenant_id,
                Offer.code.in_(quote.offer_codes),
                Offer.deleted_at.is_(None),
            )
        ):
            offers_by_code[offer.code] = offer

    def money(value: Any) -> str:
        return fmt_number(value, lang)

    lines = [
        QuoteLine(
            n=n,
            description=str(i.get("description") or ""),
            quantity=(
                f"{fmt_number(i.get('quantity'), lang, None)} "
                f"{units.get(str(i.get('unit')), i.get('unit') or '')}"
            ).strip(),
            price=money(i.get("unit_price")),
            discount=money(i.get("discount")),
            total=money(i.get("total")),
        )
        for n, i in enumerate(quote.items, start=1)
    ]
    offers: list[tuple[str, str]] = []
    for code in quote.offer_codes:
        found = offers_by_code.get(code)
        offers.append(
            (
                (localized(found.title, quote.lang) if found else code) or code,
                (localized(found.description, quote.lang) if found else "") or "",
            )
        )
    return QuoteDoc(
        lang=lang,
        number=quote.number,
        company=tenant.name if tenant else "",
        contacts=_site_contacts(site, quote.lang),
        client=contact.full_name if contact else "—",
        client_lines=[
            str(v)
            for v in (company.name if company else None, contact.phone if contact else None)
            if v
        ],
        manager=manager.display_name if manager else "—",
        date=fmt_date(quote.created_at.date()),
        valid_until=fmt_date(quote.valid_until),
        currency=quote.currency,
        lines=lines,
        subtotal=money(quote.gross_amount),
        discount=money(quote.discount_amount) if quote.discount_amount else None,
        total=money(quote.total),
        offers=offers,
        note=quote.note or "",
        validity=(
            translate("doc.validity_note", lang, {"date": fmt_date(quote.valid_until)})
            if quote.valid_until
            else ""
        ),
        labels={key: translate(f"doc.{key}", lang) for key in _DOC_LABELS},
    )


def quote_html(doc: QuoteDoc) -> str:
    t = {key: _e(value) for key, value in doc.labels.items()}
    rows = "".join(
        f"<tr><td>{line.n}</td><td>{_e(line.description)}</td>"
        f"<td class=r>{_e(line.quantity)}</td>"
        f"<td class=r>{_e(line.price)}</td>"
        f"<td class=r>{_e(line.discount)}</td>"
        f"<td class=r>{_e(line.total)}</td></tr>"
        for line in doc.lines
    )
    offer_items = [f"<li><b>{_e(title)}</b>{_e(text)}</li>" for title, text in doc.offers]
    currency = _e(doc.currency)
    company_name = _e(doc.company)
    contacts = "<br>".join(_e(line) for line in doc.contacts)
    client_lines = "".join(f"<small>{_e(v)}</small>" for v in doc.client_lines)
    discount_row = (
        f"<div><span>{t['discount']}</span><span>−{_e(doc.discount)} {currency}</span></div>"
        if doc.discount
        else ""
    )
    offers_block = (
        f"<h2>{t['offers']}</h2><ul class=offers>{''.join(offer_items)}</ul>" if offer_items else ""
    )
    note_block = f"<h2>{t['note']}</h2><p class=note>{_e(doc.note)}</p>" if doc.note else ""
    return f"""<!doctype html><html lang="{doc.lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{_e(doc.number)} — {company_name}</title>
<style>{_QUOTE_CSS}</style></head><body>
<button class="print" onclick="print()">{t["print"]} / PDF</button>
<main class="sheet">
<header class="head"><div class="brand">{company_name}</div>
<div class="contacts">{contacts}</div></header>
<h1>{t["quote"]} <span class="num">№ {_e(doc.number)}</span></h1>
<dl class="meta">
<div><dt>{t["client"]}</dt><dd>{_e(doc.client)}{client_lines}</dd></div>
<div><dt>{t["manager"]}</dt><dd>{_e(doc.manager)}</dd></div>
<div><dt>{t["date"]}</dt><dd>{_e(doc.date)}</dd></div>
<div><dt>{t["valid_until"]}</dt><dd>{_e(doc.valid_until) or "—"}</dd></div>
</dl>
<table><thead><tr><th>#</th><th>{t["item"]}</th><th class=r>{t["quantity"]}</th>
<th class=r>{t["price"]}, {currency}</th><th class=r>{t["discount"]}</th>
<th class=r>{t["total"]}, {currency}</th></tr></thead><tbody>{rows}</tbody></table>
<div class="totals">
<div><span>{t["subtotal"]}</span><span>{_e(doc.subtotal)} {currency}</span></div>
{discount_row}
<div class="grand"><span>{t["grand_total"]}</span><span>{_e(doc.total)} {currency}</span></div>
</div>
{offers_block}
{note_block}
<footer class="foot"><span>{company_name}</span><span>{_e(doc.validity)}</span></footer>
</main></body></html>"""


async def render_quote(session: AsyncSession, principal: Principal, quote_id: UUID) -> str:
    """Chop etiladigan HTML ko'rinish (brauzerda ochiladi)."""
    return quote_html(await load_quote_doc(session, principal, quote_id))


async def render_quote_pdf(
    session: AsyncSession, principal: Principal, quote_id: UUID
) -> tuple[str, bytes]:
    """Serverda yaratilgan PDF: (fayl nomi, tarkib). Mijozga to'g'ridan-to'g'ri yuboriladi."""
    from platform_core import pdf

    doc = await load_quote_doc(session, principal, quote_id)
    safe = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in doc.number).strip("-")
    return f"quote-{safe or 'doc'}.pdf", pdf.quote_pdf(doc)


async def mark_quote_sent(session: AsyncSession, principal: Principal, quote_id: UUID) -> Quote:
    quote: Quote = await resources.load(
        session, principal, QUOTES, quote_id, permission=QUOTES.manage, for_update=True
    )
    if quote.status not in {"draft", "sent"}:
        raise Conflict("documents.quote_closed")
    quote.status, quote.sent_at = "sent", datetime.now(UTC)
    await session.flush()
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type="quote.sent",
        payload={"id": str(quote.id), "deal_id": str(quote.deal_id)},
    )
    return quote


async def invoice_for_number(session: AsyncSession, tenant_id: UUID, number: str) -> Invoice:
    invoice = await session.scalar(
        select(Invoice).where(
            Invoice.tenant_id == tenant_id, Invoice.number == number, Invoice.deleted_at.is_(None)
        )
    )
    if invoice is None:
        raise NotFound()
    return invoice


def remaining(invoice: Invoice) -> Decimal:
    return q2(invoice.amount - invoice.paid_amount)
