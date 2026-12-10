"""Paneldagi umumiy qidiruv (Ctrl+K): mijozlar, bitimlar, tenderlar.

Har bir guruh o'z ro'yxat endpointi bilan bir xil yo'ldan o'qiladi (`resources.list_items`):
ruxsat doirasi (`own` / `team` / `all`), RLS va soft delete xuddi ro'yxatdagidek ishlaydi.
Ruxsati (yoki moduli) bo'lmagan guruh jimgina bo'sh qaytadi — boshqa guruhlar ishlayveradi.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.phones import try_normalize_phone
from platform_core.rbac import Principal
from platform_core.services import contacts, deals, radar, settings

MIN_QUERY_LENGTH = 2
MAX_QUERY_LENGTH = 100
DEFAULT_GROUP_LIMIT = 5
MAX_GROUP_LIMIT = 10

# Ruxsatlardan biri bo'lsa qidiruv ochiq (har bir guruh o'z ruxsatini alohida tekshiradi).
SEARCH_PERMISSIONS = ("crm.read", "deals.read", "radar.read")

_PHONE_LIKE = re.compile(r"^\+?[\d\s()\-.]+$")
_NON_DIGITS = re.compile(r"\D+")


@dataclass
class SearchResult:
    contacts: list[dict[str, Any]] = field(default_factory=list)
    deals: list[dict[str, Any]] = field(default_factory=list)
    tenders: list[dict[str, Any]] = field(default_factory=list)


def can_search(principal: Principal) -> bool:
    return any(principal.scope_of(p) is not None for p in SEARCH_PERMISSIONS)


def phone_query(text: str, country_code: str = "998") -> str | None:
    """Telefonga o'xshash so'rov → bazadagi E.164 bilan solishtiriladigan raqamlar.

    "90 123-45-67" → "998901234567" (to'liq raqam — tenant kodi bilan); "90 123" → "90123"
    (qismi — raqamlarning o'zi). Matn bo'lsa (ism) — None.
    """
    clean = text.strip()
    if not _PHONE_LIKE.match(clean):
        return None
    digits = _NON_DIGITS.sub("", clean)
    if len(digits) < 3:
        return None
    full = try_normalize_phone(clean, country_code)
    return full.lstrip("+") if full else digits


async def search(
    session: AsyncSession, principal: Principal, q: str, *, limit: int = DEFAULT_GROUP_LIMIT
) -> SearchResult:
    text = q.strip()
    result = SearchResult()
    if len(text) < MIN_QUERY_LENGTH:
        return result
    limit = max(1, min(limit, MAX_GROUP_LIMIT))

    if principal.scope_of(contacts.CONTACTS.read) is not None:
        code = str(await settings.get_value(session, principal.tenant_id, "phone_country_code"))
        items, _ = await resources.list_items(
            session, principal, contacts.CONTACTS, q=phone_query(text, code) or text, limit=limit
        )
        result.contacts = [
            _hit(i["id"], i.get("full_name") or i.get("phone") or "—", i.get("phone"))
            for i in items
        ]

    if principal.scope_of(deals.DEALS.read) is not None:
        items, _ = await resources.list_items(session, principal, deals.DEALS, q=text, limit=limit)
        result.deals = [
            _hit(
                i["id"],
                i.get("title") or "—",
                i.get("contact_name"),
                amount=i.get("amount"),
                currency=i.get("currency"),
            )
            for i in items
        ]

    if principal.scope_of(radar.TENDERS.read) is not None:
        items, _ = await resources.list_items(
            session, principal, radar.TENDERS, q=text, limit=limit
        )
        result.tenders = [
            _hit(
                i["id"],
                i.get("title") or "—",
                i.get("customer_name"),
                amount=i.get("amount"),
                currency=i.get("currency"),
            )
            for i in items
        ]
    return result


def _hit(
    id_: UUID,
    title: str,
    subtitle: str | None,
    *,
    amount: Decimal | None = None,
    currency: str | None = None,
) -> dict[str, Any]:
    return {
        "id": id_,
        "title": title,
        "subtitle": subtitle,
        "amount": amount,
        "currency": currency,
    }
