"""Tender portallari yig'uvchilari (CLAUDE.md 7.14): xarid.uzex.uz, etender.uzex.uz, xt-xarid.uz,
tender.mc, cooperation.uz.

Qoidalar: yumshoq tezlik (so'rovlar orasida kamida `delay_seconds`, sahifalar soni cheklangan),
portal shartlariga rioya (faqat ommaviy e'lonlar, kirish/CAPTCHA chetlab o'tilmaydi), har bir
portal alohida — biri ishlamasa boshqalari davom etadi.

Portal tuzilishi o'zgarishi mumkin, shuning uchun ajratish qoidalari kodda emas, manba
sozlamasida (`tender_sources.settings`): ro'yxat manzili, elementlar yo'li, maydonlar xaritasi.
Standart sozlamalar shablonda; portal javob formati tasdiqlangach yoqiladi (`active`).

So'rov turi ham sozlamada: `method` (GET/POST), POST uchun `body` (JSON), sahifalash
`page_mode` = `page` (`page_param`=1,2,3...) yoki `from_to` (`From`/`To`, 1 dan, `page_size`).
Vaqt zonasisiz sanalar `timezone` bo'yicha o'qiladi (portallar Toshkent vaqtida beradi).

Bitta portalda bir nechta ro'yxat bo'lsa (`lists`: tender, tanlash, auksion, xarid rejalari),
har biri umumiy sozlama ustiga o'z qiymatlarini yozadi; `key` — lot ID'siga qo'shiladigan belgi
(ro'yxatlar ID'lari takrorlanmasin). Ro'yxat juda katta bo'lsa `search_param` — lotlar portalning
o'z qidiruvi orqali, tenant tender filtrlari kalit so'zlari bilan olinadi. Bir ro'yxat manzili
o'zgargan bo'lsa qolganlari baribir olinadi; portal javob bermasa qolganlariga urinilmaydi.

Portal chet el IP'larini yopgan bo'lsa (cooperation.uz) manbada `via_proxy: true` — so'rovlar
`TENDER_PROXY_URL`dagi O'zbekistondagi oraliq server orqali ketadi (berilmagan bo'lsa — to'g'ridan-
to'g'ri). TLS portalgacha uzilmaydi: oraliq server so'rov mazmunini ko'rmaydi.

Maydon yo'li: `a.b.0.c`; `a.*.b` — hamma elementdan ro'yxat; `x|y` — birinchi to'lgani.

Matn maydonlaridagi turkcha harflar ("Yöl bordyurı" — buyurtmachi turk klaviaturasida yozgan)
o'zbek lotin harflariga almashtiriladi (`fix_uz_latin`); o'chirish: `fix_latin: false`.
Bir sahifa olinmasa, oldingi sahifalardagi lotlar yo'qolmaydi (`PartialCollect`).
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, tzinfo
from decimal import Decimal, InvalidOperation
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from platform_connectors import http
from platform_core.schemas.radar import AwardItem, TenderItem
from platform_core.textlang import fix_uz_latin

PROVIDER = "tenders"
DEFAULT_TIMEOUT = 30.0
# Bitta yig'ishda qidiriladigan kalit so'zlar soni (portalga yuklama chegarasi)
MAX_SEARCH_TERMS = 20
MIN_SEARCH_TERM = 4
# Baza ustuni NUMERIC(18,2): buyurtmachi xato kiritgan ulkan summa butun yig'ishni to'xtatmasin
MAX_AMOUNT = Decimal(10) ** 15


class PartialCollect(http.ConnectorError):
    """Yig'ish yarmida to'xtadi: shu paytgacha olingan lotlar saqlanadi, xato ham yoziladi."""

    def __init__(
        self, error: http.ConnectorError, items: list[TenderItem], awards: list[AwardItem]
    ) -> None:
        super().__init__(error.provider, error.code, error.status, error.detail)
        self.items = items
        self.awards = awards


def _dig(data: Any, path: str) -> Any:
    """`a.b.0.c` ko'rinishidagi yo'l bo'yicha qiymat; `*` — ro'yxatning hamma elementi."""
    current = data
    parts = path.split(".") if path else []
    for index, part in enumerate(parts):
        if isinstance(current, list):
            if part == "*":
                rest = ".".join(parts[index + 1 :])
                values = [_dig(item, rest) for item in current]
                return [v for v in values if v not in (None, "")]
            try:
                current = current[int(part)]
            except (ValueError, IndexError):
                return None
        elif isinstance(current, dict):
            current = current.get(part)
        else:
            return None
    return current


def _pick(row: Any, path: str | None) -> Any:
    """Muqobil yo'llar (`name.uz|name.ru|name`) dan birinchi to'lgan qiymat."""
    for option in path.split("|") if path else []:
        value = _dig(row, option)
        if value not in (None, "", [], {}) and not isinstance(value, dict):
            return value
    return None


def _amount(value: Any) -> Decimal | None:
    if value in (None, ""):
        return None
    try:
        amount = Decimal(str(value).replace(" ", "").replace(",", "."))
    except InvalidOperation:
        return None
    return amount if amount.is_finite() and abs(amount) < MAX_AMOUNT else None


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


def _text_fixer(config: dict[str, Any]) -> Callable[[str], str]:
    if config.get("fix_latin", True) is False:
        return lambda value: value
    return fix_uz_latin


def _str(row: Any, path: str | None, fix: Callable[[str], str]) -> str | None:
    """Ixtiyoriy matn maydoni: bo'sh bo'lsa None. Ortiqcha (va uzilmas) bo'shliqlar olinadi."""
    value = _pick(row, path)
    if isinstance(value, list):
        value = ", ".join(str(v) for v in value)
    return fix(" ".join(str(value).split())) or None if value is not None else None


def _codes(value: Any) -> list[str]:
    """Tovar kodlari (IKPU yoki portalning tasniflagich kodi): takrorsiz, tartibi bilan."""
    if value in (None, ""):
        return []
    return list(dict.fromkeys(str(v) for v in (value if isinstance(value, list) else [value])))


def _number(value: Decimal) -> str:
    """7160.0 → "7 160": tavsifda o'qish uchun."""
    return f"{value.normalize():,f}".replace(",", " ")


def _unit(item: Any, config: dict[str, Any] | None) -> str:
    """O'lchov birligi mahsulot xususiyatlari ro'yxatida bo'lsa (`path`, `key`, `equals`, `value`)."""
    if not config:
        return ""
    for prop in _dig(item, config["path"]) or []:
        if _dig(prop, config["key"]) == config["equals"]:
            unit = str(_dig(prop, config["value"]) or "")
            return unit.replace("^2", "²").replace("^3", "³")
    return ""


@dataclass(slots=True)
class _Lines:
    """Lotdagi mahsulotlar: umumiy summa, hajm va o'qiladigan tavsif."""

    amount: Decimal | None = None
    quantity: str | None = None
    text: str | None = None


def _lines(row: Any, config: dict[str, Any] | None, fix: Callable[[str], str]) -> _Lines:
    """`line_items` sozlamasi: mahsulotlar ro'yxatidan summa (miqdor × narx) va hajm.

    Bitta mahsulotda ham miqdor yoki narx kiritilmagan bo'lsa summa noma'lum (None) — taxmin yo'q.
    `max_total` dan oshgan summa ham noma'lum: tashkilot raqamni xato kiritgan (tavsifda qoladi).
    """
    if not config:
        return _Lines()
    total: Decimal | None = Decimal(0)
    volumes: list[str] = []
    texts: list[str] = []
    for item in _dig(row, config["path"]) or []:
        quantity = _amount(_pick(item, config.get("quantity")))
        price = _amount(_pick(item, config.get("price")))
        unit = _unit(item, config.get("unit"))
        name = _str(item, config.get("name"), fix) or ""
        volume = f"{_number(quantity)} {unit}".strip() if quantity else ""
        if volume:
            volumes.append(volume)
        cost = f"{_number(price)} {config.get('currency', 'UZS')}" if price else ""
        if cost and not volume and unit:
            cost = f"{cost} / {unit}"
        texts.append(" — ".join(p for p in (name, " × ".join(v for v in (volume, cost) if v)) if p))
        total = total + quantity * price if total is not None and quantity and price else None
    ceiling = min(_amount(config.get("max_total")) or MAX_AMOUNT, MAX_AMOUNT)
    return _Lines(
        amount=total if total and total < ceiling else None,
        quantity=", ".join(volumes)[:200] or None,
        text="\n".join(t for t in texts if t) or None,
    )


def _period_end(row: Any, config: dict[str, Any] | None, zone: tzinfo) -> datetime | None:
    """Aniq sana o'rniga oy berilgan bo'lsa (xarid rejasi: yil + oy) — shu oyning oxiri."""
    if not config:
        return None
    try:
        year = int(_dig(row, config["year"]))
        month = int(_dig(row, config["month"]) or 12)
        start = datetime(year + month // 12, month % 12 + 1, 1, tzinfo=zone)
    except (TypeError, ValueError, KeyError, OverflowError):
        return None
    return start - timedelta(seconds=1)


def _rows(payload: Any, config: dict[str, Any]) -> list[Any]:
    rows = _dig(payload, config["items_path"]) if config.get("items_path") else payload
    return rows if isinstance(rows, list) else []


def parse_items(payload: Any, config: dict[str, Any]) -> list[TenderItem]:
    fields: dict[str, str] = config.get("fields") or {}
    fix = _text_fixer(config)
    date_format = config.get("date_format")
    zone = _zone(config)
    key = f"{config['key']}:" if config.get("key") else ""
    prefix = config.get("title_prefix") or ""
    url_template = config.get("url_template")
    items: list[TenderItem] = []
    for row in _rows(payload, config):
        external_id = _pick(row, fields.get("external_id", "id"))
        title = _str(row, fields.get("title", "title"), fix)
        if not external_id or not title:
            continue
        lines = _lines(row, config.get("line_items"), fix)
        description = _pick(row, fields.get("description"))
        amount = _pick(row, fields.get("amount", "amount"))
        items.append(
            TenderItem(
                external_id=f"{key}{external_id}",
                title=f"{prefix}{title}"[:500],
                lot_number=_str(row, fields.get("lot_number"), str),
                description=(fix(str(description)) if description else lines.text or "")[:5000]
                or None,
                customer_name=_str(row, fields.get("customer_name"), fix),
                customer_inn=_str(row, fields.get("customer_inn"), str),
                region=_str(row, fields.get("region"), fix),
                ikpu_codes=_codes(_pick(row, fields.get("ikpu"))),
                quantity_text=_str(row, fields.get("quantity"), str) or lines.quantity,
                amount=_amount(amount) if amount is not None else lines.amount,
                currency=_str(row, fields.get("currency"), str) or "UZS",
                published_at=_date(_dig(row, fields.get("published_at", "")), date_format, zone),
                deadline_at=_date(_dig(row, fields.get("deadline_at", "")), date_format, zone)
                or _period_end(row, config.get("deadline_period"), zone),
                url=url_template.format(id=external_id) if url_template else None,
            )
        )
    return items


def parse_awards(payload: Any, config: dict[str, Any]) -> list[AwardItem]:
    fields: dict[str, str] = config.get("award_fields") or {}
    fix = _text_fixer(config)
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
        lot_number = (
            str(_dig(row, fields["lot_number"]) or "") or None if fields.get("lot_number") else None
        )
        title = _str(row, fields.get("title", "title"), fix)
        awards.append(
            AwardItem(
                tender_external_id=str(tender_id),
                # Lot nomi bo'lmasa — lot raqami (u ham bo'lmasa — portal ID)
                title=(title or lot_number or str(tender_id))[:500],
                lot_number=lot_number,
                winner_name=fix(str(winner))[:300],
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
                region=_str(row, fields.get("region"), fix),
            )
        )
    return awards


async def _fetch(
    url: str,
    method: str,
    params: dict[str, Any],
    body: dict[str, Any] | None,
    timeout: float = DEFAULT_TIMEOUT,  # noqa: ASYNC109 - httpx vaqt chegarasi
    proxy: str | None = None,
) -> Any:
    # Manzil kompaniya sozlamasidan keladi: ichki tarmoqqa so'rov yuborilmasin (SSRF)
    await http.assert_public_url(PROVIDER, url)
    response = await http.request(
        PROVIDER,
        method,
        url,
        params=params or None,
        json=body if method == "POST" else None,
        headers={"Accept": "application/json"},
        timeout=timeout,
        proxy=proxy,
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


def _search_terms(terms: Sequence[str], config: dict[str, Any]) -> list[str]:
    """Portal qidiruviga beriladigan so'zlar: takrorsiz, juda qisqalarisiz, soni cheklangan."""
    limit = max(1, min(int(config.get("max_terms", MAX_SEARCH_TERMS)), MAX_SEARCH_TERMS))
    unique = dict.fromkeys(" ".join(term.lower().split()) for term in terms)
    return [term for term in unique if len(term) >= MIN_SEARCH_TERM][:limit]


async def _batches(
    base_url: str, config: dict[str, Any], terms: Sequence[str], proxy: str | None
) -> AsyncIterator[list[TenderItem]]:
    """Bitta ro'yxat: sahifama-sahifa (qidiruvli bo'lsa — har kalit so'z bo'yicha)."""
    delay = max(float(config.get("delay_seconds", 3)), 1.0)
    pages = max(1, min(int(config.get("max_pages", 3)), 20))
    timeout = max(5.0, min(float(config.get("timeout_seconds", DEFAULT_TIMEOUT)), 120.0))
    method = str(config.get("method", "GET")).upper()
    url = base_url.rstrip("/") + config["list_url"]
    search = config.get("search_param")
    target = "body" if method == "POST" else "params"
    queries = [{search: term} for term in _search_terms(terms, config)] if search else [{}]
    for query in queries:
        variant = {**config, target: {**(config.get(target) or {}), **query}}
        for page in range(1, pages + 1):
            params, body = _page_request(variant, page, method)
            payload = await _fetch(url, method, params, body, timeout, proxy)
            batch = parse_items(payload, variant)
            if not batch and _rows(payload, variant):
                # Qatorlar bor, lekin birortasi ham o'qilmadi: portal formati o'zgargan.
                # Jimgina "lot yo'q" bo'lib ko'rinmasin.
                raise http.ConnectorError(PROVIDER, "unexpected_format", 200)
            yield batch
            await asyncio.sleep(delay)
            if not batch:
                break


def _portal_down(error: http.ConnectorError) -> bool:
    """Portal javob bermayapti yoki sekinlashishni so'rayapti: qolgan ro'yxatlarga urinilmaydi."""
    return error.status is None or error.status in http.RETRY_STATUSES


async def collect(
    base_url: str,
    config: dict[str, Any],
    terms: Sequence[str] = (),
    proxy: str | None = None,
) -> tuple[list[TenderItem], list[AwardItem]]:
    """Ro'yxat sahifalarini yumshoq tezlikda oladi. Sozlanmagan manba — xato `not_configured`.

    `terms` — tenant tender filtrlari kalit so'zlari (`search_param`li ro'yxatlar uchun).
    `proxy` — oraliq server; faqat sozlamasida `via_proxy: true` bo'lgan manba ishlatadi.

    Hech narsa olinmasa — `ConnectorError`. Keyingi sahifa, boshqa ro'yxat yoki g'oliblar
    olinmasa — `PartialCollect` (olingan lotlar ichida): ular yo'qolmaydi, xato ham yoziladi.
    """
    shared = {k: v for k, v in config.items() if k != "lists"}
    lists = [{**shared, **entry} for entry in config.get("lists") or [{}]]
    if not all(entry.get("list_url") for entry in lists):
        raise http.ConnectorError(PROVIDER, "not_configured")
    proxy = proxy if config.get("via_proxy") is True else None
    items: dict[str, TenderItem] = {}
    failure: http.ConnectorError | None = None
    for entry in lists:
        try:
            async for batch in _batches(base_url, entry, terms, proxy):
                for item in batch:
                    items.setdefault(item.external_id, item)
        except http.ConnectorError as exc:
            failure = failure or exc
            if _portal_down(exc):
                break
    if failure is not None:
        if not items:
            raise failure
        raise PartialCollect(failure, list(items.values()), []) from failure
    awards: list[AwardItem] = []
    if config.get("awards_url"):
        timeout = max(5.0, min(float(config.get("timeout_seconds", DEFAULT_TIMEOUT)), 120.0))
        try:
            payload = await _fetch(
                base_url.rstrip("/") + config["awards_url"],
                str(config.get("awards_method", "GET")).upper(),
                dict(config.get("awards_params") or {}),
                dict(config.get("awards_body") or {}),
                timeout,
                proxy,
            )
        except http.ConnectorError as exc:
            raise PartialCollect(exc, list(items.values()), []) from exc
        awards = parse_awards(payload, config)
    return list(items.values()), awards
