"""Bitimlar (CLAUDE.md 7.1, 7.5, 8): bosqichlar, pozitsiyalar, foyda, chegirma tasdig'i.

Bitim foydasi = sotuv − tannarx − chegirma − keshbek − yetkazish (CLAUDE.md 8).
Bosqich o'zgarishi faqat `move_stage` orqali: "yo'qotildi" sababi majburiy, tarix yoziladi,
`deal.stage_changed` hodisasi chiqadi.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict, NotFound, ValidationFailed
from platform_core.i18n import localized
from platform_core.models import Tenant
from platform_core.models.crm import (
    Contact,
    Deal,
    DealItem,
    DealStageHistory,
    LostReason,
    Pipeline,
    PipelineStage,
    Task,
)
from platform_core.money import ZERO, q2
from platform_core.rbac import Principal
from platform_core.schemas.crm import DealIn, LostReasonIn, PipelineIn, StageIn, TimelineEntry
from platform_core.services import (
    approvals,
    audit,
    catalog,
    contacts,
    outbox,
    settings,
    tasks,
)

PIPELINES = resources.register(
    resources.ResourceSpec(
        key="pipelines",
        reference=True,
        object_type="pipeline",
        model=Pipeline,
        fields=PipelineIn,
        read="tenant.read",
        manage="tenant.manage",
        tag="settings",
        filters=("kind",),
        immutable=("code",),
    )
)

STAGES = resources.register(
    resources.ResourceSpec(
        key="pipeline-stages",
        reference=True,
        object_type="pipeline_stage",
        model=PipelineStage,
        fields=StageIn,
        read="tenant.read",
        manage="tenant.manage",
        tag="settings",
        filters=("pipeline_id", "kind"),
        immutable=("pipeline_id", "code"),
    )
)

LOST_REASONS = resources.register(
    resources.ResourceSpec(
        key="lost-reasons",
        reference=True,
        object_type="lost_reason",
        model=LostReason,
        fields=LostReasonIn,
        read="tenant.read",
        manage="tenant.manage",
        tag="settings",
        filters=("category", "active"),
        immutable=("code",),
    )
)


async def _tenant(session: AsyncSession, tenant_id: UUID) -> Tenant:
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        raise NotFound()
    return tenant


async def default_pipeline(
    session: AsyncSession, tenant_id: UUID, kind: str | None = None
) -> Pipeline:
    query = select(Pipeline).where(Pipeline.tenant_id == tenant_id, Pipeline.deleted_at.is_(None))
    if kind is not None:
        query = query.where(Pipeline.kind == kind)
    pipeline = (
        await session.scalars(query.order_by(Pipeline.is_default.desc(), Pipeline.position))
    ).first()
    if pipeline is None:
        raise ValidationFailed("deals.no_pipeline")
    return pipeline


async def get_stage(session: AsyncSession, tenant_id: UUID, stage_id: UUID) -> PipelineStage:
    stage = await session.scalar(
        select(PipelineStage).where(
            PipelineStage.tenant_id == tenant_id,
            PipelineStage.id == stage_id,
            PipelineStage.deleted_at.is_(None),
        )
    )
    if stage is None:
        raise ValidationFailed("validation.invalid_reference", details={"field": "stage_id"})
    return stage


async def first_open_stage(
    session: AsyncSession, tenant_id: UUID, pipeline_id: UUID
) -> PipelineStage:
    stage = (
        await session.scalars(
            select(PipelineStage)
            .where(
                PipelineStage.tenant_id == tenant_id,
                PipelineStage.pipeline_id == pipeline_id,
                PipelineStage.kind == "open",
                PipelineStage.deleted_at.is_(None),
            )
            .order_by(PipelineStage.position)
        )
    ).first()
    if stage is None:
        raise ValidationFailed("deals.no_open_stage")
    return stage


async def stage_by_code(
    session: AsyncSession, tenant_id: UUID, pipeline_id: UUID, code: str
) -> PipelineStage | None:
    stage: PipelineStage | None = await session.scalar(
        select(PipelineStage).where(
            PipelineStage.tenant_id == tenant_id,
            PipelineStage.pipeline_id == pipeline_id,
            PipelineStage.code == code,
            PipelineStage.deleted_at.is_(None),
        )
    )
    return stage


def compute_profit(deal: Deal) -> Decimal:
    """Foyda = sotuv − tannarx − chegirma − keshbek − yetkazish (sotuv = chegirmadan oldin)."""
    return q2(
        deal.gross_amount
        - deal.cost_amount
        - deal.discount_amount
        - deal.cashback_amount
        - deal.delivery_cost
    )


async def _before_save(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Deal | None
) -> dict[str, Any]:
    if existing is None:
        tenant = await _tenant(session, principal.tenant_id)
        if data.get("stage_id"):
            stage = await get_stage(session, principal.tenant_id, data["stage_id"])
            if data.get("pipeline_id") and data["pipeline_id"] != stage.pipeline_id:
                raise ValidationFailed("deals.stage_pipeline_mismatch")
            if stage.kind != "open":
                raise ValidationFailed("deals.create_in_closed_stage")
            data["pipeline_id"] = stage.pipeline_id
        else:
            pipeline_id = (
                data.get("pipeline_id") or (await default_pipeline(session, principal.tenant_id)).id
            )
            stage = await first_open_stage(session, principal.tenant_id, pipeline_id)
            data["pipeline_id"] = pipeline_id
            data["stage_id"] = stage.id
        data["stage_kind"] = "open"
        data["currency"] = data.get("currency") or tenant.base_currency
        if data.get("contact_id"):
            contact = await resources.load(
                session, principal, contacts.CONTACTS, data["contact_id"]
            )
            data.setdefault("source_id", None)
            data["source_id"] = data["source_id"] or contact.source_id
            data["client_kind"] = data.get("client_kind") or contact.kind
            data["company_id"] = data.get("company_id") or contact.company_id
            data["partner_id"] = contact.partner_id
        data["profit_amount"] = q2(
            ZERO - data.get("cashback_amount", ZERO) - data.get("delivery_cost", ZERO)
        )
    elif {"delivery_cost", "cashback_amount"} & set(data):
        existing.delivery_cost = data.get("delivery_cost", existing.delivery_cost)
        existing.cashback_amount = data.get("cashback_amount", existing.cashback_amount)
        data["profit_amount"] = compute_profit(existing)
    return data


async def _after_save(
    session: AsyncSession, principal: Principal, deal: Deal, changes: dict[str, Any], created: bool
) -> None:
    if created:
        stage = await get_stage(session, deal.tenant_id, deal.stage_id)
        session.add(
            DealStageHistory(
                tenant_id=deal.tenant_id,
                deal_id=deal.id,
                to_stage_id=deal.stage_id,
                to_kind="open",
                milestone=stage.milestone,
                created_by=principal.membership_id,
            )
        )
        await session.flush()


async def _deal_names(
    session: AsyncSession, principal: Principal, items: list[dict[str, Any]]
) -> None:
    ids = {i["contact_id"] for i in items if i.get("contact_id")}
    names = (
        dict(
            (
                await session.execute(
                    select(Contact.id, Contact.full_name).where(Contact.id.in_(ids))
                )
            ).all()
        )
        if ids
        else {}
    )
    stage_ids = {i["stage_id"] for i in items if i.get("stage_id")}
    stages = (
        dict(
            (
                await session.execute(
                    select(PipelineStage.id, PipelineStage.code).where(
                        PipelineStage.id.in_(stage_ids)
                    )
                )
            ).all()
        )
        if stage_ids
        else {}
    )
    for item in items:
        item["contact_name"] = names.get(item.get("contact_id"))  # type: ignore[arg-type]
        item["stage_code"] = stages.get(item.get("stage_id"))  # type: ignore[arg-type]


DEALS = resources.register(
    resources.ResourceSpec(
        key="deals",
        object_type="deal",
        model=Deal,
        fields=DealIn,
        read="deals.read",
        manage="deals.manage",
        tag="deals",
        owner_field="owner_id",
        search=("title",),
        filters=(
            "pipeline_id",
            "stage_id",
            "stage_kind",
            "owner_id",
            "contact_id",
            "company_id",
            "source_id",
            "partner_id",
            "market",
            "client_kind",
            "approval_status",
            "tags",
            "tender_id",
        ),
        ranges=("created_at", "won_at", "expected_close_on", "next_step_at"),
        readonly={
            "stage_kind": str,
            "partner_id": UUID,
            "gross_amount": Decimal,
            "discount_amount": Decimal,
            "amount": Decimal,
            "cost_amount": Decimal,
            "profit_amount": Decimal,
            "quantity_total": Decimal,
            "paid_amount": Decimal,
            "next_step": str,
            "next_step_at": datetime,
            "first_contact_at": datetime,
            "won_at": datetime,
            "lost_at": datetime,
            "closed_at": datetime,
            "lost_reason_id": UUID,
            "lost_note": str,
            "approval_status": str,
            "script_progress": dict[str, Any],
            "tender_id": UUID,
            "contact_name": str,
            "stage_code": str,
        },
        immutable=("pipeline_id", "stage_id", "currency"),
        decorate=_deal_names,
        custom_fields_entity="deal",
        before_save=_before_save,
        after_save=_after_save,
    )
)

# Bitimni "yutildi" ga o'tkazishdan oldingi tekshiruvlar (masalan, qarz limiti — 5-qadam).
WonGuard = Callable[[AsyncSession, Deal], Awaitable[None]]
WON_GUARDS: list[WonGuard] = []


async def load_deal(
    session: AsyncSession, principal: Principal, deal_id: UUID, *, manage: bool = False
) -> Deal:
    deal: Deal = await resources.load(
        session,
        principal,
        DEALS,
        deal_id,
        permission=DEALS.manage if manage else DEALS.read,
        for_update=manage,
    )
    return deal


async def move_stage(
    session: AsyncSession,
    principal: Principal,
    deal_id: UUID,
    *,
    stage_id: UUID,
    lost_reason_id: UUID | None = None,
    lost_note: str | None = None,
    enforce_next_step: bool = False,
) -> Deal:
    """`enforce_next_step` — xodim qo'lda o'tkazganda (API): tenant sozlamasi
    `next_step_required` yoqilgan bo'lsa, ochiq bosqichga faqat kelajakdagi keyingi qadam bilan."""
    deal = await load_deal(session, principal, deal_id, manage=True)
    stage = await get_stage(session, principal.tenant_id, stage_id)
    if stage.id == deal.stage_id:
        return deal
    if (
        enforce_next_step
        and stage.kind == "open"
        and (deal.next_step_at is None or deal.next_step_at <= datetime.now(UTC))
        and await settings.get_value(session, principal.tenant_id, "next_step_required")
    ):
        raise ValidationFailed("deals.next_step_required")
    if stage.kind == "lost":
        if lost_reason_id is None:
            raise ValidationFailed("deals.lost_reason_required")
        reason = await session.scalar(
            select(LostReason).where(
                LostReason.tenant_id == principal.tenant_id,
                LostReason.id == lost_reason_id,
                LostReason.deleted_at.is_(None),
                LostReason.active.is_(True),
            )
        )
        if reason is None:
            raise ValidationFailed(
                "validation.invalid_reference", details={"field": "lost_reason_id"}
            )
    if stage.kind == "won":
        if deal.approval_status in {"pending", "rejected"}:
            raise Conflict("deals.approval_pending")
        for guard in WON_GUARDS:
            await guard(session, deal)

    now = datetime.now(UTC)
    old_stage_id, old_kind = deal.stage_id, deal.stage_kind
    old_stage = await session.get(PipelineStage, old_stage_id) if old_stage_id else None
    # Voronkada oldinga siljish (bosqichni chetlab o'tsa ham) = mijoz bilan bog'lanilgan.
    moved_forward = (
        old_stage is not None
        and old_stage.pipeline_id == stage.pipeline_id
        and stage.position > old_stage.position
    )
    deal.pipeline_id = stage.pipeline_id
    deal.stage_id = stage.id
    deal.stage_kind = stage.kind
    if stage.kind == "won":
        deal.won_at, deal.lost_at, deal.closed_at = now, None, now
        deal.lost_reason_id, deal.lost_note = None, None
    elif stage.kind == "lost":
        deal.lost_at, deal.won_at, deal.closed_at = now, None, now
        deal.lost_reason_id, deal.lost_note = lost_reason_id, lost_note
    else:
        if old_kind != "open":
            deal.won_at = deal.lost_at = deal.closed_at = None
            deal.lost_reason_id = None
        if deal.first_contact_at is None and (stage.milestone is not None or moved_forward):
            deal.first_contact_at = now
            await tasks.settle_deal_tasks(session, deal.tenant_id, deal.id, reason="first_contact")
    if stage.kind in ("won", "lost") and old_kind == "open":
        await tasks.settle_deal_tasks(session, deal.tenant_id, deal.id, reason="closed")
    session.add(
        DealStageHistory(
            tenant_id=deal.tenant_id,
            deal_id=deal.id,
            from_stage_id=old_stage_id,
            to_stage_id=stage.id,
            from_kind=old_kind,
            to_kind=stage.kind,
            milestone=stage.milestone,
            created_by=principal.membership_id,
        )
    )
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="deal.stage_changed",
        object_type="deal",
        object_id=deal.id,
        old={"stage_id": str(old_stage_id), "kind": old_kind},
        new={
            "stage_id": str(stage.id),
            "kind": stage.kind,
            "lost_reason_id": str(lost_reason_id or ""),
        },
    )
    payload = {
        "id": str(deal.id),
        "from_stage_id": str(old_stage_id),
        "to_stage_id": str(stage.id),
        "from_kind": old_kind,
        "to_kind": stage.kind,
        "to_code": stage.code,
        "milestone": stage.milestone,
        "owner_id": str(deal.owner_id) if deal.owner_id else None,
        "contact_id": str(deal.contact_id) if deal.contact_id else None,
    }
    await outbox.emit(
        session, tenant_id=deal.tenant_id, event_type="deal.stage_changed", payload=payload
    )
    if stage.kind in {"won", "lost"} and old_kind != stage.kind:
        await outbox.emit(
            session, tenant_id=deal.tenant_id, event_type=f"deal.{stage.kind}", payload=payload
        )
    return deal


async def mark_first_contact(session: AsyncSession, deal: Deal) -> None:
    if deal.first_contact_at is None:
        deal.first_contact_at = datetime.now(UTC)
        await tasks.settle_deal_tasks(session, deal.tenant_id, deal.id, reason="first_contact")
        await session.flush()


async def set_next_step(
    session: AsyncSession,
    principal: Principal,
    deal_id: UUID,
    *,
    title: str,
    due_at: datetime,
    kind: str = "follow_up",
) -> Deal:
    """Keyingi qadam aniq sana bilan (7.17). Oldingi "keyingi qadam" vazifasi yopiladi."""
    deal = await load_deal(session, principal, deal_id, manage=True)
    if deal.stage_kind != "open":
        raise Conflict("deals.closed")
    key = f"deal:{deal.id}:next_step"
    await tasks.cancel_auto_tasks(session, deal.tenant_id, key)
    deal.next_step, deal.next_step_at = title, due_at
    await session.flush()
    await tasks.create_auto_task(
        session,
        tenant_id=deal.tenant_id,
        title=title,
        assignee_id=deal.owner_id,
        due_at=due_at,
        kind=kind,
        contact_id=deal.contact_id,
        deal_id=deal.id,
        source="auto",
        dedupe_key=key,
    )
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="deal.next_step_set",
        object_type="deal",
        object_id=deal.id,
        new={"title": title, "due_at": due_at.isoformat()},
    )
    return deal


async def rethink(
    session: AsyncSession,
    principal: Principal,
    deal_id: UUID,
    *,
    note: str | None,
    days: int | None,
) -> Deal:
    """Mijoz "o'ylab ko'raman" dedi: avtomatik eslatma. Muddat — menejer bergan kun, aks holda
    `manual.deal_rethink` qoidasidan (tenant sozlaydi), qoida yo'q bo'lsa — sozlamadagi kunlar."""
    from platform_core.services import automation

    if days:
        delay = timedelta(days=days)
    else:
        minutes = await automation.action_minutes(
            session, principal.tenant_id, "manual.deal_rethink"
        )
        delay = (
            timedelta(minutes=minutes)
            if minutes is not None
            else timedelta(
                days=int(
                    await settings.get_value(session, principal.tenant_id, "rethink_reminder_days")
                )
            )
        )
    deal = await load_deal(session, principal, deal_id, manage=True)
    title = (note or "").strip() or f"↻ {deal.title}"
    return await set_next_step(
        session,
        principal,
        deal_id,
        title=title,
        due_at=datetime.now(UTC) + delay,
        kind="follow_up",
    )


# --- Pozitsiyalar va foyda ---


async def list_items(session: AsyncSession, principal: Principal, deal_id: UUID) -> list[DealItem]:
    await load_deal(session, principal, deal_id)
    rows = await session.scalars(
        select(DealItem)
        .where(
            DealItem.tenant_id == principal.tenant_id,
            DealItem.deal_id == deal_id,
            DealItem.deleted_at.is_(None),
        )
        .order_by(DealItem.position, DealItem.id)
    )
    return list(rows.all())


async def recalculate(session: AsyncSession, deal: Deal) -> None:
    items = (
        await session.scalars(
            select(DealItem).where(
                DealItem.tenant_id == deal.tenant_id,
                DealItem.deal_id == deal.id,
                DealItem.deleted_at.is_(None),
            )
        )
    ).all()
    gross = sum((q2(i.quantity * i.unit_price) for i in items), ZERO)
    discount = sum((i.discount_amount for i in items), ZERO)
    cost = sum((q2(i.quantity * i.cost_price) for i in items if i.cost_price is not None), ZERO)
    area_units = {
        code
        for code in {i.unit_code for i in items}
        if await catalog.unit_kind(session, deal.tenant_id, code) == "area"
    }
    deal.gross_amount = q2(gross)
    deal.discount_amount = q2(discount)
    deal.amount = q2(gross - discount)
    deal.cost_amount = q2(cost)
    deal.quantity_total = sum((i.quantity for i in items if i.unit_code in area_units), ZERO)
    deal.profit_amount = compute_profit(deal)
    await session.flush()
    await _check_approval(session, deal, items)


async def _check_approval(session: AsyncSession, deal: Deal, items: Any) -> None:
    """Chegirma chegaradan katta yoki narx minimaldan past bo'lsa — rahbar tasdig'i kerak."""
    max_pct = Decimal(str(await settings.get_value(session, deal.tenant_id, "max_discount_pct")))
    violations: list[dict[str, str]] = []
    if deal.gross_amount > 0:
        pct = deal.discount_amount / deal.gross_amount * 100
        if pct > max_pct:
            violations.append({"kind": "discount", "pct": str(q2(pct)), "max": str(max_pct)})
    for item in items:
        if item.product_id is None:
            continue
        price = await catalog.price_for(session, deal.tenant_id, item.product_id, deal.currency)
        if price is not None and price.min_price is not None:
            net_unit = (item.quantity * item.unit_price - item.discount_amount) / item.quantity
            if net_unit < price.min_price:
                violations.append({"kind": "below_price", "item_id": str(item.id)})
    kinds = ("discount", "below_price")
    if not violations:
        if deal.approval_status != "none":
            await approvals.cancel_pending(session, deal.tenant_id, deal.id, kinds)
            deal.approval_status = "none"
            await session.flush()
        return
    kind = "below_price" if any(v["kind"] == "below_price" for v in violations) else "discount"
    deal.approval_status = "pending"
    await session.flush()
    await approvals.request(
        session,
        tenant_id=deal.tenant_id,
        kind=kind,
        object_type="deal",
        object_id=deal.id,
        requested_by=deal.owner_id,
        reason=deal.title,
        payload={
            "violations": violations,
            "gross": str(deal.gross_amount),
            "discount": str(deal.discount_amount),
            "amount": str(deal.amount),
            "currency": deal.currency,
        },
    )


@approvals.handler("discount")
@approvals.handler("below_price")
async def _on_deal_decision(
    session: AsyncSession, approval: Any, approved: bool, decided_by: UUID | None
) -> None:
    deal = await session.scalar(
        select(Deal).where(Deal.tenant_id == approval.tenant_id, Deal.id == approval.object_id)
    )
    if deal is not None:
        deal.approval_status = "approved" if approved else "rejected"
        await session.flush()


async def _item_defaults(
    session: AsyncSession, principal: Principal, deal: Deal, data: dict[str, Any]
) -> dict[str, Any]:
    if data.get("product_id"):
        product = await catalog.get_product(session, principal.tenant_id, data["product_id"])
        data["unit_code"] = data.get("unit_code") or product.unit_code
        data["description"] = data.get("description") or localized(product.name)
        if data.get("unit_price") is None:
            price = await catalog.price_for(session, principal.tenant_id, product.id, deal.currency)
            if price is None:
                raise ValidationFailed("deals.no_price", details={"product_id": str(product.id)})
            data["unit_price"] = price.amount
        if data.get("cost_price") is None:
            data["cost_price"] = await catalog.latest_cost(
                session, principal.tenant_id, product.id, deal.currency
            )
    if not data.get("unit_code"):
        raise ValidationFailed("validation.invalid", details={"field": "unit_code"})
    if data.get("unit_price") is None:
        raise ValidationFailed("validation.invalid", details={"field": "unit_price"})
    if not await catalog.unit_exists(session, principal.tenant_id, data["unit_code"]):
        raise ValidationFailed("catalog.unknown_unit", details={"unit": data["unit_code"]})
    gross = q2(data["quantity"] * data["unit_price"])
    if data.get("discount_amount", ZERO) > gross:
        raise ValidationFailed("deals.discount_too_large")
    data["total"] = q2(gross - data.get("discount_amount", ZERO))
    return data


async def add_item(
    session: AsyncSession, principal: Principal, deal_id: UUID, data: dict[str, Any]
) -> DealItem:
    deal = await load_deal(session, principal, deal_id, manage=True)
    if deal.stage_kind != "open":
        raise Conflict("deals.closed")
    explicit_cost = data.get("cost_price") is not None
    resources.assert_sensitive_write(principal, {"cost_price": 1} if explicit_cost else {})
    data = await _item_defaults(session, principal, deal, dict(data))
    item = DealItem(
        tenant_id=principal.tenant_id,
        deal_id=deal.id,
        created_by=principal.membership_id,
        **data,
    )
    session.add(item)
    await session.flush()
    await recalculate(session, deal)
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="deal.item_added",
        object_type="deal",
        object_id=deal.id,
        new={
            "item_id": str(item.id),
            **_item_ref(item),
            "quantity": str(item.quantity),
            "unit_price": str(item.unit_price),
        },
    )
    await outbox.emit(
        session,
        tenant_id=deal.tenant_id,
        event_type="deal.items_changed",
        payload={"id": str(deal.id)},
    )
    return item


async def add_system_item(
    session: AsyncSession, deal: Deal, product_id: UUID, quantity: Decimal
) -> DealItem | None:
    """Tizim nomidan qator (sayt formasi: mijoz tanlagan mahsulot va hajm).

    Narx — ochiq narx ro'yxatidan, tannarx — oxirgi tannarx. Narxi yo'q mahsulot qo'shilmaydi
    (summani o'ylab topmaymiz); menejer keyin o'zi to'ldiradi.
    """
    if deal.stage_kind != "open" or quantity <= 0:
        return None
    product = await catalog.get_product(session, deal.tenant_id, product_id)
    price = await catalog.price_for(session, deal.tenant_id, product.id, deal.currency)
    if price is None:
        return None
    item = DealItem(
        tenant_id=deal.tenant_id,
        deal_id=deal.id,
        product_id=product.id,
        description=localized(product.name),
        quantity=quantity,
        unit_code=product.unit_code,
        unit_price=price.amount,
        discount_amount=ZERO,
        cost_price=await catalog.latest_cost(session, deal.tenant_id, product.id, deal.currency),
        total=q2(quantity * price.amount),
    )
    session.add(item)
    await session.flush()
    await recalculate(session, deal)
    await outbox.emit(
        session,
        tenant_id=deal.tenant_id,
        event_type="deal.items_changed",
        payload={"id": str(deal.id)},
    )
    return item


async def _load_item(
    session: AsyncSession, principal: Principal, deal: Deal, item_id: UUID
) -> DealItem:
    item = await session.scalar(
        select(DealItem)
        .where(
            DealItem.tenant_id == principal.tenant_id,
            DealItem.deal_id == deal.id,
            DealItem.id == item_id,
            DealItem.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if item is None:
        raise NotFound()
    return item


async def update_item(
    session: AsyncSession,
    principal: Principal,
    deal_id: UUID,
    item_id: UUID,
    changes: dict[str, Any],
) -> DealItem:
    deal = await load_deal(session, principal, deal_id, manage=True)
    if deal.stage_kind != "open":
        raise Conflict("deals.closed")
    resources.assert_sensitive_write(principal, changes)
    item = await _load_item(session, principal, deal, item_id)
    merged = {
        "product_id": item.product_id,
        "description": item.description,
        "quantity": item.quantity,
        "unit_code": item.unit_code,
        "unit_price": item.unit_price,
        "discount_amount": item.discount_amount,
        "cost_price": item.cost_price,
        "position": item.position,
        **{k: v for k, v in changes.items() if v is not None},
    }
    merged = await _item_defaults(session, principal, deal, merged)
    for key, value in merged.items():
        setattr(item, key, value)
    await session.flush()
    await recalculate(session, deal)
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="deal.item_updated",
        object_type="deal",
        object_id=deal.id,
        new={
            "item_id": str(item.id),
            **_item_ref(item),
            **{k: str(v) for k, v in changes.items()},
        },
    )
    return item


async def remove_item(
    session: AsyncSession, principal: Principal, deal_id: UUID, item_id: UUID
) -> None:
    deal = await load_deal(session, principal, deal_id, manage=True)
    if deal.stage_kind != "open":
        raise Conflict("deals.closed")
    item = await _load_item(session, principal, deal, item_id)
    item.deleted_at = datetime.now(UTC)
    await session.flush()
    await recalculate(session, deal)
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="deal.item_removed",
        object_type="deal",
        object_id=deal.id,
        new={"item_id": str(item.id), **_item_ref(item), "quantity": str(item.quantity)},
    )


def _item_ref(item: DealItem) -> dict[str, str]:
    """Tarixda pozitsiya qaysi mahsulot ekani ko'rinsin (faqat miqdor va narx hech narsa demaydi)."""
    ref: dict[str, str] = {}
    if item.product_id is not None:
        ref["product_id"] = str(item.product_id)
    elif item.description:
        ref["description"] = item.description
    return ref


def item_out(principal: Principal, item: DealItem) -> dict[str, Any]:
    data = {
        "id": item.id,
        "deal_id": item.deal_id,
        "product_id": item.product_id,
        "description": item.description,
        "quantity": item.quantity,
        "unit_code": item.unit_code,
        "unit_price": item.unit_price,
        "discount_amount": item.discount_amount,
        "total": item.total,
        "cost_price": item.cost_price,
        "position": item.position,
    }
    return resources.strip_sensitive(principal, data)


async def kanban(
    session: AsyncSession, principal: Principal, pipeline_id: UUID | None = None
) -> dict[str, Any]:
    """Kanban: har bir bosqichdagi bitimlar soni va summasi (doira hisobga olinadi)."""
    pipeline = (
        await default_pipeline(session, principal.tenant_id)
        if pipeline_id is None
        else await resources.load(session, principal, PIPELINES, pipeline_id)
    )
    conditions = [
        Deal.tenant_id == principal.tenant_id,
        Deal.deleted_at.is_(None),
        Deal.pipeline_id == pipeline.id,
    ]
    scoped = await resources.scope_condition(session, principal, "deals.read", Deal.owner_id)
    if scoped is not None:
        conditions.append(scoped)
    rows = await session.execute(
        select(Deal.stage_id, func.count(), func.coalesce(func.sum(Deal.amount), 0))
        .where(*conditions)
        .group_by(Deal.stage_id)
    )
    totals = {stage_id: (count, amount) for stage_id, count, amount in rows}
    stages = (
        await session.scalars(
            select(PipelineStage)
            .where(
                PipelineStage.tenant_id == principal.tenant_id,
                PipelineStage.pipeline_id == pipeline.id,
                PipelineStage.deleted_at.is_(None),
            )
            .order_by(PipelineStage.position)
        )
    ).all()
    return {
        "pipeline_id": pipeline.id,
        "stages": [
            {
                "id": s.id,
                "code": s.code,
                "name": s.name,
                "kind": s.kind,
                "count": totals.get(s.id, (0, 0))[0],
                "amount": str(totals.get(s.id, (0, ZERO))[1]),
            }
            for s in stages
        ],
    }


@contacts.timeline_source
async def _deal_timeline(
    session: AsyncSession, principal: Principal, contact_id: UUID
) -> list[TimelineEntry]:
    if not principal.can("deals.read"):
        return []
    conditions = [
        Deal.tenant_id == principal.tenant_id,
        Deal.contact_id == contact_id,
        Deal.deleted_at.is_(None),
    ]
    scoped = await resources.scope_condition(session, principal, "deals.read", Deal.owner_id)
    if scoped is not None:
        conditions.append(scoped)
    rows = (await session.scalars(select(Deal).where(*conditions).limit(100))).all()
    return [
        TimelineEntry(
            at=d.won_at or d.lost_at or d.created_at,
            kind=f"deal.{d.stage_kind}",
            object_type="deal",
            object_id=d.id,
            title=d.title,
            data={"amount": str(d.amount), "currency": d.currency},
        )
        for d in rows
    ]


@contacts.timeline_source
async def _task_timeline(
    session: AsyncSession, principal: Principal, contact_id: UUID
) -> list[TimelineEntry]:
    if not principal.can("tasks.read"):
        return []
    rows = (
        await session.scalars(
            select(Task)
            .where(
                Task.tenant_id == principal.tenant_id,
                Task.contact_id == contact_id,
                Task.deleted_at.is_(None),
            )
            .limit(100)
        )
    ).all()
    return [
        TimelineEntry(
            at=t.completed_at or t.created_at,
            kind=f"task.{t.status}",
            object_type="task",
            object_id=t.id,
            title=t.title,
            data={"kind": t.kind},
        )
        for t in rows
    ]


async def contact_of(session: AsyncSession, deal: Deal) -> Contact | None:
    if deal.contact_id is None:
        return None
    contact: Contact | None = await session.get(Contact, deal.contact_id)
    return contact


# --- Shablon bo'limlari ---

from platform_core.services import template_data  # noqa: E402


class _StageRow(template_data.Row):
    code: str
    name: dict[str, str]
    kind: str
    probability: int = 0
    milestone: str | None = None


class _PipelineRow(template_data.Row):
    code: str
    name: dict[str, str]
    kind: str = "sales"
    is_default: bool = False
    stages: list[_StageRow]


class _LostReasonRow(template_data.Row):
    code: str
    name: dict[str, str]
    category: str = "other"


@template_data.section("pipelines", _PipelineRow)
async def _seed_pipelines(session: AsyncSession, tenant_id: UUID, rows: list[_PipelineRow]) -> int:
    added = 0
    has_default = await session.scalar(
        select(Pipeline.id).where(
            Pipeline.tenant_id == tenant_id,
            Pipeline.is_default.is_(True),
            Pipeline.deleted_at.is_(None),
        )
    )
    for position, row in enumerate(rows):
        pipeline = await session.scalar(
            select(Pipeline).where(
                Pipeline.tenant_id == tenant_id,
                Pipeline.code == row.code,
                Pipeline.deleted_at.is_(None),
            )
        )
        if pipeline is None:
            pipeline = Pipeline(
                tenant_id=tenant_id,
                code=row.code,
                name=row.name,
                kind=row.kind,
                is_default=row.is_default and not has_default,
                position=position,
            )
            session.add(pipeline)
            await session.flush()
            added += 1
        added += await template_data.insert_missing(
            session,
            PipelineStage,
            tenant_id,
            [{**s.model_dump(), "position": index * 10} for index, s in enumerate(row.stages)],
            scope={"pipeline_id": pipeline.id},
        )
    return added


@template_data.section("lost_reasons", _LostReasonRow)
async def _seed_lost_reasons(
    session: AsyncSession, tenant_id: UUID, rows: list[_LostReasonRow]
) -> int:
    return await template_data.insert_missing(
        session,
        LostReason,
        tenant_id,
        [{**r.model_dump(), "position": i} for i, r in enumerate(rows)],
    )


async def create_system_deal(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    title: str,
    contact: Contact | None,
    source_id: UUID | None,
    owner_id: UUID | None,
    pipeline_kind: str | None = None,
    market: str = "domestic",
    extra: dict[str, Any] | None = None,
) -> Deal:
    """Tizim nomidan bitim (kiruvchi xabar, sayt formasi, tender, qo'ng'iroq).

    Qoidalar `move_stage` va umumiy CRUD bilan bir xil: birinchi ochiq bosqich, tarix,
    audit, `deal.created` hodisasi (avtomatlashtirish qoidalari shunga tayanadi).
    """
    tenant = await _tenant(session, tenant_id)
    try:
        pipeline = await default_pipeline(session, tenant_id, pipeline_kind)
    except ValidationFailed:
        pipeline = await default_pipeline(session, tenant_id)
    stage = await first_open_stage(session, tenant_id, pipeline.id)
    deal = Deal(
        tenant_id=tenant_id,
        title=title[:300],
        pipeline_id=pipeline.id,
        stage_id=stage.id,
        stage_kind="open",
        contact_id=contact.id if contact else None,
        company_id=contact.company_id if contact else None,
        owner_id=owner_id,
        source_id=source_id or (contact.source_id if contact else None),
        partner_id=contact.partner_id if contact else None,
        client_kind=contact.kind if contact else None,
        currency=tenant.base_currency,
        market=market,
        **(extra or {}),
    )
    session.add(deal)
    await session.flush()
    session.add(
        DealStageHistory(
            tenant_id=tenant_id,
            deal_id=deal.id,
            to_stage_id=stage.id,
            to_kind="open",
            milestone=stage.milestone,
        )
    )
    await session.flush()
    await audit.record(
        session,
        tenant_id=tenant_id,
        action="deal.created",
        object_type="deal",
        object_id=deal.id,
        new={"title": deal.title, "source_id": str(deal.source_id or ""), "system": True},
    )
    await outbox.emit(
        session,
        tenant_id=tenant_id,
        event_type="deal.created",
        payload={"id": str(deal.id), "by": None, "system": True},
    )
    return deal


async def open_deal_of(session: AsyncSession, tenant_id: UUID, contact_id: UUID) -> Deal | None:
    deal: Deal | None = (
        await session.scalars(
            select(Deal)
            .where(
                Deal.tenant_id == tenant_id,
                Deal.contact_id == contact_id,
                Deal.stage_kind == "open",
                Deal.deleted_at.is_(None),
            )
            .order_by(Deal.id.desc())
        )
    ).first()
    return deal
