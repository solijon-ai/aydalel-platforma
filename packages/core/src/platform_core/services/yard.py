"""«Mening hovlim» — mijozning uy/hovli loyihasi (CLAUDE.md 7.18, docs/mijoz-loyiha-boti.md).

Mijoz zonalarni (hovli yo'lagi, zinapoya, bordyur...) tanlaydi, o'lchamini kiritadi va mahsulot
tanlaydi → taxminiy smeta: miqdor (texnolog tasdiqlagan zaxira bilan), narx (faqat ochiq narx
ro'yxatidan — o'ylab topilmaydi), og'irlik, paddon va mashina. Yuborilgach: mijoz + bitim (manba)
+ bitim qatorlari + menejerga vazifa (va so'ralsa — bepul o'lchash vazifasi).

Zonalar va moslamalar — shablon ma'lumoti (`settings.yard_planner`), kodda kompaniya qiymati yo'q.
Mahsulotlar tosh moduli (`stone_tools`) bilan ishlaydi: o'chirilgan bo'lsa — 404.

Sahifa saytda (`/[lang]/hovli`) va mijozlar botida Mini App sifatida ochiladi. Bot ichida
`initData` shu kanal tokeni bilan tekshiriladi va smeta PDF mijozning chatiga yuboriladi.
Telegram shaxsi mijoz kartasiga avtomatik ULANMAYDI: telefonni mijozning o'zi yozadi, begona
raqam bilan boshqaning kabinetini (buyurtma, qarz) ochib olish mumkin bo'lmasin.
"""

from __future__ import annotations

import logging
import math
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import ROUND_CEILING, Decimal
from typing import Any
from urllib.parse import urlencode
from uuid import UUID, uuid4

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import pdf
from platform_core.config import get_settings
from platform_core.errors import AuthError, Conflict, NotFound, ValidationFailed
from platform_core.formatting import doc_lang, fmt_date, fmt_number
from platform_core.i18n import localized, translate
from platform_core.models import Tenant
from platform_core.models.ads import Touchpoint
from platform_core.models.crm import Deal, DealItem, Product, Unit
from platform_core.money import q2
from platform_core.schemas.ads import LeadIn
from platform_core.schemas.yard import (
    YardEstimateIn,
    YardSettings,
    YardSubmitIn,
    YardTelegramIn,
    YardZoneIn,
    YardZoneSetting,
)
from platform_core.security.telegram import TelegramUser, verify_init_data
from platform_core.services import (
    audit,
    deals,
    documents,
    integrations,
    outbox,
    public_site,
    settings,
    tasks,
    warehouse,
)

logger = logging.getLogger(__name__)

MODULE = "stone_tools"
# Sayt sahifasi (`apps/site/src/app/[lang]/hovli`) — bot tugmasi shu manzilni ochadi.
SITE_PATH = "hovli"
# Zona turi → mos keladigan o'lchov birliklari turlari (`units.kind`).
_UNIT_KINDS: dict[str, tuple[str, ...]] = {
    "area": ("area",),
    "length": ("length",),
    "steps": ("area", "length", "count"),
}
_CENT = Decimal("0.01")


# --- Sozlama ---------------------------------------------------------------------------------------


async def load_settings(session: AsyncSession, tenant_id: UUID) -> YardSettings:
    """Kompaniyaning "Mening hovlim" sozlamasi. Modul o'chiq yoki zonalar yo'q bo'lsa — 404."""
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None or MODULE not in (tenant.enabled_modules or []):
        raise NotFound()
    raw = (await settings.get_settings_for(session, tenant_id)).get("yard_planner") or {}
    try:
        config = YardSettings.model_validate(raw)
    except ValidationError:
        logger.warning("yard_planner sozlamasi noto'g'ri (tenant %s)", tenant_id)
        raise NotFound() from None
    if not config.zones:
        raise NotFound()
    return config


async def is_enabled(session: AsyncSession, tenant_id: UUID) -> bool:
    try:
        await load_settings(session, tenant_id)
    except NotFound:
        return False
    return True


def app_url(
    lang: str,
    channel_id: UUID | str,
    *,
    source: str = "telegram",
    medium: str = "client_bot",
    campaign: str = "yard",
) -> str | None:
    """Mijozlar boti tugmasi ochadigan Mini App manzili (Telegram faqat https qabul qiladi).

    UTM — so'rov manbasi "Telegram bot" (yoki botga saytdan kelgan bo'lsa — "sayt") bo'lib
    yozilishi uchun (sayt kuzatuvi o'zi saqlaydi).
    """
    base = get_settings().site_url.rstrip("/")
    if not base.startswith("https://"):
        return None
    query = urlencode(
        {
            "ch": str(channel_id),
            "utm_source": source,
            "utm_medium": medium,
            "utm_campaign": campaign,
        }
    )
    return f"{base}/{lang}/{SITE_PATH}?{query}"


# --- Katalog ---------------------------------------------------------------------------------------


@dataclass(slots=True)
class _Unit:
    kind: str
    name: dict[str, Any] | None


async def _units(session: AsyncSession, tenant_id: UUID) -> dict[str, _Unit]:
    rows = await session.scalars(
        select(Unit).where(Unit.tenant_id == tenant_id, Unit.deleted_at.is_(None))
    )
    return {u.code: _Unit(kind=u.kind, name=u.name) for u in rows}


async def _products(session: AsyncSession, tenant_id: UUID, skus: list[str]) -> dict[str, Product]:
    if not skus:
        return {}
    rows = await session.scalars(
        select(Product).where(
            Product.tenant_id == tenant_id,
            Product.sku.in_(skus),
            Product.is_public.is_(True),
            Product.active.is_(True),
            Product.deleted_at.is_(None),
        )
    )
    return {p.sku: p for p in rows}


def _thickness(product: Product | None, key: str) -> Decimal | None:
    raw = (product.attributes or {}).get(key) if product is not None else None
    try:
        value = Decimal(str(raw)) if raw not in (None, "") else None
    except ArithmeticError:
        return None
    return value if value is not None and 0 < value <= 50 else None


def _fits(zone: YardZoneSetting, item: dict[str, Any], units: dict[str, _Unit]) -> bool:
    unit = units.get(str(item.get("unit") or ""))
    if unit is None or unit.kind not in _UNIT_KINDS[zone.kind]:
        return False
    return not zone.categories or item.get("category") in zone.categories


async def _zone_products(
    session: AsyncSession, tenant_id: UUID, config: YardSettings, lang: str
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, _Unit]]:
    """Zona kodi → unga mos ommaviy mahsulotlar (sayt katalogi bilan bir xil filtr va narx)."""
    units = await _units(session, tenant_id)
    items = await public_site.catalog(session, tenant_id, lang)
    return {
        zone.code: [item for item in items if _fits(zone, item, units)] for zone in config.zones
    }, units


async def public_config(session: AsyncSession, tenant_id: UUID, lang: str) -> dict[str, Any]:
    config = await load_settings(session, tenant_id)
    by_zone, units = await _zone_products(session, tenant_id, config, lang)
    products = await _products(
        session, tenant_id, sorted({i["sku"] for items in by_zone.values() for i in items})
    )
    zones = []
    for zone in config.zones:
        out = []
        for item in by_zone[zone.code]:
            thickness = _thickness(products.get(item["sku"]), config.thickness_attribute)
            unit = units[str(item["unit"])]
            out.append(
                {
                    "sku": item["sku"],
                    "name": item["name"],
                    "unit": localized(unit.name, lang) or str(item["unit"]),
                    "category": item.get("category"),
                    "thickness_cm": None
                    if thickness is None
                    else format(thickness.normalize(), "f"),
                    "photo": (item.get("photos") or [None])[0],
                    "attributes": [
                        f"{a['label']}: {a['value']}" for a in (item.get("attributes") or [])[:4]
                    ],
                    "price_from": item.get("price_from") or {},
                }
            )
        zones.append(
            {
                "code": zone.code,
                "kind": zone.kind,
                "name": localized(zone.name, lang) or zone.code,
                "products": out,
            }
        )
    return {
        "zones": zones,
        "waste_pct": format(config.waste_pct.normalize(), "f"),
        "measure_visit": config.measure_visit,
    }


# --- Hisob -----------------------------------------------------------------------------------------


@dataclass(slots=True)
class _ZoneCalc:
    zone: YardZoneSetting
    data: YardZoneIn
    product: Product | None = None
    unit_code: str | None = None
    area: Decimal | None = None
    length: Decimal | None = None
    count: int | None = None
    quantity: Decimal | None = None
    unit_price: dict[str, Decimal] = field(default_factory=dict)
    total: dict[str, Decimal] = field(default_factory=dict)
    weight: Decimal | None = None


def _ceil(value: Decimal) -> Decimal:
    return value.quantize(_CENT, rounding=ROUND_CEILING)


def measure(kind: str, data: YardZoneIn) -> tuple[Decimal | None, Decimal | None, int | None]:
    """Mijoz kiritgan o'lcham → (maydon m², uzunlik m, dona). Yetishmasa — None."""
    if kind == "area":
        if data.area_m2 is not None:
            return data.area_m2, None, None
        if data.length_m is not None and data.width_m is not None:
            return data.length_m * data.width_m, None, None
        return None, None, None
    if kind == "length":
        return None, data.length_m, None
    # Zinapoya: pog'onalar soni × eni (uzunlik) × chuqurligi (maydon).
    length = data.count * data.width_m if data.count and data.width_m else None
    area = length * data.depth_m if length is not None and data.depth_m else None
    return area, length, data.count


def quantity_for(
    unit_kind: str,
    area: Decimal | None,
    length: Decimal | None,
    count: int | None,
    waste_pct: Decimal,
) -> Decimal | None:
    """Mahsulot birligidagi miqdor + zaxira. Dona — butun songa, qolgani 0,01 ga yuqoriga."""
    factor = 1 + waste_pct / 100
    if unit_kind == "count":
        return None if count is None else Decimal(math.ceil(Decimal(count) * factor))
    base = area if unit_kind == "area" else length if unit_kind == "length" else None
    return None if base is None else _ceil(base * factor)


async def _calculate(
    session: AsyncSession, tenant_id: UUID, body: YardEstimateIn
) -> tuple[YardSettings, list[_ZoneCalc], dict[str, Any]]:
    config = await load_settings(session, tenant_id)
    zones = {z.code: z for z in config.zones}
    seen: set[str] = set()
    for data in body.zones:
        if data.code not in zones:
            raise ValidationFailed("yard.unknown_zone", details={"zone": data.code})
        if data.code in seen:
            raise ValidationFailed("yard.duplicate_zone", details={"zone": data.code})
        seen.add(data.code)
    by_zone, units = await _zone_products(session, tenant_id, config, body.lang)
    products = await _products(session, tenant_id, [d.sku for d in body.zones if d.sku])
    stone = (await settings.get_settings_for(session, tenant_id)).get("stone") or {}

    calcs: list[_ZoneCalc] = []
    for data in body.zones:
        zone = zones[data.code]
        calc = _ZoneCalc(zone=zone, data=data)
        calc.area, calc.length, calc.count = measure(zone.kind, data)
        if data.sku:
            item = next((i for i in by_zone[zone.code] if i["sku"] == data.sku), None)
            product = products.get(data.sku)
            if item is None or product is None:
                raise ValidationFailed("yard.unknown_product", details={"zone": data.code})
            calc.product, calc.unit_code = product, str(item["unit"])
            unit = units[calc.unit_code]
            calc.quantity = quantity_for(
                unit.kind, calc.area, calc.length, calc.count, config.waste_pct
            )
            if calc.quantity is not None:
                for currency, amount in (item.get("price_from") or {}).items():
                    calc.unit_price[currency] = q2(Decimal(amount))
                    calc.total[currency] = q2(Decimal(amount) * calc.quantity)
                thickness = _thickness(product, config.thickness_attribute)
                if unit.kind == "area" and thickness is not None:
                    calc.weight = q2(warehouse.stone_kg_per_m2(stone, thickness) * calc.quantity)
        calcs.append(calc)

    totals: dict[str, Decimal] = {}
    for calc in calcs:
        for currency, amount in calc.total.items():
            totals[currency] = totals.get(currency, Decimal("0")) + amount
    priced_everywhere = all(calc.total for calc in calcs)
    # Bir valyutada narxi bo'lmagan zona bor bo'lsa — o'sha valyutadagi jami ham to'liq emas.
    price_partial = not priced_everywhere or any(set(calc.total) != set(totals) for calc in calcs)
    weights = [c.weight for c in calcs if c.weight is not None]
    weight = q2(sum(weights, Decimal("0"))) if weights else None
    pallets, vehicle, vehicles_needed = (
        warehouse.stone_transport(stone, weight) if weight else (0, None, 0)
    )

    def text(value: Decimal | None) -> str | None:
        return None if value is None else format(value, "f")

    def unit_label(code: str | None) -> str | None:
        unit = units.get(code or "")
        return None if unit is None else localized(unit.name, body.lang) or code

    result = {
        "zones": [
            {
                "code": c.zone.code,
                "name": localized(c.zone.name, body.lang) or c.zone.code,
                "sku": c.product.sku if c.product else None,
                "product": localized(c.product.name, body.lang) if c.product else None,
                "area_m2": text(None if c.area is None else q2(c.area)),
                "length_m": text(None if c.length is None else q2(c.length)),
                "count": c.count,
                "quantity": text(c.quantity),
                "unit": unit_label(c.unit_code),
                "unit_price": {k: format(v, "f") for k, v in c.unit_price.items()},
                "total": {k: format(v, "f") for k, v in c.total.items()},
                "weight_kg": text(c.weight),
            }
            for c in calcs
        ],
        "totals": {k: format(q2(v), "f") for k, v in totals.items()},
        "price_partial": price_partial,
        "weight_kg": text(weight),
        "weight_partial": len(weights) < len(calcs),
        "pallets": pallets,
        "vehicle": vehicle,
        "vehicles_needed": vehicles_needed,
        "waste_pct": format(config.waste_pct.normalize(), "f"),
    }
    return config, calcs, result


async def estimate(session: AsyncSession, tenant_id: UUID, body: YardEstimateIn) -> dict[str, Any]:
    _, _, result = await _calculate(session, tenant_id, body)
    return result


# --- Yuborish --------------------------------------------------------------------------------------


@dataclass(slots=True)
class Submitted:
    """Yuborish natijasi. PDF va bot tokeni — tranzaksiyadan keyin chatga yuborish uchun
    (token hech qayerga yozilmaydi va javobga chiqmaydi)."""

    reference: str
    chat_id: int | None = None
    bot_token: str | None = field(default=None, repr=False)
    pdf: bytes | None = field(default=None, repr=False)
    filename: str = "smeta.pdf"
    caption: str = ""


async def telegram_user(
    session: AsyncSession, tenant_id: UUID, data: YardTelegramIn | None
) -> tuple[TelegramUser, str] | None:
    """Bot ichidan ochilgan bo'lsa — imzosi tekshirilgan Telegram foydalanuvchisi va kanal tokeni.

    Imzo noto'g'ri yoki eskirgan bo'lsa so'rov rad etilmaydi (sayt formasi kabi qabul qilinadi),
    faqat PDF chatga yuborilmaydi.
    """
    if data is None:
        return None
    try:
        channel = await integrations.get_channel(session, tenant_id, data.channel_id)
    except NotFound:
        return None
    if channel.kind != "telegram" or channel.integration_id is None or channel.status != "active":
        return None
    integration = await integrations.get_integration(session, tenant_id, channel.integration_id)
    token = await integrations.secret_of(session, integration) or ""
    if not token:
        return None
    try:
        user = verify_init_data(
            data.init_data, token, max_age_seconds=get_settings().telegram_auth_max_age_seconds
        )
    except AuthError:
        logger.info("hovli loyihasi: Telegram imzosi rad etildi")
        return None
    return user, token


def _num(value: Decimal | int | None, lang: str) -> str:
    return "—" if value is None else fmt_number(value, lang, None)


def _size(calc: _ZoneCalc, lang: str) -> str:
    data = calc.data
    if calc.zone.kind == "area":
        if data.area_m2 is not None:
            return f"{_num(data.area_m2, lang)} m²"
        if calc.area is not None:
            return f"{_num(data.length_m, lang)} × {_num(data.width_m, lang)} m = {_num(q2(calc.area), lang)} m²"
    elif calc.zone.kind == "length":
        if calc.length is not None:
            return f"{_num(calc.length, lang)} m"
    elif data.count:
        parts = [str(data.count)]
        parts += [f"{_num(v, lang)} m" for v in (data.width_m, data.depth_m) if v is not None]
        return " × ".join(parts)
    return translate("yard.size_unknown", lang)


def _doc_currency(tenant: Tenant | None, totals: dict[str, str]) -> str | None:
    if tenant is not None and tenant.base_currency in totals:
        return tenant.base_currency
    return next(iter(totals), None)


def _summary(
    calcs: list[_ZoneCalc],
    result: dict[str, Any],
    body: YardSubmitIn,
    units: dict[str, _Unit],
    tg: TelegramUser | None,
    currency: str | None,
    lang: str,
) -> str:
    """Bitim kartasi va menejer vazifasidagi yozuv (kompaniya standart tilida)."""
    lines = [translate("yard.summary_title", lang)]
    for calc in calcs:
        product = (
            f"{localized(calc.product.name, lang)} ({calc.product.sku})"
            if calc.product
            else translate("yard.no_product", lang)
        )
        line = f"• {localized(calc.zone.name, lang) or calc.zone.code}: {_size(calc, lang)} — {product}"
        if calc.quantity is not None and calc.unit_code:
            unit = localized(units[calc.unit_code].name, lang) or calc.unit_code
            line += f" — {_num(calc.quantity, lang)} {unit}"
            if currency and currency in calc.total:
                line += f" ≈ {fmt_number(calc.total[currency], lang)} {currency}"
        lines.append(line)
    if currency and currency in result["totals"]:
        lines.append(
            translate(
                "yard.summary_total",
                lang,
                {"total": fmt_number(result["totals"][currency], lang), "currency": currency},
            )
        )
    if result["weight_kg"]:
        lines.append(
            translate(
                "yard.summary_weight",
                lang,
                {
                    "weight": _num(Decimal(result["weight_kg"]), lang),
                    "pallets": result["pallets"],
                    "vehicle": result["vehicle"] or "—",
                },
            )
        )
    if body.measure_visit:
        lines.append(translate("yard.measure_requested", lang))
    if tg is not None:
        handle = f"@{tg.username}" if tg.username else tg.full_name
        lines.append(translate("yard.via_telegram", lang, {"user": handle, "id": tg.id}))
    if body.message and body.message.strip():
        lines.append("")
        lines.append(body.message.strip())
    return "\n".join(lines)[:4000]


async def _lead_deal(
    session: AsyncSession, reference: str
) -> tuple[Touchpoint | None, Deal | None]:
    try:
        touch = await session.get(Touchpoint, UUID(reference))
    except ValueError:
        return None, None
    deal = await session.get(Deal, touch.deal_id) if touch and touch.deal_id else None
    return touch, deal


async def _has_items(session: AsyncSession, deal: Deal) -> bool:
    count = await session.scalar(
        select(func.count())
        .select_from(DealItem)
        .where(
            DealItem.tenant_id == deal.tenant_id,
            DealItem.deal_id == deal.id,
            DealItem.deleted_at.is_(None),
        )
    )
    return bool(count)


async def submit(
    session: AsyncSession, tenant_id: UUID, body: YardSubmitIn, *, ip: str | None
) -> Submitted:
    if not body.consent.processing:
        raise ValidationFailed("yard.consent_required")
    config, calcs, result = await _calculate(session, tenant_id, body)
    if body.website:
        # Bot tuzog'i: javob haqiqiysidan farq qilmaydi, hech narsa saqlanmaydi.
        return Submitted(reference=uuid4().hex)
    measure_visit = body.measure_visit and config.measure_visit
    if not measure_visit and any(c.area is None and c.length is None for c in calcs):
        raise ValidationFailed("yard.size_required")

    tenant = await session.get(Tenant, tenant_id)
    staff_lang = tenant.default_language if tenant is not None else "uz"
    units = await _units(session, tenant_id)
    verified = await telegram_user(session, tenant_id, body.telegram)
    tg = verified[0] if verified else None
    currency = _doc_currency(tenant, result["totals"])
    summary = _summary(
        calcs,
        result,
        body.model_copy(update={"measure_visit": measure_visit}),
        units,
        tg,
        currency,
        staff_lang,
    )
    lead = LeadIn(
        kind="yard_project",
        name=body.name,
        phone=body.phone,
        city=body.city,
        message=summary,
        lang=body.lang,
        attribution=body.attribution,
        consent=body.consent,
    )
    reference = await public_site.submit_lead(session, tenant_id, lead, ip=ip)
    touch, deal = await _lead_deal(session, reference)
    added = 0
    # Menejer ishlayotgan (qatorlari bor) bitimga loyiha qatorlari qo'shilmaydi — summasi
    # kutilmaganda o'zgarmasin; loyiha yozuvi baribir mijoz kartasida va vazifada.
    if deal is not None and deal.stage_kind == "open" and not await _has_items(session, deal):
        for calc in calcs:
            if calc.product is not None and calc.quantity is not None:
                item = await deals.add_system_item(session, deal, calc.product.id, calc.quantity)
                added += item is not None
    contact_id = touch.contact_id if touch else None
    owner_id = deal.owner_id if deal else None
    due = int(
        (await settings.get_settings_for(session, tenant_id)).get("speed_to_lead_warn_minutes", 5)
        or 5
    )
    # Yangi bitimga qo'ng'iroq vazifasini kompaniya qoidasi beradi (`automation_rules`,
    # `deal.created`) — takrorlanmasin. Ochiq bitim bor edi (yangi bitim ochilmadi) — qoida
    # ishlamaydi, shuning uchun menejerga yangi loyiha haqida vazifa shu yerda.
    new_deal = deal is not None and bool(
        await session.scalar(select(Deal.created_at == func.now()).where(Deal.id == deal.id))
    )
    if not new_deal:
        await tasks.create_auto_task(
            session,
            tenant_id=tenant_id,
            title=translate("yard.task_title", staff_lang, {"name": body.name}),
            description=summary,
            assignee_id=owner_id,
            due_at=datetime.now(UTC) + timedelta(minutes=due),
            kind="call",
            priority="high",
            contact_id=contact_id,
            deal_id=deal.id if deal else None,
            source="auto",
            rule_code="yard",
            dedupe_key=f"yard:{reference}",
        )
    if measure_visit:
        await tasks.create_auto_task(
            session,
            tenant_id=tenant_id,
            title=translate(
                "yard.measure_task",
                staff_lang,
                {"name": body.name, "city": body.city or "—"},
            ),
            description=summary,
            assignee_id=owner_id,
            due_at=None,
            kind="visit",
            priority="high",
            contact_id=contact_id,
            deal_id=deal.id if deal else None,
            source="auto",
            rule_code="yard",
            dedupe_key=f"yard_measure:{reference}",
        )
    zone_codes = [c.zone.code for c in calcs]
    await audit.record(
        session,
        tenant_id=tenant_id,
        action="yard_project.submitted",
        object_type="deal",
        object_id=deal.id if deal else None,
        new={
            "zones": zone_codes,
            "items_added": added,
            "measure_visit": measure_visit,
            "telegram": tg is not None,
            "totals": result["totals"],
        },
    )
    await outbox.emit(
        session,
        tenant_id=tenant_id,
        event_type="yard_project.submitted",
        payload={
            "deal_id": str(deal.id) if deal else None,
            "contact_id": str(contact_id) if contact_id else None,
            "zones": zone_codes,
            "measure_visit": measure_visit,
        },
    )
    submitted = Submitted(reference=reference)
    if verified is not None and tenant is not None:
        tg_user, token = verified
        lang = doc_lang(body.lang)
        try:
            submitted.pdf = pdf.quote_pdf(
                await _estimate_doc(session, tenant, calcs, result, units, body, currency, lang)
            )
        except Conflict:
            logger.info("hovli smetasi PDF tayyorlanmadi (shriftda belgi yo'q)")
        if submitted.pdf is not None:
            submitted.chat_id = tg_user.id
            submitted.bot_token = token
            submitted.caption = translate("yard.pdf_caption", lang)
            submitted.filename = f"{translate('yard.pdf_file', lang)}.pdf"
    return submitted


async def _estimate_doc(
    session: AsyncSession,
    tenant: Tenant,
    calcs: list[_ZoneCalc],
    result: dict[str, Any],
    units: dict[str, _Unit],
    body: YardSubmitIn,
    currency: str | None,
    lang: str,
) -> documents.QuoteDoc:
    """Taxminiy smeta — narx taklifi bilan bir xil PDF shakli (sarlavha va izoh boshqa)."""
    site = (await settings.get_settings_for(session, tenant.id)).get("site") or {}
    on_request = translate("yard.price_on_request", lang)

    def money(value: Decimal | str | None) -> str:
        return on_request if value is None else fmt_number(value, lang)

    lines = []
    for n, calc in enumerate(calcs, start=1):
        zone = localized(calc.zone.name, lang) or calc.zone.code
        product = (
            localized(calc.product.name, lang)
            if calc.product
            else translate("yard.no_product", lang)
        )
        unit = localized(units[calc.unit_code].name, lang) if calc.unit_code else ""
        quantity = (
            f"{_num(calc.quantity, lang)} {unit}".strip()
            if calc.quantity is not None
            else _size(calc, lang)
        )
        lines.append(
            documents.QuoteLine(
                n=n,
                description=f"{zone}: {product}",
                quantity=quantity,
                price=money(calc.unit_price.get(currency or "")),
                discount="—",
                total=money(calc.total.get(currency or "")),
            )
        )
    total = result["totals"].get(currency or "")
    notes = [translate("yard.pdf_note", lang)]
    if result["weight_kg"]:
        notes.append(
            translate(
                "yard.summary_weight",
                lang,
                {
                    "weight": _num(Decimal(result["weight_kg"]), lang),
                    "pallets": result["pallets"],
                    "vehicle": result["vehicle"] or "—",
                },
            )
        )
    labels = {key: translate(f"doc.{key}", lang) for key in documents._DOC_LABELS}
    labels["quote"] = translate("yard.pdf_title", lang)
    return documents.QuoteDoc(
        lang=lang,
        number=datetime.now(UTC).strftime("%Y%m%d-%H%M"),
        company=tenant.name,
        contacts=documents._site_contacts(site, lang),
        client=body.name,
        client_lines=[v for v in (body.phone, body.city) if v],
        manager="—",
        date=fmt_date(datetime.now(UTC).date()),
        valid_until="—",
        currency=currency or "",
        lines=lines,
        subtotal=money(total),
        discount=None,
        total=money(total),
        offers=[],
        note="\n".join(notes),
        validity="",
        labels=labels,
    )
