"""Hujjatlar: narx taklifi (bitim pozitsiyalaridan), shartnoma; chop etiladigan ko'rinish.

Hujjat HTML ko'rinishida yaratiladi (barcha matn ekranlanadi) va brauzerda PDF sifatida
saqlanadi/chop etiladi. Server tomonda PDF shrift va kirill/xitoy yozuvlari bilan alohida
qadamda qo'shiladi (ADR 0002).
"""

from __future__ import annotations

import html
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict, NotFound
from platform_core.i18n import translate
from platform_core.models import Tenant
from platform_core.models.crm import Contact
from platform_core.models.finance import Contract, Invoice, Quote
from platform_core.money import q2
from platform_core.rbac import Principal
from platform_core.schemas.finance import ContractIn, QuoteIn
from platform_core.services import audit, deals, finance, outbox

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
        valid_until=date.today() + timedelta(days=valid_days),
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


async def render_quote(session: AsyncSession, principal: Principal, quote_id: UUID) -> str:
    quote: Quote = await resources.load(session, principal, QUOTES, quote_id)
    tenant = await session.get(Tenant, principal.tenant_id)
    contact = await session.get(Contact, quote.contact_id) if quote.contact_id else None
    lang = quote.lang if quote.lang in {"uz", "ru", "en"} else "uz"

    def t(key: str) -> str:
        return _e(translate(f"doc.{key}", lang))

    rows = "".join(
        f"<tr><td>{n}</td><td>{_e(i['description'])}</td><td class=r>{_e(i['quantity'])} "
        f"{_e(i['unit'])}</td><td class=r>{_e(i['unit_price'])}</td><td class=r>{_e(i['discount'])}"
        f"</td><td class=r>{_e(i['total'])}</td></tr>"
        for n, i in enumerate(quote.items, start=1)
    )
    offers = "".join(f"<li>{_e(code)}</li>" for code in quote.offer_codes)
    return f"""<!doctype html><html lang="{lang}"><head><meta charset="utf-8">
<title>{_e(quote.number)}</title>
<style>
body{{font-family:system-ui,sans-serif;margin:32px;color:#111}}h1{{font-size:20px}}
table{{border-collapse:collapse;width:100%;margin-top:16px}}td,th{{border:1px solid #ccc;padding:6px}}
.r{{text-align:right}}.muted{{color:#555}}@media print{{button{{display:none}}}}
</style></head><body>
<button onclick="print()">PDF / {t("print")}</button>
<h1>{t("quote")} № {_e(quote.number)}</h1>
<p><b>{_e(tenant.name if tenant else "")}</b></p>
<p class=muted>{t("date")}: {_e(quote.created_at.date())} · {t("valid_until")}: {_e(quote.valid_until)}</p>
<p>{t("client")}: {_e(contact.full_name if contact else "")}</p>
<table><thead><tr><th>#</th><th>{t("item")}</th><th>{t("quantity")}</th><th>{t("price")}</th>
<th>{t("discount")}</th><th>{t("total")}</th></tr></thead><tbody>{rows}</tbody>
<tfoot><tr><td colspan=5 class=r><b>{t("grand_total")}</b></td>
<td class=r><b>{_e(quote.total)} {_e(quote.currency)}</b></td></tr></tfoot></table>
{f"<h3>{t('offers')}</h3><ul>{offers}</ul>" if offers else ""}
{f"<p>{_e(quote.note)}</p>" if quote.note else ""}
</body></html>"""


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
