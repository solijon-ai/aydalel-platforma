"""Modulli ("Lego") uylar (CLAUDE.md 7.18) — yoqiladigan `modular_houses` moduli.

Uy turlari (maydon, xonalar, asosiy narx, qo'shimcha variantlar) va bo'lib to'lash rejalari
(muddat, boshlang'ich to'lov, ustama) — tenant ma'lumoti, kodda qiymat yo'q.

Narx kalkulyatori (faqat Decimal):
    narx            = asosiy narx + tanlangan variantlar
    boshlang'ich    = narx × boshlang'ich % (2 xonaga yaxlitlanadi)
    qoldiq          = narx − boshlang'ich
    ustama          = qoldiq × ustama % (2 xonaga)
    jami            = narx + ustama
    oylik to'lov    = (qoldiq + ustama) / oylar, 2 xonaga; yaxlitlash farqi oxirgi to'lovda
                      (oylik × (oylar − 1) + oxirgi = qoldiq + ustama — tiyin yo'qolmaydi).
Sayt so'rovi → mijoz + bitim (manba bilan, `public_site.submit_lead` orqali).
"""

from __future__ import annotations

from decimal import ROUND_DOWN, Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import NotFound, ValidationFailed
from platform_core.formatting import fmt_number
from platform_core.i18n import localized
from platform_core.models import Tenant
from platform_core.models.ads import Touchpoint
from platform_core.models.crm import Deal, DealItem, Unit
from platform_core.models.lego import HouseInstallmentPlan, HouseType
from platform_core.money import CENT, ZERO, q2
from platform_core.rbac import Principal
from platform_core.schemas.ads import LeadIn
from platform_core.schemas.lego import HouseCalcIn, HousePlanIn, HouseRequestIn, HouseTypeIn
from platform_core.services import audit, deals, public_site

MODULE = "modular_houses"
_HUNDRED = Decimal(100)


async def _house_type_defaults(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    # JSONB'da Decimal saqlanmaydi: variant narxi matn ko'rinishida (2 xona).
    if data.get("options") is not None:
        data["options"] = [
            {**option, "price": format(q2(Decimal(str(option["price"]))), "f")}
            for option in data["options"]
        ]
    prefix = f"tenants/{principal.tenant_id}/public/"
    for key in data.get("photo_keys") or []:
        # Faqat shu kompaniyaning ommaviy fayllari (boshqa tenant yoki shaxsiy fayl emas).
        if not key.startswith(prefix) or ".." in key:
            raise ValidationFailed("lego.bad_photo_key")
    return data


async def _plan_defaults(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Any
) -> dict[str, Any]:
    house_type_id = data.get("house_type_id")
    if house_type_id is not None:
        found = await session.scalar(
            select(HouseType.id).where(
                HouseType.tenant_id == principal.tenant_id,
                HouseType.id == house_type_id,
                HouseType.deleted_at.is_(None),
            )
        )
        if found is None:
            raise ValidationFailed(
                "validation.invalid_reference", details={"field": "house_type_id"}
            )
    return data


HOUSE_TYPES = resources.register(
    resources.ResourceSpec(
        key="house-types",
        reference=True,
        object_type="house_type",
        model=HouseType,
        fields=HouseTypeIn,
        read="houses.read",
        manage="houses.manage",
        tag="houses",
        search=("code",),
        filters=("active", "is_public", "currency"),
        immutable=("code",),
        before_save=_house_type_defaults,
        description="Modulli uy turlari: maydon, xonalar, asosiy narx va variantlar.",
    )
)

HOUSE_PLANS = resources.register(
    resources.ResourceSpec(
        key="house-plans",
        reference=True,
        object_type="house_plan",
        model=HouseInstallmentPlan,
        fields=HousePlanIn,
        read="houses.read",
        manage="houses.manage",
        tag="houses",
        search=("code",),
        filters=("active", "house_type_id"),
        immutable=("code",),
        before_save=_plan_defaults,
        description="Bo'lib to'lash rejalari: muddat, boshlang'ich to'lov va ustama foizi.",
    )
)


# --- Kalkulyator ---


def installment(
    price: Decimal, *, months: int, down_payment_pct: Decimal, markup_pct: Decimal
) -> dict[str, Decimal | None]:
    """Bo'lib to'lash hisobi (sof funksiya, testlanadi). `months == 0` — to'liq to'lov."""
    price = q2(price)
    if months <= 0:
        return {
            "down_payment": price,
            "financed": ZERO,
            "markup": ZERO,
            "total": price,
            "monthly_payment": None,
            "last_payment": None,
        }
    down = q2(price * down_payment_pct / _HUNDRED)
    financed = price - down
    markup = q2(financed * markup_pct / _HUNDRED)
    to_pay = financed + markup
    # Oylik to'lov pastga yaxlitlanadi, qoldiq tiyinlar oxirgi to'lovga — jami aniq mos keladi.
    monthly = (to_pay / months).quantize(CENT, rounding=ROUND_DOWN)
    last = to_pay - monthly * (months - 1)
    return {
        "down_payment": down,
        "financed": financed,
        "markup": markup,
        "total": price + markup,
        "monthly_payment": monthly,
        "last_payment": last,
    }


async def _type_by_code(
    session: AsyncSession, tenant_id: UUID, code: str, *, public: bool
) -> HouseType:
    query = select(HouseType).where(
        HouseType.tenant_id == tenant_id,
        HouseType.code == code,
        HouseType.active.is_(True),
        HouseType.deleted_at.is_(None),
    )
    if public:
        query = query.where(HouseType.is_public.is_(True))
    house = await session.scalar(query)
    if house is None:
        raise NotFound()
    return house


async def _plan_for(
    session: AsyncSession, tenant_id: UUID, code: str, house: HouseType
) -> HouseInstallmentPlan:
    plan = await session.scalar(
        select(HouseInstallmentPlan).where(
            HouseInstallmentPlan.tenant_id == tenant_id,
            HouseInstallmentPlan.code == code,
            HouseInstallmentPlan.active.is_(True),
            HouseInstallmentPlan.deleted_at.is_(None),
            or_(
                HouseInstallmentPlan.house_type_id.is_(None),
                HouseInstallmentPlan.house_type_id == house.id,
            ),
        )
    )
    if plan is None:
        raise ValidationFailed("lego.unknown_plan")
    return plan


async def calculate(
    session: AsyncSession, tenant_id: UUID, data: HouseCalcIn, lang: str, *, public: bool
) -> dict[str, Any]:
    house = await _type_by_code(session, tenant_id, data.house_type, public=public)
    by_code = {str(o["code"]): o for o in house.options or []}
    chosen = list(dict.fromkeys(data.options))
    unknown = [c for c in chosen if c not in by_code]
    if unknown:
        raise ValidationFailed("lego.unknown_option", details={"options": unknown})
    options = [
        {
            "code": code,
            "name": localized(by_code[code].get("name"), lang),
            "price": format(q2(Decimal(str(by_code[code]["price"]))), "f"),
        }
        for code in chosen
    ]
    price = house.base_price + sum((Decimal(o["price"]) for o in options), ZERO)
    plan = await _plan_for(session, tenant_id, data.plan, house) if data.plan else None
    numbers = installment(
        price,
        months=plan.months if plan else 0,
        down_payment_pct=plan.down_payment_pct if plan else ZERO,
        markup_pct=plan.markup_pct if plan else ZERO,
    )

    def s(value: Decimal | None) -> str | None:
        return None if value is None else format(value, "f")

    return {
        "house_type": house.code,
        "name": localized(house.name, lang),
        "currency": house.currency,
        "base_price": format(q2(house.base_price), "f"),
        "options": options,
        "price": format(q2(price), "f"),
        "plan": plan.code if plan else None,
        "plan_name": localized(plan.name, lang) if plan else None,
        "months": plan.months if plan else 0,
        "down_payment": s(numbers["down_payment"]),
        "financed": s(numbers["financed"]),
        "markup": s(numbers["markup"]),
        "total": s(numbers["total"]),
        "monthly_payment": s(numbers["monthly_payment"]),
        "last_payment": s(numbers["last_payment"]),
    }


# --- Sayt (ommaviy) ---


async def assert_enabled(session: AsyncSession, tenant_id: UUID) -> None:
    """Modul yoqilmagan kompaniya saytida uylar bo'limi yo'q (404, mavjudligi ham oshkor emas)."""
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None or MODULE not in (tenant.enabled_modules or []):
        raise NotFound()


async def public_catalog(session: AsyncSession, tenant_id: UUID, lang: str) -> dict[str, Any]:
    await assert_enabled(session, tenant_id)
    types = (
        await session.scalars(
            select(HouseType)
            .where(
                HouseType.tenant_id == tenant_id,
                HouseType.active.is_(True),
                HouseType.is_public.is_(True),
                HouseType.deleted_at.is_(None),
            )
            .order_by(HouseType.position, HouseType.code)
        )
    ).all()
    codes = {t.id: t.code for t in types}
    plans = (
        await session.scalars(
            select(HouseInstallmentPlan)
            .where(
                HouseInstallmentPlan.tenant_id == tenant_id,
                HouseInstallmentPlan.active.is_(True),
                HouseInstallmentPlan.deleted_at.is_(None),
            )
            .order_by(HouseInstallmentPlan.position, HouseInstallmentPlan.months)
        )
    ).all()
    return {
        "types": [
            {
                "code": t.code,
                "name": localized(t.name, lang),
                "description": localized(t.description, lang),
                "area_m2": format(t.area_m2, "f"),
                "rooms": t.rooms,
                "floors": t.floors,
                "price_from": format(q2(t.base_price), "f"),
                "currency": t.currency,
                "options": [
                    {
                        "code": str(o["code"]),
                        "name": localized(o.get("name"), lang),
                        "price": str(o["price"]),
                    }
                    for o in t.options or []
                ],
                "photos": [public_site.media_url(k) for k in t.photo_keys],
            }
            for t in types
        ],
        "plans": [
            {
                "code": p.code,
                "name": localized(p.name, lang),
                "months": p.months,
                "down_payment_pct": format(p.down_payment_pct, "f"),
                "markup_pct": format(p.markup_pct, "f"),
                "house_type": codes.get(p.house_type_id) if p.house_type_id else None,
            }
            for p in plans
            # Faqat ommaviy turga tegishli (yoki umumiy) rejalar.
            if p.house_type_id is None or p.house_type_id in codes
        ],
    }


def _summary(quote: dict[str, Any], lang: str) -> str:
    cur = quote["currency"]
    parts = [f"{quote['name']} — {fmt_number(quote['price'], lang)} {cur}"]
    if quote["options"]:
        parts.append(", ".join(o["name"] for o in quote["options"]))
    if quote["plan"]:
        parts.append(
            f"{quote['plan_name']}: {fmt_number(quote['down_payment'], lang)} {cur} + "
            f"{quote['months']} × {fmt_number(quote['monthly_payment'], lang)} {cur} "
            f"= {fmt_number(quote['total'], lang)} {cur}"
        )
    return "\n".join(parts)


async def submit_request(
    session: AsyncSession, tenant_id: UUID, body: HouseRequestIn, *, ip: str | None
) -> str:
    """Saytdan uy so'rovi → mijoz + bitim (manba bilan) + bitimga uy qatori. Ma'lumot raqami."""
    await assert_enabled(session, tenant_id)
    quote = await calculate(
        session,
        tenant_id,
        HouseCalcIn(house_type=body.house_type, options=body.options, plan=body.plan),
        body.lang,
        public=True,
    )
    summary = _summary(quote, body.lang)
    message = f"{summary}\n{body.message}" if body.message else summary
    lead = LeadIn(
        kind="house_request",
        name=body.name,
        phone=body.phone,
        email=body.email,
        country=body.country,
        city=body.city,
        message=message[:4000],
        lang=body.lang,
        partner_code=body.partner_code,
        attribution=body.attribution,
        consent=body.consent,
        website=body.website,
    )
    reference = await public_site.submit_lead(session, tenant_id, lead, ip=ip)
    if body.website:
        return reference
    touch = await session.get(Touchpoint, UUID(hex=reference))
    deal = await session.get(Deal, touch.deal_id) if touch and touch.deal_id else None
    if deal is not None and deal.stage_kind == "open" and deal.currency == quote["currency"]:
        await _add_house_item(session, deal, quote, summary)
    await audit.record(
        session,
        tenant_id=tenant_id,
        action="house.requested",
        object_type="deal",
        object_id=deal.id if deal else None,
        new={
            "house_type": quote["house_type"],
            "plan": quote["plan"] or "",
            "total": quote["total"],
        },
    )
    return reference


async def _add_house_item(
    session: AsyncSession, deal: Deal, quote: dict[str, Any], summary: str
) -> None:
    units = set(
        (
            await session.scalars(
                select(Unit.code).where(
                    Unit.tenant_id == deal.tenant_id,
                    Unit.code.in_(("house", "pcs")),
                    Unit.deleted_at.is_(None),
                )
            )
        ).all()
    )
    price = Decimal(quote["price"])
    session.add(
        DealItem(
            tenant_id=deal.tenant_id,
            deal_id=deal.id,
            product_id=None,
            description=summary.split("\n", 1)[0][:500],
            quantity=Decimal(1),
            unit_code="house" if "house" in units else "pcs",
            unit_price=price,
            discount_amount=ZERO,
            cost_price=None,
            total=price,
        )
    )
    await session.flush()
    await deals.recalculate(session, deal)
