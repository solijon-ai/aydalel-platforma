"""Tender portallari yig'uvchilari (CLAUDE.md 7.14): xarid.uzex.uz, etender.uzex.uz, xt-xarid.uz,
tender.mc.

Qoidalar: yumshoq tezlik (so'rovlar orasida kamida `delay_seconds`, sahifalar soni cheklangan),
portal shartlariga rioya (faqat ommaviy e'lonlar, kirish/CAPTCHA chetlab o'tilmaydi), har bir
portal alohida — biri ishlamasa boshqalari davom etadi.

Portal tuzilishi o'zgarishi mumkin, shuning uchun ajratish qoidalari kodda emas, manba
sozlamasida (`tender_sources.settings`): ro'yxat manzili, elementlar yo'li, maydonlar xaritasi.
Standart sozlamalar shablonda; portal javob formati tasdiqlangach yoqiladi (`active`).

So'rov turi ham sozlamada: `method` (GET/POST), POST uchun `body` (JSON), sahifalash
`page_mode` = `page` (`page_param`=1,2,3...) yoki `from_to` (`From`/`To`, 1 dan, `page_size`).
Vaqt zonasisiz sanalar `timezone` bo'yicha o'qiladi (portallar Toshkent vaqtida beradi).
"""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, tzinfo
from decimal import Decimal, InvalidOperation
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from platform_connectors import http
from platform_core.schemas.radar import AwardItem, TenderItem

PROVIDER = "tenders"


def _dig(data: Any, path: str) -> Any:
    """`a.b.0.c` ko'rinishidagi yo'l bo'yicha qiymat."""
    current = data
    for part in path.split(".") if path else []:
        if isinstance(current, list):
            try:
                current = current[int(part)]
            except (ValueError, IndexError):
                return None
        elif isinstance(current, dict):
            current = current.get(part)
        else:
            return None
    return current


def _amount(value: Any) -> Decimal | None:
    if value in (None, ""):
        return None
    try:
        return Decimal(str(value).replace(" ", "").replace(",", "."))
    except InvalidOperation:
        return None


def _zone(config: dict[str, Any]) -> tzinfo:
    """Vaqt zonasisiz sanalar uchun zona (`timezone` sozlamasi, standart UTC)."""
    name = config.get("timezone")
    if not name:
        return UTC
    try:
        return ZoneInfo(str(name))
    except (ZoneInfoNotFoundError, ValueError):
        return UTC


def _date(value: Any, fmt: str | None, zone: tzinfo = UTC) -> datetime | None:
    if not value:
        return None
    text = str(value)
    parsed: datetime | None = None
    if fmt:
        try:
            parsed = datetime.strptime(text, fmt)
        except ValueError:
            parsed = None
    if parsed is None:
        try:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=zone)


def parse_items(payload: Any, config: dict[str, Any]) -> list[TenderItem]:
    fields: dict[str, str] = config.get("fields") or {}
    date_format = config.get("date_format")
    zone = _zone(config)
    rows = _dig(payload, config.get("items_path", "")) if config.get("items_path") else payload
    items: list[TenderItem] = []
    for row in rows if isinstance(rows, list) else []:
        external_id = _dig(row, fields.get("external_id", "id"))
        title = _dig(row, fields.get("title", "title"))
        if not external_id or not title:
            continue
        ikpu = _dig(row, fields["ikpu"]) if fields.get("ikpu") else []
        url_template = config.get("url_template")
        items.append(
            TenderItem(
                external_id=str(external_id),
                title=str(title)[:500],
                lot_number=str(_dig(row, fields["lot_number"]))
                if fields.get("lot_number")
                else None,
                description=str(_dig(row, fields["description"]) or "")[:5000]
                if fields.get("description")
                else None,
                customer_name=str(_dig(row, fields["customer_name"]) or "") or None
                if fields.get("customer_name")
                else None,
                customer_inn=str(_dig(row, fields["customer_inn"]) or "") or None
                if fields.get("customer_inn")
                else None,
                region=str(_dig(row, fields["region"]) or "") or None
                if fields.get("region")
                else None,
                ikpu_codes=[str(c) for c in ikpu]
                if isinstance(ikpu, list)
                else ([str(ikpu)] if ikpu else []),
                quantity_text=str(_dig(row, fields["quantity"]) or "") or None
                if fields.get("quantity")
                else None,
                amount=_amount(_dig(row, fields.get("amount", "amount"))),
                currency=str(_dig(row, fields["currency"]) or "UZS")
                if fields.get("currency")
                else "UZS",
                published_at=_date(
                    _dig(row, fields.get("published_at", "")), date_format, zone
                ),
                deadline_at=_date(
                    _dig(row, fields.get("deadline_at", "")), date_format, zone
                ),
                url=url_template.format(id=external_id) if url_template else None,
            )
        )
    return items


def parse_awards(payload: Any, config: dict[str, Any]) -> list[AwardItem]:
    fields: dict[str, str] = config.get("award_fields") or {}
    rows = (
        _dig(payload, config.get("awards_items_path", ""))
        if config.get("awards_items_path")
        else payload
    )
    awards: list[AwardItem] = []
    for row in rows if isinstance(rows, list) else []:
        tender_id = _dig(row, fields.get("tender_external_id", "tender_id"))
        winner = _dig(row, fields.get("winner_name", "winner"))
        if not tender_id or not winner:
            continue
        awards.append(
            AwardItem(
                tender_external_id=str(tender_id),
                title=str(_dig(row, fields.get("title", "title")) or "")[:500] or str(tender_id),
                winner_name=str(winner)[:300],
                winner_inn=str(_dig(row, fields["winner_inn"]) or "") or None
                if fields.get("winner_inn")
                else None,
                amount=_amount(_dig(row, fields.get("amount", "amount"))),
                awarded_at=_date(
                    _dig(row, fields.get("awarded_at", "")),
                    config.get("date_format"),
                    _zone(config),
                ),
                participants=int(_dig(row, fields["participants"]) or 0) or None
                if fields.get("participants")
                else None,
                region=str(_dig(row, fields["region"]) or "") or None
                if fields.get("region")
                else None,
            )
        )
    return awards


async def _fetch(
    url: str,
    method: str,
    params: dict[str, Any],
    body: dict[str, Any] | None,
) -> Any:
    response = await http.request(
        PROVIDER,
        method,
        url,
        params=params or None,
        json=body if method == "POST" else None,
        headers={"Accept": "application/json"},
    )
    return http.ensure_ok(PROVIDER, response)


def _page_request(
    config: dict[str, Any], page: int, method: str
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """Sahifa raqamini so'rovga qo'yadi: query (GET) yoki JSON tanasi (POST)."""
    params: dict[str, Any] = dict(config.get("params") or {})
    body: dict[str, Any] | None = dict(config.get("body") or {}) if method == "POST" else None
    target = body if body is not None else params
    if config.get("page_mode") == "from_to":
        size = max(1, min(int(config.get("page_size", 50)), 200))
        target[config.get("from_param", "From")] = (page - 1) * size + 1
        target[config.get("to_param", "To")] = page * size
    else:
        target[config.get("page_param", "page")] = page
    return params, body


async def collect(
    base_url: str, config: dict[str, Any]
) -> tuple[list[TenderItem], list[AwardItem]]:
    """Ro'yxat sahifalarini yumshoq tezlikda oladi. Sozlanmagan manba — xato `not_configured`."""
    list_url = config.get("list_url")
    if not list_url:
        raise http.ConnectorError(PROVIDER, "not_configured")
    delay = max(float(config.get("delay_seconds", 3)), 1.0)
    pages = max(1, min(int(config.get("max_pages", 3)), 20))
    method = str(config.get("method", "GET")).upper()
    items: list[TenderItem] = []
    for page in range(1, pages + 1):
        params, body = _page_request(config, page, method)
        payload = await _fetch(base_url.rstrip("/") + list_url, method, params, body)
        batch = parse_items(payload, config)
        items.extend(batch)
        if not batch:
            break
        await asyncio.sleep(delay)
    awards: list[AwardItem] = []
    if config.get("awards_url"):
        awards_method = str(config.get("awards_method", "GET")).upper()
        payload = await _fetch(
            base_url.rstrip("/") + config["awards_url"],
            awards_method,
            dict(config.get("awards_params") or {}),
            dict(config.get("awards_body") or {}),
        )
        awards = parse_awards(payload, config)
    return items, awards
