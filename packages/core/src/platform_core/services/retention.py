"""Mijozni ushlab qolish (CLAUDE.md 7.16).

Tizim har bir mijozni "taniydi": odatdagi xarid oralig'i, oxirgi buyurtma, odatdagi mahsulot.
Oraliq 1,5 baravardan oshsa — "xavf ostida": menejerga vazifa va (sozlansa) mijozga shaxsiy
taklif. Obyektning keyingi bosqichi (pol → zinapoya → fasad → obodonlashtirish) uchun taklif.
Ko'rsatkichlar: takroriy xarid ulushi, oylik kogortalar, ketish darajasi, xavf ostidagi summa.
"""

from __future__ import annotations

import hashlib
import itertools
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.analytics.metrics import BaseConverter
from platform_core.errors import NotFound, PermissionDenied
from platform_core.i18n import localized, translate
from platform_core.models import Tenant
from platform_core.models.crm import Contact, Deal, DealItem, Product
from platform_core.models.inbox import Conversation
from platform_core.money import ZERO, q2, ratio
from platform_core.rbac import Principal
from platform_core.services import automation, inbox, outbox, settings, tasks
from platform_core.timeutil import local_date, tenant_today

AT_RISK_TRIGGER = "retention.at_risk"


async def recompute_contact(
    session: AsyncSession, tenant: Tenant, contact: Contact, *, config: dict[str, Any], today: date
) -> str | None:
    """Mijoz xotirasi va holatini yangilaydi. Holat o'zgargan bo'lsa — yangi holat."""
    won = (
        await session.scalars(
            select(Deal)
            .where(
                Deal.tenant_id == tenant.id,
                Deal.contact_id == contact.id,
                Deal.stage_kind == "won",
                Deal.deleted_at.is_(None),
            )
            .order_by(Deal.won_at)
        )
    ).all()
    previous = contact.retention_status
    if not won:
        contact.purchase_count = 0
        contact.retention_status = "new"
        return None if previous == "new" else "new"
    to_base = BaseConverter(session, tenant)
    dates = [(d.won_at or d.created_at) for d in won]
    revenue = profit = ZERO
    for deal in won:
        day = local_date(deal.won_at or deal.created_at, tenant.timezone)
        revenue += await to_base(deal.amount, deal.currency, day)
        profit += await to_base(deal.profit_amount, deal.currency, day)
    intervals = [(b - a).days for a, b in itertools.pairwise(dates) if (b - a).days > 0]
    contact.purchase_count = len(won)
    contact.first_purchase_at = dates[0]
    contact.last_purchase_at = dates[-1]
    contact.avg_interval_days = q2(Decimal(sum(intervals)) / len(intervals)) if intervals else None
    contact.lifetime_revenue_base = q2(revenue)
    contact.lifetime_profit_base = q2(profit)

    last = won[-1]
    items = (
        await session.execute(
            select(DealItem.description, DealItem.quantity, DealItem.unit_code).where(
                DealItem.tenant_id == tenant.id,
                DealItem.deal_id == last.id,
                DealItem.deleted_at.is_(None),
            )
        )
    ).all()
    product_counts: Counter[str] = Counter()
    for deal in won:
        for (description,) in (
            await session.execute(
                select(DealItem.description).where(
                    DealItem.deal_id == deal.id, DealItem.deleted_at.is_(None)
                )
            )
        ).all():
            if description:
                product_counts[description] += 1
    paid_on_time = sum(1 for d in won if d.paid_amount >= d.amount)
    contact.memory = {
        "last_order": {
            "date": local_date(dates[-1], tenant.timezone).isoformat(),
            "amount": str(last.amount),
            "currency": last.currency,
            "items": [{"description": d, "quantity": str(q), "unit": u} for d, q, u in items][:10],
        },
        "usual_products": [name for name, _ in product_counts.most_common(3)],
        "payment_habit": "pays_in_full" if paid_on_time == len(won) else "partial",
        "object_stage": (contact.custom_fields or {}).get("object_stage"),
    }

    days_since = (today - local_date(dates[-1], tenant.timezone)).days
    expected = (
        float(contact.avg_interval_days)
        if contact.avg_interval_days
        else float(config["repeat_purchase_days"])
    )
    if days_since > expected * float(config["churn_interval_multiplier"]):
        status = "churned"
    elif days_since > expected * float(config["risk_interval_multiplier"]):
        status = "at_risk"
    else:
        status = "active"
    contact.retention_status = status
    return status if status != previous else None


@outbox.on("deal.stage_changed")
async def on_deal_stage_changed(session: AsyncSession, event: Any) -> None:
    """Yutilgan (yoki yutilgandan qaytarilgan) bitim — mijoz statistikasi darhol yangilanadi.

    Xaridlar soni, birinchi xarid sanasi va LTV yadro ko'rsatkichlariga (yangi mijozlar, CAC)
    kerak, shuning uchun retention moduli o'chiq bo'lsa ham hisoblanadi. Holat o'zgarishiga
    bog'liq ishlar (vazifa, taklif) kunlik `run` da qoladi.
    """
    payload = event.payload
    if "won" not in (payload.get("from_kind"), payload.get("to_kind")):
        return
    contact_id = payload.get("contact_id")
    if not contact_id:
        return
    tenant = await session.get(Tenant, event.tenant_id)
    contact = await session.get(Contact, UUID(contact_id))
    if tenant is None or contact is None or contact.tenant_id != tenant.id:
        return
    config = await settings.get_settings_for(session, tenant.id)
    today = datetime.now(ZoneInfo(tenant.timezone)).date()
    await recompute_contact(session, tenant, contact, config=config, today=today)


async def run(session: AsyncSession, tenant_id: UUID, *, today: date | None = None) -> int:
    """Har kuni: barcha xaridorlar holati; "xavf ostida" ga o'tganlarga vazifa va taklif."""
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None or "retention" not in tenant.enabled_modules:
        return 0
    config = await settings.get_settings_for(session, tenant_id)
    today = today or tenant_today(tenant.timezone)
    buyers = (
        await session.scalars(
            select(Contact).where(
                Contact.tenant_id == tenant_id,
                Contact.deleted_at.is_(None),
                Contact.id.in_(
                    select(Deal.contact_id).where(
                        Deal.tenant_id == tenant_id, Deal.stage_kind == "won"
                    )
                ),
            )
        )
    ).all()
    changed = 0
    for contact in buyers:
        new_status = await recompute_contact(session, tenant, contact, config=config, today=today)
        if new_status is None:
            continue
        changed += 1
        await outbox.emit(
            session,
            tenant_id=tenant_id,
            event_type=f"contact.{new_status}",
            payload={
                "id": str(contact.id),
                "owner_id": str(contact.owner_id) if contact.owner_id else None,
            },
        )
        if new_status == "at_risk":
            await _at_risk_actions(session, tenant, contact, config)
    await session.flush()
    return changed


async def _at_risk_actions(
    session: AsyncSession, tenant: Tenant, contact: Contact, config: dict[str, Any]
) -> None:
    memory = contact.memory or {}
    last = memory.get("last_order") or {}
    items = ", ".join(memory.get("usual_products") or [])
    if await automation.has_rules(session, tenant.id, AT_RISK_TRIGGER):
        # Vazifa (muddat, mas'ul, matn) — `automation_rules` dan, tenant sozlaydi.
        await automation.run_inline(
            session,
            tenant,
            AT_RISK_TRIGGER,
            {
                "id": contact.id,
                "contact_id": contact.id,
                "owner_id": contact.owner_id,
                "full_name": contact.full_name,
                "retention_status": contact.retention_status,
                "purchase_count": contact.purchase_count,
                "last_order_date": last.get("date", "—"),
                "items": items,
                "amount": last.get("amount", ""),
            },
            entity_key=str(contact.id),
        )
    else:
        # Qoidasi hali qo'shilmagan kompaniya (`make prod-reapply-template` gacha) — eski xatti-harakat.
        await tasks.create_auto_task(
            session,
            tenant_id=tenant.id,
            title=f"Xavf ostida: {contact.full_name} (oxirgi xarid {last.get('date', '—')})",
            description=translate(
                "retention.task_hint",
                tenant.default_language,
                {"items": items, "amount": last.get("amount", "")},
            ),
            assignee_id=contact.owner_id,
            due_at=datetime.now(UTC) + timedelta(days=1),
            kind="retention",
            contact_id=contact.id,
            dedupe_key=f"retention:{contact.id}",
        )
    offer = config.get("retention_offer")
    if not offer or not contact.consent_marketing:
        return
    conversation = (
        await session.scalars(
            select(Conversation)
            .where(
                Conversation.tenant_id == tenant.id,
                Conversation.contact_id == contact.id,
                Conversation.deleted_at.is_(None),
            )
            .order_by(Conversation.last_message_at.desc().nulls_last())
        )
    ).first()
    if conversation is None:
        return
    lang = contact.language or tenant.default_language
    text = localized(offer, lang).format_map(
        {
            "name": contact.full_name,
            "last_date": last.get("date", ""),
            "items": ", ".join(memory.get("usual_products") or []),
        }
    )
    await inbox.send_automatic(session, conversation=conversation, text=text, author_kind="system")


async def next_stage_offers(session: AsyncSession, tenant_id: UUID) -> int:
    """Obyektning keyingi bosqichi uchun taklif vazifasi (yetkazilgandan 14 kun o'tgach)."""
    config = await settings.get_settings_for(session, tenant_id)
    stages: list[str] = list(config.get("object_stages") or [])
    if not stages:
        return 0
    since = datetime.now(UTC) - timedelta(days=14)
    contacts_rows = (
        await session.scalars(
            select(Contact).where(
                Contact.tenant_id == tenant_id,
                Contact.last_purchase_at.is_not(None),
                Contact.last_purchase_at < since,
                Contact.deleted_at.is_(None),
            )
        )
    ).all()
    created = 0
    for contact in contacts_rows:
        current = (contact.custom_fields or {}).get("object_stage")
        if current not in stages or stages.index(current) == len(stages) - 1:
            continue
        next_stage = stages[stages.index(current) + 1]
        task_id = await tasks.create_auto_task(
            session,
            tenant_id=tenant_id,
            title=f"Keyingi bosqich taklifi ({next_stage}): {contact.full_name}",
            assignee_id=contact.owner_id,
            due_at=datetime.now(UTC) + timedelta(days=1),
            kind="retention",
            contact_id=contact.id,
            dedupe_key=f"next_stage:{contact.id}:{next_stage}",
        )
        created += 1 if task_id else 0
    return created


async def recommendations(
    session: AsyncSession, principal: Principal, contact_id: UUID, limit: int = 5
) -> list[dict[str, Any]]:
    """ "Shu mijozga o'xshash mijozlar nima olgan": bir xil mahsulot olganlar yana nimani olgan."""
    from platform_core import resources
    from platform_core.services.contacts import CONTACTS

    contact = await resources.load(session, principal, CONTACTS, contact_id)
    bought = set(
        (
            await session.scalars(
                select(DealItem.product_id)
                .join(Deal, Deal.id == DealItem.deal_id)
                .where(
                    Deal.tenant_id == principal.tenant_id,
                    Deal.contact_id == contact.id,
                    Deal.stage_kind == "won",
                    DealItem.product_id.is_not(None),
                )
            )
        ).all()
    )
    if not bought:
        return []
    peers = (
        select(Deal.contact_id)
        .join(DealItem, DealItem.deal_id == Deal.id)
        .where(
            Deal.tenant_id == principal.tenant_id,
            Deal.stage_kind == "won",
            DealItem.product_id.in_(bought),
            Deal.contact_id != contact.id,
        )
    )
    rows = (
        await session.execute(
            select(DealItem.product_id, func.count(func.distinct(Deal.contact_id)).label("buyers"))
            .join(Deal, Deal.id == DealItem.deal_id)
            .where(
                Deal.tenant_id == principal.tenant_id,
                Deal.stage_kind == "won",
                Deal.contact_id.in_(peers),
                DealItem.product_id.is_not(None),
                DealItem.product_id.not_in(bought),
            )
            .group_by(DealItem.product_id)
            .order_by(func.count(func.distinct(Deal.contact_id)).desc())
            .limit(limit)
        )
    ).all()
    names: dict[UUID, Any] = dict(
        (
            await session.execute(
                select(Product.id, Product.name).where(Product.id.in_([r[0] for r in rows]))
            )
        ).all()
    )
    return [
        {
            "product_id": str(pid),
            "name": localized(names.get(pid) if pid else None, principal.locale),
            "buyers": int(count),
        }
        for pid, count in rows
    ]


async def metrics(session: AsyncSession, principal: Principal, months: int = 6) -> dict[str, Any]:
    """Takroriy xarid ulushi, kogortalar, ketish darajasi, xavf ostidagi summa."""
    if not principal.can("retention.read"):
        raise PermissionDenied()
    tenant = await session.get(Tenant, principal.tenant_id)
    if tenant is None:
        raise NotFound()
    rows = (
        await session.execute(
            select(
                Contact.retention_status,
                func.count(),
                func.coalesce(func.sum(Contact.lifetime_revenue_base), 0),
            )
            .where(
                Contact.tenant_id == tenant.id,
                Contact.purchase_count > 0,
                Contact.deleted_at.is_(None),
            )
            .group_by(Contact.retention_status)
        )
    ).all()
    by_status = {status: (int(count), Decimal(total)) for status, count, total in rows}
    buyers = sum(c for c, _ in by_status.values())
    repeat = int(
        await session.scalar(
            select(func.count()).where(
                Contact.tenant_id == tenant.id,
                Contact.purchase_count >= 2,
                Contact.deleted_at.is_(None),
            )
        )
        or 0
    )
    won = (
        await session.execute(
            select(Deal.contact_id, Deal.won_at).where(
                Deal.tenant_id == tenant.id, Deal.stage_kind == "won", Deal.contact_id.is_not(None)
            )
        )
    ).all()
    first: dict[UUID, date] = {}
    active_months: dict[UUID, set[str]] = {}
    for contact_id, won_at in won:
        if won_at is None or contact_id is None:
            continue
        day = local_date(won_at, tenant.timezone)
        if contact_id not in first or day < first[contact_id]:
            first[contact_id] = day
        active_months.setdefault(contact_id, set()).add(day.strftime("%Y-%m"))
    today = tenant_today(tenant.timezone)
    cohorts = []
    for offset in range(months, 0, -1):
        month = (today.replace(day=1) - timedelta(days=30 * offset)).replace(day=1)
        key = month.strftime("%Y-%m")
        members = [c for c, d in first.items() if d.strftime("%Y-%m") == key]
        current_key = today.strftime("%Y-%m")
        retained = [
            c
            for c in members
            if current_key in active_months.get(c, set())
            or any(m > key for m in active_months.get(c, set()))
        ]
        cohorts.append(
            {
                "cohort": key,
                "customers": len(members),
                "returned": len(retained),
                "rate": _s(ratio(len(retained), len(members))),
            }
        )
    at_risk_count, at_risk_value = by_status.get("at_risk", (0, ZERO))
    churned, _ = by_status.get("churned", (0, ZERO))
    return {
        "currency": tenant.base_currency,
        "buyers": buyers,
        "repeat_share": _s(ratio(repeat, buyers)),
        "churn_rate": _s(ratio(churned, buyers)),
        "at_risk": {"count": at_risk_count, "lifetime_revenue": str(q2(at_risk_value))},
        "by_status": {k: v[0] for k, v in by_status.items()},
        "cohorts": cohorts,
    }


def _s(value: Decimal | None) -> str | None:
    return None if value is None else str(value)


async def audience(session: AsyncSession, principal: Principal, kind: str) -> list[str]:
    """Sotuv → marketing: reklama auditoriyasi (SHA-256 telefonlar), faqat rozilik berganlar."""
    if not (principal.can("retention.manage") or principal.can("ads.manage")):
        raise PermissionDenied()
    query = select(Contact.phone).where(
        Contact.tenant_id == principal.tenant_id,
        Contact.deleted_at.is_(None),
        Contact.consent_marketing.is_(True),
        Contact.phone.is_not(None),
    )
    if kind == "buyers":
        query = query.where(Contact.purchase_count > 0)
    elif kind in {"at_risk", "churned"}:
        query = query.where(Contact.retention_status == kind)
    elif kind == "leads":
        query = query.where(Contact.purchase_count == 0)
    else:
        from platform_core.errors import ValidationFailed

        raise ValidationFailed("retention.unknown_audience")
    phones = (await session.scalars(query)).all()
    return [hashlib.sha256(p.lstrip("+").encode()).hexdigest() for p in phones if p]
