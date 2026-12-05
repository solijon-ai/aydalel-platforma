""" "Mening mebelim" (yoqiladigan `furniture` moduli): mebel shablonlari, list hisobi, oldindan
buyurtma va Nasiya (bo'lib to'lash) arizasi.

Ma'lumot qayerda (va nega):
- list materiallari va mebel shablonlari — RLS'li jadvallarda (`furniture_materials`,
  `furniture_templates`): ro'yxat, har birining tahriri auditga tushadi, umumiy CRUD;
- hisob parametrlari (chiqindi %, arra izi, ish haqi %, yaxlitlash, to'lov usullari) — tenant
  sozlamasida `furniture` kaliti: bir nechta skalyar, ro'yxat emas;
- Nasiya merchant kalitlari — `secrets` jadvalida (`nasiya:<provayder>`), shifrlangan. Kalit
  yo'q — ariza avtomatik yuborilmaydi, menejer qo'lda ishlaydi.

Hisob mantiqi sof funksiyada (`platform_core.furniture_calc`); bu yerda faqat bazadan o'qish,
narxni aniqlash va tarjima. Tashqi tizim (Uzum Nasiya, Alif Nasiya) chaqiruvi — worker'da
(`platform_workers.furniture`), yadro uni bilmaydi.
"""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import furniture_calc, resources
from platform_core.errors import Conflict, NotFound, ValidationFailed
from platform_core.i18n import localized, translate
from platform_core.models import Tenant
from platform_core.models.ads import Touchpoint
from platform_core.models.crm import Deal, Product
from platform_core.models.furniture import FurnitureMaterial, FurniturePreorder, FurnitureTemplate
from platform_core.models.inbox import Secret
from platform_core.rbac import Principal
from platform_core.schemas.ads import LeadIn
from platform_core.schemas.furniture import (
    FurnitureCalcIn,
    FurnitureMaterialIn,
    FurniturePreorderIn,
    FurniturePreorderOut,
    FurniturePreorderPatch,
    FurnitureSettingsIn,
    FurnitureTemplateIn,
)
from platform_core.services import (
    audit,
    catalog,
    fx,
    outbox,
    public_site,
    secrets,
    tasks,
    template_data,
)
from platform_core.timeutil import tenant_today

logger = logging.getLogger(__name__)

MODULE = "furniture"
SETTINGS_KEY = "furniture"
NASIYA_PROVIDERS = ("uzum_nasiya", "alif_nasiya")
_JSON_FIELDS = ("params", "variables", "parts", "extras", "styles", "description")


# --- Resurslar (xodimlar paneli: CRUD, audit, ruxsat) -------------------------------------------


async def _template_before_save(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    """Shablon saqlanishidan oldin: to'liq tekshiruv va chegaralarda sinov hisobi."""
    merged: dict[str, Any] = {}
    if existing is not None:
        merged = {key: getattr(existing, key) for key in FurnitureTemplateIn.model_fields}
    merged.update(data)
    try:
        model = FurnitureTemplateIn.model_validate(merged)
    except ValidationError as exc:
        raise ValidationFailed(
            "furniture.template_invalid",
            details={"errors": [".".join(map(str, e["loc"])) for e in exc.errors()][:10]},
        ) from exc
    dumped = model.model_dump(mode="json")
    if model.calc_mode == "sheet":
        materials = await _materials(session, principal.tenant_id, currency=None)
        try:
            furniture_calc.validate_template(_calc_template(dumped, "uz"), materials)
        except furniture_calc.CalcError as exc:
            raise ValidationFailed(exc.code, details=_details(exc)) from exc
    for key in _JSON_FIELDS:
        if key in data:
            data[key] = dumped[key]
    return data


MATERIALS = resources.register(
    resources.ResourceSpec(
        key="furniture-materials",
        reference=True,
        object_type="furniture_material",
        model=FurnitureMaterial,
        fields=FurnitureMaterialIn,
        read="furniture.read",
        manage="furniture.manage",
        tag="furniture",
        search=("code", "product_sku"),
        filters=("kind", "active"),
    )
)

TEMPLATES = resources.register(
    resources.ResourceSpec(
        key="furniture-templates",
        reference=True,
        object_type="furniture_template",
        model=FurnitureTemplate,
        fields=FurnitureTemplateIn,
        read="furniture.read",
        manage="furniture.manage",
        tag="furniture",
        search=("code",),
        filters=("kind", "calc_mode", "active", "is_public"),
        before_save=_template_before_save,
    )
)

PREORDERS = resources.register(
    resources.ResourceSpec(
        key="furniture-preorders",
        object_type="furniture_preorder",
        model=FurniturePreorder,
        fields=FurniturePreorderPatch,
        read="furniture.read",
        manage="furniture.manage",
        tag="furniture",
        owner_field="owner_id",
        filters=("status", "payment_method", "nasiya_status", "deal_id", "contact_id"),
        ranges=("created_at",),
        readonly={
            "deal_id": UUID,
            "contact_id": UUID,
            "owner_id": UUID,
            "template_code": str,
            "collection_id": UUID,
            "style_code": str,
            "params": dict[str, int],
            "calc": dict[str, Any],
            "total": Decimal,
            "currency": str,
            "payment_method": str,
            "nasiya_status": str,
            "nasiya_application_id": str,
            "nasiya_checked_at": datetime,
        },
        creatable=False,
        deletable=False,
    )
)


# --- Shablondan boshlang'ich ma'lumot -----------------------------------------------------------


@template_data.section("furniture_materials", FurnitureMaterialIn)
async def _seed_materials(
    session: AsyncSession, tenant_id: UUID, rows: list[FurnitureMaterialIn]
) -> int:
    return await template_data.insert_missing(
        session,
        FurnitureMaterial,
        tenant_id,
        [{**r.model_dump(), "position": r.position or i} for i, r in enumerate(rows)],
    )


@template_data.section("furniture_templates", FurnitureTemplateIn)
async def _seed_templates(
    session: AsyncSession, tenant_id: UUID, rows: list[FurnitureTemplateIn]
) -> int:
    return await template_data.insert_missing(
        session,
        FurnitureTemplate,
        tenant_id,
        [{**r.model_dump(mode="json"), "position": r.position or i} for i, r in enumerate(rows)],
    )


# --- Sozlamalar ---------------------------------------------------------------------------------


async def _tenant(session: AsyncSession, tenant_id: UUID) -> Tenant:
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        raise NotFound()
    return tenant


async def get_tenant(session: AsyncSession, tenant_id: UUID) -> Tenant:
    return await _tenant(session, tenant_id)


def parse_settings(raw: Any) -> FurnitureSettingsIn:
    """Tenant sozlamasi buzilgan bo'lsa ham hisob ishlaydi (standart qiymatlar, logda ogohlantirish)."""
    try:
        return FurnitureSettingsIn.model_validate(raw if isinstance(raw, dict) else {})
    except ValidationError:
        logger.warning("furniture sozlamasi noto'g'ri, standart qiymatlar ishlatiladi")
        return FurnitureSettingsIn()


async def get_settings(session: AsyncSession, tenant_id: UUID) -> tuple[FurnitureSettingsIn, str]:
    """(sozlama, hisob valyutasi)."""
    tenant = await _tenant(session, tenant_id)
    settings = parse_settings((tenant.settings or {}).get(SETTINGS_KEY))
    return settings, settings.currency or tenant.base_currency


async def update_settings(
    session: AsyncSession, principal: Principal, body: FurnitureSettingsIn
) -> FurnitureSettingsIn:
    tenant = await _tenant(session, principal.tenant_id)
    old = (tenant.settings or {}).get(SETTINGS_KEY)
    new = body.model_dump(mode="json")
    tenant.settings = {**(tenant.settings or {}), SETTINGS_KEY: new}
    await session.flush()
    await audit.record(
        session,
        tenant_id=tenant.id,
        actor=principal,
        action="tenant.settings_updated",
        object_type="tenant",
        object_id=tenant.id,
        old={SETTINGS_KEY: old},
        new={SETTINGS_KEY: new},
    )
    await outbox.emit(
        session,
        tenant_id=tenant.id,
        event_type="tenant.settings_updated",
        payload={"keys": [SETTINGS_KEY]},
    )
    return body


async def module_enabled(session: AsyncSession, tenant_id: UUID) -> bool:
    tenant = await session.get(Tenant, tenant_id)
    return tenant is not None and MODULE in tenant.enabled_modules


# --- Hisob --------------------------------------------------------------------------------------


def _details(exc: furniture_calc.CalcError) -> dict[str, Any]:
    return {k: str(v) for k, v in exc.details.items()}


def _calc_template(data: dict[str, Any], lang: str) -> furniture_calc.Template:
    """JSON ko'rinishdagi shablon (jadval qatori yoki tekshirilgan sxema) → hisob shabloni."""
    params = data.get("params") or {}
    return furniture_calc.Template(
        code=str(data["code"]),
        main_material=str(data.get("main_material") or ""),
        params={
            name: {k: int(v) for k, v in spec.items() if k in {"min", "max", "default"}}
            for name, spec in params.items()
        },
        variables=[(str(v["name"]), str(v["expr"])) for v in data.get("variables") or []],
        parts=[
            furniture_calc.Part(
                code=str(p["code"]),
                name=localized(p.get("name"), lang) or str(p["code"]),
                role=str(p.get("role") or "other"),
                material=str(p["material"]),
                w=str(p["w"]),
                h=str(p["h"]),
                count=str(p.get("count") or "1"),
                edge=str(p.get("edge") or "0"),
            )
            for p in data.get("parts") or []
        ],
        extras=[
            furniture_calc.Extra(
                code=str(e["code"]),
                name=localized(e.get("name"), lang) or str(e["code"]),
                count=str(e["count"]),
                unit_price=None if e.get("unit_price") is None else Decimal(str(e["unit_price"])),
            )
            for e in data.get("extras") or []
        ],
        styles=[
            furniture_calc.Style(
                code=str(s["code"]),
                price_factor=Decimal(str(s.get("price_factor") or 1)),
                materials=dict(s.get("materials") or {}),
            )
            for s in data.get("styles") or []
        ],
    )


def _row_dict(row: FurnitureTemplate) -> dict[str, Any]:
    return {
        "code": row.code,
        "main_material": row.main_material,
        "params": row.params,
        "variables": row.variables,
        "parts": row.parts,
        "extras": row.extras,
        "styles": row.styles,
    }


async def _product_prices(
    session: AsyncSession,
    tenant_id: UUID,
    skus: set[str],
    currency: str,
    price_list_code: str | None,
) -> dict[str, Decimal]:
    """Material ulangan mahsulot narxi (katalogdagi narx turi, hisob valyutasida)."""
    if not skus:
        return {}
    products = (
        await session.scalars(
            select(Product).where(
                Product.tenant_id == tenant_id,
                Product.sku.in_(skus),
                Product.deleted_at.is_(None),
            )
        )
    ).all()
    price_list = (
        await catalog.find_price_list(session, tenant_id, price_list_code)
        if price_list_code
        else None
    )
    result: dict[str, Decimal] = {}
    for product in products:
        if price_list is not None:
            from platform_core.models.crm import Price

            price = await session.scalar(
                select(Price).where(
                    Price.tenant_id == tenant_id,
                    Price.price_list_id == price_list.id,
                    Price.product_id == product.id,
                    Price.deleted_at.is_(None),
                )
            )
        else:
            price = await catalog.price_for(session, tenant_id, product.id, currency)
        if price is None:
            continue
        amount = await _in_currency(session, tenant_id, price.amount, price.currency, currency)
        if amount is not None:
            result[product.sku] = amount
    return result


async def _in_currency(
    session: AsyncSession, tenant_id: UUID, amount: Decimal, source: str, target: str
) -> Decimal | None:
    if source == target:
        return amount
    tenant = await _tenant(session, tenant_id)
    try:
        converted, _, _ = await fx.convert(
            session, tenant_id, amount, source, target, tenant_today(tenant.timezone)
        )
    except ValidationFailed:
        return None  # kurs yo'q — narx noma'lum deb hisoblanadi (menejer aniqlaydi)
    return converted


async def convert_amount(
    session: AsyncSession, tenant_id: UUID, amount: Decimal, source: str, target: str
) -> Decimal | None:
    """Hisob valyutasiga (kun kursi bilan). Kurs yo'q — `None` (narx noma'lum)."""
    return await _in_currency(session, tenant_id, amount, source, target)


async def _materials(
    session: AsyncSession,
    tenant_id: UUID,
    *,
    currency: str | None,
    lang: str = "uz",
    price_list_code: str | None = None,
) -> dict[str, furniture_calc.Material]:
    """Faol materiallar. `currency=None` — narxsiz (faqat shablonni tekshirish uchun)."""
    rows = (
        await session.scalars(
            select(FurnitureMaterial).where(
                FurnitureMaterial.tenant_id == tenant_id,
                FurnitureMaterial.active.is_(True),
                FurnitureMaterial.deleted_at.is_(None),
            )
        )
    ).all()
    linked: dict[str, Decimal] = {}
    if currency is not None:
        skus = {row.product_sku for row in rows if row.product_sku}
        linked = await _product_prices(session, tenant_id, skus, currency, price_list_code)
    result: dict[str, furniture_calc.Material] = {}
    for row in rows:
        price: Decimal | None = None
        if currency is not None:
            if row.product_sku and row.product_sku in linked:
                price = linked[row.product_sku]
            elif row.price is not None and row.currency:
                price = await _in_currency(session, tenant_id, row.price, row.currency, currency)
        result[row.code] = furniture_calc.Material(
            code=row.code,
            name=localized(row.name, lang) or row.code,
            kind=row.kind,
            length_mm=row.length_mm,
            width_mm=row.width_mm,
            thickness_mm=Decimal(row.thickness_mm),
            unit_price=price,
        )
    return result


async def _load_template(
    session: AsyncSession, tenant_id: UUID, code: str, *, public: bool
) -> FurnitureTemplate:
    query = select(FurnitureTemplate).where(
        FurnitureTemplate.tenant_id == tenant_id,
        FurnitureTemplate.code == code,
        FurnitureTemplate.active.is_(True),
        FurnitureTemplate.deleted_at.is_(None),
    )
    if public:
        query = query.where(FurnitureTemplate.is_public.is_(True))
    template = await session.scalar(query)
    if template is None:
        raise NotFound()
    return template


async def calculate(
    session: AsyncSession, tenant_id: UUID, body: FurnitureCalcIn, *, public: bool
) -> dict[str, Any]:
    """Shablon + o'lchamlar → detallar, listlar (LDSP, fanera...) va taxminiy narx."""
    row = await _load_template(session, tenant_id, body.template, public=public)
    if row.calc_mode != "sheet":
        raise ValidationFailed("furniture.consult_only")
    settings, currency = await get_settings(session, tenant_id)
    materials = await _materials(
        session,
        tenant_id,
        currency=currency,
        lang=body.lang,
        price_list_code=settings.price_list,
    )
    calc_settings = furniture_calc.Settings(
        waste_pct=settings.waste_pct,
        kerf_mm=settings.kerf_mm,
        trim_mm=settings.trim_mm,
        edge_price_per_m=settings.edge_price_per_m,
        labour_pct=settings.labour_pct,
        rounding=settings.rounding,
    )
    try:
        result = furniture_calc.calculate(
            _calc_template(_row_dict(row), body.lang),
            {"L": body.L, "H": body.H, "D": body.D},
            materials,
            calc_settings,
            style_code=body.style,
        )
    except furniture_calc.CalcError as exc:
        raise ValidationFailed(exc.code, details=_details(exc)) from exc
    result["currency"] = currency
    return result


# --- Sayt (ommaviy) -----------------------------------------------------------------------------


async def public_catalog(session: AsyncSession, tenant_id: UUID, lang: str) -> dict[str, Any]:
    """Saytdagi galereya: shablonlar, o'lcham chegaralari, uslublar. Formulalar va narxlar yo'q."""
    settings, currency = await get_settings(session, tenant_id)
    rows = (
        await session.scalars(
            select(FurnitureTemplate)
            .where(
                FurnitureTemplate.tenant_id == tenant_id,
                FurnitureTemplate.active.is_(True),
                FurnitureTemplate.is_public.is_(True),
                FurnitureTemplate.deleted_at.is_(None),
            )
            .order_by(FurnitureTemplate.position, FurnitureTemplate.code)
        )
    ).all()
    return {
        "currency": currency,
        "payment_methods": list(dict.fromkeys(settings.payment_methods)),
        "templates": [
            {
                "code": row.code,
                "kind": row.kind,
                "calc_mode": row.calc_mode,
                "name": localized(row.name, lang) or row.code,
                "description": localized(row.description, lang),
                "params": (
                    {
                        name: {k: int(v) for k, v in spec.items()}
                        for name, spec in (row.params or {}).items()
                    }
                    if row.calc_mode == "sheet"
                    else None
                ),
                "styles": [
                    {"code": s["code"], "name": localized(s.get("name"), lang) or s["code"]}
                    for s in row.styles or []
                ],
            }
            for row in rows
        ],
    }


def _summary(
    template_name: str,
    style: str | None,
    body: FurnitureCalcIn,
    result: dict[str, Any] | None,
    payment: str,
    lang: str,
) -> str:
    """Bitim kartasidagi qisqa yozuv (menejer tilida emas — kompaniya standart tilida)."""
    parts = [
        translate(
            "furniture.summary",
            lang,
            {
                "template": template_name,
                "style": style or "—",
                "size": f"{body.L}×{body.H}×{body.D}",
                "payment": translate(f"furniture.payment.{payment}", lang),
            },
        )
    ]
    if result is not None:
        sheets = ", ".join(f"{m['name']}: {m['sheets']}" for m in result["materials"])
        total = result["total"] or "—"
        parts.append(
            translate(
                "furniture.summary_calc",
                lang,
                {"sheets": sheets, "total": total, "currency": result["currency"]},
            )
        )
    return "\n".join(parts)


async def create_preorder(
    session: AsyncSession, tenant_id: UUID, body: FurniturePreorderIn, *, ip: str | None
) -> FurniturePreorderOut:
    """Oldindan buyurtma → mijoz + bitim (manba, UTM) + hisob nusxasi + menejerga vazifa."""
    settings, currency = await get_settings(session, tenant_id)
    if body.website:
        # Bot tuzog'i: javob haqiqiysidan farq qilmaydi, hech narsa saqlanmaydi.
        return FurniturePreorderOut(
            reference=uuid4().hex, total=None, currency=currency, payment=body.payment
        )
    if not body.consent.processing:
        raise ValidationFailed("furniture.consent_required")
    if body.payment not in settings.payment_methods:
        raise ValidationFailed("furniture.payment_unavailable")
    row = await _load_template(session, tenant_id, body.template, public=True)
    result = (
        await calculate(session, tenant_id, body, public=True) if row.calc_mode == "sheet" else None
    )
    style = next((s for s in row.styles or [] if s["code"] == body.style), None)
    if body.style is not None and style is None:
        raise ValidationFailed("furniture.unknown_style")
    tenant = await _tenant(session, tenant_id)
    staff_lang = tenant.default_language
    template_name = localized(row.name, staff_lang) or row.code
    summary = _summary(
        template_name,
        localized(style.get("name"), staff_lang) if style else None,
        body,
        result,
        body.payment,
        staff_lang,
    )
    lead = LeadIn(
        kind="furniture_preorder",
        name=body.name,
        phone=body.phone,
        city=body.city,
        message="\n\n".join(filter(None, [summary, (body.message or "").strip()]))[:4000],
        lang=body.lang,
        attribution=body.attribution,
        consent=body.consent,
    )
    reference = await public_site.submit_lead(session, tenant_id, lead, ip=ip)
    total = Decimal(result["total"]) if result and result["total"] is not None else None
    await finish_preorder(
        session,
        tenant_id,
        reference,
        settings,
        template_code=row.code,
        style_code=body.style or (result["style"] if result else None),
        params={"L": body.L, "H": body.H, "D": body.D},
        calc=result or {"mode": "consult"},
        total=total,
        currency=currency,
        payment=body.payment,
        subject=template_name,
        customer_name=body.name,
        summary=summary,
        staff_lang=staff_lang,
    )
    return FurniturePreorderOut(
        reference=reference,
        total=None if total is None else str(total),
        currency=currency,
        payment=body.payment,
    )


async def lead_deal(session: AsyncSession, reference: str) -> tuple[Touchpoint | None, Deal | None]:
    """`submit_lead` ma'lumot raqami → tegish va bitim (bot tuzog'ida — ikkalasi ham yo'q)."""
    touch = await session.get(Touchpoint, UUID(reference))
    deal = await session.get(Deal, touch.deal_id) if touch and touch.deal_id else None
    return touch, deal


async def finish_preorder(
    session: AsyncSession,
    tenant_id: UUID,
    reference: str,
    settings: FurnitureSettingsIn,
    *,
    template_code: str,
    style_code: str | None,
    params: dict[str, Any],
    calc: dict[str, Any],
    total: Decimal | None,
    currency: str,
    payment: str,
    subject: str,
    customer_name: str,
    summary: str,
    staff_lang: str,
    collection_id: UUID | None = None,
) -> FurniturePreorder:
    """Oldindan buyurtma yozuvi (hisob nusxasi bilan) + audit + hodisa + menejerga vazifa.

    Shablon bo'yicha buyurtma ham, to'plam buyurtmasi ham shu yerdan o'tadi (Nasiya oqimi bir xil).
    """
    touch, deal = await lead_deal(session, reference)
    preorder = FurniturePreorder(
        tenant_id=tenant_id,
        deal_id=deal.id if deal else None,
        contact_id=touch.contact_id if touch else None,
        owner_id=deal.owner_id if deal else None,
        template_code=template_code,
        collection_id=collection_id,
        style_code=style_code,
        params=params,
        calc=calc,
        total=total,
        currency=currency,
        payment_method=payment,
        nasiya_status="not_applicable" if payment == "cash" else "requested",
    )
    session.add(preorder)
    await session.flush()
    await audit.record(
        session,
        tenant_id=tenant_id,
        action="furniture_preorder.created",
        object_type="furniture_preorder",
        object_id=preorder.id,
        new={
            "template": template_code,
            "collection_id": str(collection_id) if collection_id else None,
            "params": preorder.params,
            "total": str(total) if total is not None else None,
            "payment": payment,
            "deal_id": str(preorder.deal_id) if preorder.deal_id else None,
        },
    )
    await outbox.emit(
        session,
        tenant_id=tenant_id,
        event_type="furniture_preorder.created",
        payload={
            "id": str(preorder.id),
            "deal_id": str(preorder.deal_id) if preorder.deal_id else None,
            "payment": payment,
        },
    )
    await tasks.create_auto_task(
        session,
        tenant_id=tenant_id,
        title=translate(
            "furniture.task_title",
            staff_lang,
            {"template": subject, "name": customer_name},
        ),
        description=summary,
        assignee_id=preorder.owner_id,
        due_at=datetime.now(UTC) + timedelta(minutes=settings.task_due_minutes),
        kind="call",
        priority="high",
        contact_id=preorder.contact_id,
        deal_id=preorder.deal_id,
        related_type="furniture_preorder",
        related_id=preorder.id,
        dedupe_key=f"furniture_preorder:{preorder.id}",
    )
    return preorder


# --- Nasiya (bo'lib to'lash) --------------------------------------------------------------------


def _secret_name(provider: str) -> str:
    return f"nasiya:{provider}"


async def _nasiya_secret(session: AsyncSession, tenant_id: UUID, provider: str) -> Secret | None:
    item: Secret | None = await session.scalar(
        select(Secret).where(
            Secret.tenant_id == tenant_id,
            Secret.name == _secret_name(provider),
            Secret.deleted_at.is_(None),
        )
    )
    return item


async def nasiya_providers(session: AsyncSession, tenant_id: UUID) -> list[dict[str, Any]]:
    return [
        {"provider": p, "configured": await _nasiya_secret(session, tenant_id, p) is not None}
        for p in NASIYA_PROVIDERS
    ]


async def set_nasiya_credentials(
    session: AsyncSession, principal: Principal, provider: str, value: str
) -> None:
    """Merchant kalitlari (JSON obyekt). Qiymat qaytarilmaydi, auditga ham yozilmaydi."""
    try:
        parsed = json.loads(value)
    except ValueError:
        parsed = None
    if not isinstance(parsed, dict) or not parsed:
        raise ValidationFailed("furniture.nasiya_credentials")
    existing = await _nasiya_secret(session, principal.tenant_id, provider)
    await secrets.put(
        session,
        tenant_id=principal.tenant_id,
        name=_secret_name(provider),
        kind=provider,
        value=value,
        created_by=principal.membership_id,
        secret_id=existing.id if existing else None,
    )
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="furniture.nasiya_configured",
        object_type="secret",
        object_id=_secret_name(provider),
        new={"provider": provider, "rotated": existing is not None},
    )


async def remove_nasiya_credentials(
    session: AsyncSession, principal: Principal, provider: str
) -> None:
    existing = await _nasiya_secret(session, principal.tenant_id, provider)
    if existing is None:
        raise NotFound()
    existing.deleted_at = datetime.now(UTC)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="furniture.nasiya_removed",
        object_type="secret",
        object_id=_secret_name(provider),
        new={"provider": provider},
    )


async def nasiya_credentials(session: AsyncSession, tenant_id: UUID, provider: str) -> str | None:
    """Faqat worker ichida, ulagich chaqirishdan oldin (sir logga va javobga chiqmaydi)."""
    existing = await _nasiya_secret(session, tenant_id, provider)
    if existing is None:
        return None
    return await secrets.reveal(session, tenant_id, existing.id)


async def request_nasiya(
    session: AsyncSession, principal: Principal, preorder_id: UUID, action: str
) -> FurniturePreorder:
    """Menejer mijoz bilan gaplashgach: arizani yuborish (`submit`) yoki holatini so'rash (`check`).

    Ariza avtomatik (forma kelishi bilan) yuborilmaydi: kredit arizasi — mijozning shaxsiy
    ma'lumoti, menejer avval mijoz bilan aniqlashtiradi. Chaqiruvning o'zi — worker'da.
    """
    preorder: FurniturePreorder = await resources.load(
        session, principal, PREORDERS, preorder_id, permission="furniture.manage", for_update=True
    )
    if preorder.payment_method == "cash":
        raise ValidationFailed("furniture.not_nasiya")
    if await _nasiya_secret(session, principal.tenant_id, preorder.payment_method) is None:
        raise ValidationFailed("furniture.nasiya_not_configured")
    if action == "submit":
        if preorder.nasiya_status in {"queued", "submitted", "approved"}:
            raise Conflict("furniture.nasiya_already_submitted")
        preorder.nasiya_status = "queued"
        event = "furniture.nasiya_submit"
    else:
        if not preorder.nasiya_application_id:
            raise ValidationFailed("furniture.nasiya_not_submitted")
        event = "furniture.nasiya_check"
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action=f"furniture_preorder.nasiya_{action}",
        object_type="furniture_preorder",
        object_id=preorder.id,
        new={"provider": preorder.payment_method, "status": preorder.nasiya_status},
    )
    await outbox.emit(
        session, tenant_id=principal.tenant_id, event_type=event, payload={"id": str(preorder.id)}
    )
    return preorder
