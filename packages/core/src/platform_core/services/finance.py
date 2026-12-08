"""Pul (CLAUDE.md 7.5) va qarz (7.11): to'lovlar, taqsimlash, invoyslar, xarajatlar,
qaytarishlar, qarz limiti va muddati o'tgan qarzga yuk berishni bloklash.

To'lov yozuvida o'sha paytdagi kurs va asosiy valyutadagi summa o'zgarmas saqlanadi.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict, NotFound, PermissionDenied, ValidationFailed
from platform_core.models import Tenant
from platform_core.models.crm import Approval, Contact, Deal
from platform_core.models.finance import (
    DebtLimit,
    Expense,
    ExpenseCategory,
    Invoice,
    NumberSequence,
    Payment,
    PaymentAllocation,
    PaymentReminder,
    Return,
)
from platform_core.money import ZERO, q2
from platform_core.rbac import Principal
from platform_core.schemas.crm import TimelineEntry
from platform_core.schemas.finance import (
    DebtLimitIn,
    ExpenseCategoryIn,
    ExpenseIn,
    InvoiceIn,
    PaymentIn,
    ReturnIn,
)
from platform_core.services import (
    approvals,
    audit,
    contacts,
    deals,
    fx,
    notifications,
    outbox,
    settings,
    tasks,
    template_data,
)
from platform_core.timeutil import local_date, tenant_timezone, tenant_today, tenant_today_for


async def next_number(session: AsyncSession, tenant_id: UUID, key: str, prefix: str) -> str:
    """Ketma-ket hujjat raqami: QT-2026-00042. Parallel so'rovlarda takrorlanmaydi."""
    year = (await tenant_today_for(session, tenant_id)).year
    statement = insert(NumberSequence).values(tenant_id=tenant_id, key=f"{key}:{year}", value=1)
    value = (
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=["tenant_id", "key"],
                index_where=NumberSequence.deleted_at.is_(None),
                set_={"value": NumberSequence.value + 1},
            ).returning(NumberSequence.value)
        )
    ).scalar_one()
    return f"{prefix}-{year}-{value:05d}"


async def _tenant(session: AsyncSession, tenant_id: UUID) -> Tenant:
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        raise NotFound()
    return tenant


# --- Xarajatlar ---

EXPENSE_CATEGORIES = resources.register(
    resources.ResourceSpec(
        key="expense-categories",
        reference=True,
        object_type="expense_category",
        model=ExpenseCategory,
        fields=ExpenseCategoryIn,
        read="finance.read",
        manage="expenses.manage",
        tag="finance",
        filters=("kind",),
        immutable=("code",),
    )
)


async def _expense_base(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Expense | None
) -> dict[str, Any]:
    code = data.get("category_code") or (existing.category_code if existing else None)
    if "category_code" in data:
        found = await session.scalar(
            select(ExpenseCategory.id).where(
                ExpenseCategory.tenant_id == principal.tenant_id,
                ExpenseCategory.code == code,
                ExpenseCategory.deleted_at.is_(None),
            )
        )
        if found is None:
            raise ValidationFailed("finance.unknown_category", details={"category": code})
    if {"amount", "currency", "spent_on"} & set(data):
        tenant = await _tenant(session, principal.tenant_id)
        amount = data.get("amount", existing.amount if existing else ZERO)
        currency = data.get("currency", existing.currency if existing else tenant.base_currency)
        day = data.get("spent_on", existing.spent_on if existing else tenant_today(tenant.timezone))
        base, rate, _ = await fx.convert(
            session, principal.tenant_id, amount, currency, tenant.base_currency, day
        )
        data["amount_base"], data["fx_rate"] = base, rate
    return data


EXPENSES = resources.register(
    resources.ResourceSpec(
        key="expenses",
        object_type="expense",
        model=Expense,
        fields=ExpenseIn,
        read="finance.read",
        manage="expenses.manage",
        tag="finance",
        search=("vendor", "note"),
        filters=(
            "category_code",
            "currency",
            "ad_campaign_id",
            "deal_id",
            "membership_id",
            "method",
        ),
        ranges=("spent_on",),
        readonly={"amount_base": Decimal, "fx_rate": Decimal},
        before_save=_expense_base,
    )
)


# --- Invoyslar ---


async def _invoice_defaults(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Invoice | None
) -> dict[str, Any]:
    if existing is not None:
        return data
    deal = None
    if data.get("deal_id"):
        deal = await session.scalar(
            select(Deal).where(Deal.tenant_id == principal.tenant_id, Deal.id == data["deal_id"])
        )
        if deal is None:
            raise ValidationFailed("validation.invalid_reference", details={"field": "deal_id"})
        data["contact_id"] = data.get("contact_id") or deal.contact_id
        data["company_id"] = data.get("company_id") or deal.company_id
        data["currency"] = data.get("currency") or deal.currency
        data["amount"] = data.get("amount") or q2(deal.amount - deal.paid_amount)
    tenant = await _tenant(session, principal.tenant_id)
    data["currency"] = data.get("currency") or tenant.base_currency
    if not data.get("amount") or data["amount"] <= 0:
        raise ValidationFailed("finance.invoice_amount")
    data["issue_date"] = data.get("issue_date") or tenant_today(tenant.timezone)
    if data.get("due_date") is None:
        term = await credit_term(session, principal.tenant_id, data.get("contact_id"))
        data["due_date"] = data["issue_date"] + timedelta(days=term)
    prefix = "PI" if data.get("kind") == "proforma" else "INV"
    data["number"] = await next_number(session, principal.tenant_id, prefix.lower(), prefix)
    if deal is not None:
        items = await deals.list_items(session, principal, deal.id)
        data["items"] = [
            {
                "description": i.description,
                "quantity": str(i.quantity),
                "unit": i.unit_code,
                "unit_price": str(i.unit_price),
                "total": str(i.total),
            }
            for i in items
        ]
    return data


INVOICES = resources.register(
    resources.ResourceSpec(
        key="invoices",
        object_type="invoice",
        model=Invoice,
        fields=InvoiceIn,
        read="finance.read",
        manage="finance.manage",
        tag="finance",
        search=("number",),
        filters=("status", "kind", "deal_id", "contact_id", "company_id", "currency"),
        ranges=("issue_date", "due_date"),
        readonly={
            "number": str,
            "paid_amount": Decimal,
            "status": str,
            "items": list[dict[str, Any]],
        },
        immutable=("deal_id", "kind"),
        before_save=_invoice_defaults,
    )
)


# --- To'lovlar ---


class _PaymentFields(PaymentIn):
    pass


PAYMENTS = resources.register(
    resources.ResourceSpec(
        key="payments",
        object_type="payment",
        model=Payment,
        fields=_PaymentFields,
        read="finance.read",
        manage="finance.manage",
        tag="finance",
        search=("note", "external_id"),
        filters=(
            "method",
            "direction",
            "status",
            "contact_id",
            "deal_id",
            "invoice_id",
            "currency",
        ),
        ranges=("received_at",),
        readonly={
            "fx_rate": Decimal,
            "fx_date": date,
            "base_currency": str,
            "amount_base": Decimal,
            "provider": str,
            "external_id": str,
        },
        creatable=False,
        updatable=False,
        deletable=False,
    )
)


async def _unallocated(session: AsyncSession, payment: Payment) -> Decimal:
    used = await session.scalar(
        select(func.coalesce(func.sum(PaymentAllocation.amount), 0)).where(
            PaymentAllocation.tenant_id == payment.tenant_id,
            PaymentAllocation.payment_id == payment.id,
            PaymentAllocation.deleted_at.is_(None),
        )
    )
    return q2(payment.amount - Decimal(used or 0))


async def _apply_to_invoice(
    session: AsyncSession, invoice: Invoice, amount_target: Decimal
) -> None:
    invoice.paid_amount = q2(invoice.paid_amount + amount_target)
    if invoice.paid_amount >= invoice.amount:
        invoice.status = "paid"
    elif invoice.paid_amount > 0:
        invoice.status = "partially_paid"
    else:
        invoice.status = "issued"


async def allocate(
    session: AsyncSession,
    payment: Payment,
    *,
    deal_id: UUID | None = None,
    invoice_id: UUID | None = None,
    amount: Decimal | None = None,
    actor: UUID | None = None,
) -> PaymentAllocation:
    """Qisman to'lovni bitim yoki invoysga taqsimlash (valyutalar har xil bo'lishi mumkin)."""
    remaining = await _unallocated(session, payment)
    amount = q2(amount if amount is not None else remaining)
    if amount <= 0 or amount > remaining:
        raise ValidationFailed("finance.allocation_exceeds", details={"available": str(remaining)})
    sign = Decimal(1) if payment.direction == "in" else Decimal(-1)
    day = local_date(payment.received_at, await tenant_timezone(session, payment.tenant_id))
    invoice = None
    if invoice_id is not None:
        invoice = await session.scalar(
            select(Invoice)
            .where(Invoice.tenant_id == payment.tenant_id, Invoice.id == invoice_id)
            .with_for_update()
        )
        if invoice is None:
            raise ValidationFailed("validation.invalid_reference", details={"field": "invoice_id"})
        deal_id = deal_id or invoice.deal_id
    target_currency = invoice.currency if invoice is not None else None
    deal = None
    if deal_id is not None:
        deal = await session.scalar(
            select(Deal)
            .where(Deal.tenant_id == payment.tenant_id, Deal.id == deal_id)
            .with_for_update()
        )
        if deal is None:
            raise ValidationFailed("validation.invalid_reference", details={"field": "deal_id"})
        target_currency = target_currency or deal.currency
    assert target_currency is not None  # noqa: S101 - kamida bittasi bor
    amount_target, _, _ = await fx.convert(
        session, payment.tenant_id, amount, payment.currency, target_currency, day
    )
    amount_base = q2(payment.amount_base * amount / payment.amount)
    allocation = PaymentAllocation(
        tenant_id=payment.tenant_id,
        payment_id=payment.id,
        deal_id=deal.id if deal else None,
        invoice_id=invoice.id if invoice else None,
        amount=amount,
        amount_target=amount_target,
        amount_base=amount_base,
        created_by=actor,
    )
    session.add(allocation)
    if invoice is not None:
        await _apply_to_invoice(session, invoice, sign * amount_target)
    if deal is not None:
        deal_amount = amount_target
        if invoice is not None and invoice.currency != deal.currency:
            deal_amount, _, _ = await fx.convert(
                session, payment.tenant_id, amount, payment.currency, deal.currency, day
            )
        deal.paid_amount = q2(deal.paid_amount + sign * deal_amount)
    await session.flush()
    return allocation


async def record_payment(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    data: dict[str, Any],
    actor: Principal | None = None,
    provider: str | None = None,
    external_id: str | None = None,
) -> Payment:
    if actor is not None and not actor.can("finance.manage"):
        raise PermissionDenied()
    tenant = await _tenant(session, tenant_id)
    received_at = data.get("received_at") or datetime.now(UTC)
    amount_base, rate, fx_day = await fx.convert(
        session,
        tenant_id,
        data["amount"],
        data["currency"],
        tenant.base_currency,
        local_date(received_at, tenant.timezone),
    )
    contact_id = data.get("contact_id")
    if contact_id is None and data.get("deal_id"):
        contact_id = await session.scalar(
            select(Deal.contact_id).where(Deal.tenant_id == tenant_id, Deal.id == data["deal_id"])
        )
    if contact_id is None and data.get("invoice_id"):
        contact_id = await session.scalar(
            select(Invoice.contact_id).where(
                Invoice.tenant_id == tenant_id, Invoice.id == data["invoice_id"]
            )
        )
    payment = Payment(
        tenant_id=tenant_id,
        direction=data.get("direction", "in"),
        method=data["method"],
        contact_id=contact_id,
        company_id=data.get("company_id"),
        deal_id=data.get("deal_id"),
        invoice_id=data.get("invoice_id"),
        amount=q2(data["amount"]),
        currency=data["currency"],
        fx_rate=rate,
        fx_date=fx_day,
        base_currency=tenant.base_currency,
        amount_base=amount_base,
        received_at=received_at,
        provider=provider,
        external_id=external_id,
        note=data.get("note"),
        created_by=actor.membership_id if actor else None,
    )
    session.add(payment)
    try:
        async with session.begin_nested():
            await session.flush()
    except Exception as exc:
        from sqlalchemy.exc import IntegrityError

        if isinstance(exc, IntegrityError):
            resources.raise_for_integrity(exc, "finance.duplicate_payment")
        raise
    if payment.invoice_id or payment.deal_id:
        await allocate(
            session,
            payment,
            deal_id=payment.deal_id,
            invoice_id=payment.invoice_id,
            actor=actor.membership_id if actor else None,
        )
    await audit.record(
        session,
        tenant_id=tenant_id,
        actor=actor,
        action="payment.recorded",
        object_type="payment",
        object_id=payment.id,
        new={
            "amount": str(payment.amount),
            "currency": payment.currency,
            "method": payment.method,
            "direction": payment.direction,
            "provider": provider or "",
        },
    )
    await outbox.emit(
        session,
        tenant_id=tenant_id,
        event_type="payment.received" if payment.direction == "in" else "payment.refunded",
        payload={
            "id": str(payment.id),
            "deal_id": str(payment.deal_id) if payment.deal_id else None,
            "contact_id": str(contact_id) if contact_id else None,
            "amount_base": str(amount_base),
        },
    )
    return payment


# --- Qarz ---

DEBT_LIMITS = resources.register(
    resources.ResourceSpec(
        key="debt-limits",
        object_type="debt_limit",
        model=DebtLimit,
        fields=DebtLimitIn,
        read="credit.read",
        manage="credit.manage",
        tag="credit",
        filters=("contact_id", "trust_level", "blocked"),
        immutable=("contact_id",),
    )
)


async def credit_term(session: AsyncSession, tenant_id: UUID, contact_id: UUID | None) -> int:
    if contact_id is not None:
        term = await session.scalar(
            select(DebtLimit.term_days).where(
                DebtLimit.tenant_id == tenant_id,
                DebtLimit.contact_id == contact_id,
                DebtLimit.deleted_at.is_(None),
            )
        )
        if term is not None:
            return int(term)
    return int(await settings.get_value(session, tenant_id, "default_credit_term_days"))


async def _credit_terms(
    session: AsyncSession, tenant_id: UUID, contact_ids: set[UUID]
) -> dict[UUID, int]:
    """`credit_term` bir nechta mijoz uchun: ikki so'rov bilan (mijoz limiti yoki standart muddat)."""
    if not contact_ids:
        return {}
    terms: dict[UUID, int] = {
        cid: int(term)
        for cid, term in (
            await session.execute(
                select(DebtLimit.contact_id, DebtLimit.term_days).where(
                    DebtLimit.tenant_id == tenant_id,
                    DebtLimit.contact_id.in_(contact_ids),
                    DebtLimit.deleted_at.is_(None),
                )
            )
        ).all()
    }
    missing = contact_ids - terms.keys()
    if missing:
        default = int(await settings.get_value(session, tenant_id, "default_credit_term_days"))
        terms.update(dict.fromkeys(missing, default))
    return terms


@dataclass(frozen=True, slots=True)
class DebtRow:
    contact_id: UUID
    contact_name: str
    outstanding_base: Decimal
    overdue_base: Decimal
    max_days_overdue: int
    bucket: str


def bucket_of(days_overdue: int) -> str:
    if days_overdue <= 0:
        return "current"
    if days_overdue <= 30:
        return "0_30"
    if days_overdue <= 60:
        return "31_60"
    return "60_plus"


async def debtors(
    session: AsyncSession,
    tenant_id: UUID,
    *,
    today: date | None = None,
    contact_id: UUID | None = None,
) -> list[DebtRow]:
    """Qarzdorlar: yutilgan bitimlar bo'yicha to'lanmagan qoldiq, muddat bo'yicha guruhlar."""
    tenant = await _tenant(session, tenant_id)
    today = today or tenant_today(tenant.timezone)
    query = (
        select(Deal, Contact.full_name)
        .join(Contact, Contact.id == Deal.contact_id)
        .where(
            Deal.tenant_id == tenant_id,
            Deal.stage_kind == "won",
            Deal.deleted_at.is_(None),
            Deal.amount > Deal.paid_amount,
        )
    )
    if contact_id is not None:
        query = query.where(Deal.contact_id == contact_id)
    rows = (await session.execute(query)).all()
    due_by_deal = dict(
        (
            await session.execute(
                select(Invoice.deal_id, func.min(Invoice.due_date))
                .where(
                    Invoice.tenant_id == tenant_id,
                    Invoice.status.in_(("issued", "partially_paid")),
                    Invoice.deleted_at.is_(None),
                    Invoice.deal_id.is_not(None),
                )
                .group_by(Invoice.deal_id)
            )
        ).all()
    )
    # Kurs va qarz muddati bitim boshiga emas, bir marta o'qiladi: aks holda har bitimga 2–4 ta
    # so'rov ketib, direktor ekrani qarzdorlar ko'paygan sari sekinlashadi (N+1).
    terms = await _credit_terms(
        session, tenant_id, {d.contact_id for d, _ in rows if d.contact_id is not None}
    )
    rates: dict[str, Decimal] = {}
    base = tenant.base_currency

    async def rate(currency: str) -> Decimal:
        if currency not in rates:
            rates[currency], _ = await fx.rate_on(session, tenant_id, currency, today)
        return rates[currency]

    result: dict[UUID, dict[str, Any]] = {}
    for deal, name in rows:
        assert deal.contact_id is not None  # noqa: S101 - join sharti
        amount = deal.amount - deal.paid_amount
        if deal.currency == base:
            unpaid = q2(amount)
        else:
            source_rate = await rate(deal.currency)
            target_rate = await rate(base)
            # `fx.convert` bilan bir xil hisob (yaxlitlash ham)
            unpaid = q2(amount * source_rate / target_rate)
        term = terms[deal.contact_id]
        won_day = local_date(deal.won_at or deal.created_at, tenant.timezone)
        due = due_by_deal.get(deal.id) or won_day + timedelta(days=term)
        days = (today - due).days
        entry = result.setdefault(
            deal.contact_id,
            {"name": name, "outstanding": ZERO, "overdue": ZERO, "days": 0},
        )
        entry["outstanding"] += unpaid
        if days > 0:
            entry["overdue"] += unpaid
            entry["days"] = max(entry["days"], days)
    return sorted(
        (
            DebtRow(
                contact_id=cid,
                contact_name=e["name"],
                outstanding_base=q2(e["outstanding"]),
                overdue_base=q2(e["overdue"]),
                max_days_overdue=e["days"],
                bucket=bucket_of(e["days"]),
            )
            for cid, e in result.items()
        ),
        key=lambda r: (-r.overdue_base, -r.outstanding_base),
    )


def aging(rows: list[DebtRow]) -> dict[str, str]:
    buckets = {"current": ZERO, "0_30": ZERO, "31_60": ZERO, "60_plus": ZERO}
    for row in rows:
        buckets[row.bucket] += row.overdue_base if row.bucket != "current" else row.outstanding_base
        if row.bucket != "current" and row.outstanding_base > row.overdue_base:
            buckets["current"] += row.outstanding_base - row.overdue_base
    return {k: str(q2(v)) for k, v in buckets.items()}


async def _approved_credit(session: AsyncSession, deal: Deal) -> bool:
    found = await session.scalar(
        select(Approval.id).where(
            Approval.tenant_id == deal.tenant_id,
            Approval.object_id == deal.id,
            Approval.kind == "credit",
            Approval.status == "approved",
        )
    )
    return found is not None


async def credit_guard(session: AsyncSession, deal: Deal) -> None:
    """Qarzga yuk berish (7.11): muddati o'tgan qarz yoki limitdan oshsa — tasdiqsiz bo'lmaydi."""
    tenant = await _tenant(session, deal.tenant_id)
    if "credit" not in tenant.enabled_modules or deal.contact_id is None:
        return
    unpaid = q2(deal.amount - deal.paid_amount)
    if unpaid <= 0 or await _approved_credit(session, deal):
        return
    limit = await session.scalar(
        select(DebtLimit).where(
            DebtLimit.tenant_id == deal.tenant_id,
            DebtLimit.contact_id == deal.contact_id,
            DebtLimit.deleted_at.is_(None),
        )
    )
    if limit is not None and limit.blocked:
        raise Conflict("credit.blocked")
    rows = await debtors(session, deal.tenant_id, contact_id=deal.contact_id)
    current = rows[0] if rows else None
    if (
        current is not None
        and current.overdue_base > 0
        and await settings.get_value(session, deal.tenant_id, "block_on_overdue")
    ):
        raise Conflict("credit.overdue", details={"overdue": str(current.overdue_base)})
    if limit is not None:
        today = tenant_today(tenant.timezone)
        unpaid_limit_cur, _, _ = await fx.convert(
            session, deal.tenant_id, unpaid, deal.currency, limit.currency, today
        )
        outstanding = ZERO
        if current is not None:
            outstanding, _, _ = await fx.convert(
                session,
                deal.tenant_id,
                current.outstanding_base,
                tenant.base_currency,
                limit.currency,
                today,
            )
        if outstanding + unpaid_limit_cur > limit.limit_amount:
            raise Conflict(
                "credit.limit_exceeded",
                details={"limit": str(limit.limit_amount), "currency": limit.currency},
            )


deals.WON_GUARDS.append(credit_guard)


async def request_credit(
    session: AsyncSession, principal: Principal, deal_id: UUID, reason: str | None
) -> Approval:
    deal = await deals.load_deal(session, principal, deal_id, manage=True)
    return await approvals.request(
        session,
        tenant_id=principal.tenant_id,
        kind="credit",
        object_type="deal",
        object_id=deal.id,
        requested_by=principal.membership_id,
        reason=reason or deal.title,
        payload={"unpaid": str(q2(deal.amount - deal.paid_amount)), "currency": deal.currency},
    )


# --- Qaytarishlar ---


async def _return_requested(
    session: AsyncSession,
    principal: Principal,
    item: Return,
    changes: dict[str, Any],
    created: bool,
) -> None:
    if created:
        await approvals.request(
            session,
            tenant_id=principal.tenant_id,
            kind="refund",
            object_type="return",
            object_id=item.id,
            requested_by=principal.membership_id,
            reason=item.reason,
            payload={"amount": str(item.amount), "currency": item.currency},
        )


RETURNS = resources.register(
    resources.ResourceSpec(
        key="returns",
        object_type="return",
        model=Return,
        fields=ReturnIn,
        read="deals.read",
        manage="deals.manage",
        tag="finance",
        filters=("deal_id", "status"),
        readonly={"status": str},
        immutable=("deal_id",),
        after_save=_return_requested,
    )
)


@approvals.handler("refund")
async def _on_refund(
    session: AsyncSession, approval: Approval, approved: bool, decided_by: UUID | None
) -> None:
    item = await session.get(Return, approval.object_id)
    if item is not None and item.tenant_id == approval.tenant_id:
        item.status = "approved" if approved else "rejected"
        await session.flush()


@approvals.handler("credit")
async def _on_credit(
    session: AsyncSession, approval: Approval, approved: bool, decided_by: UUID | None
) -> None:
    return None  # qaror `approvals` jadvalida; credit_guard uni o'zi tekshiradi


# --- To'lov eslatmalari (worker, har kuni) ---


async def schedule_reminders(
    session: AsyncSession, tenant_id: UUID, *, today: date | None = None
) -> int:
    """3 kun oldin, muddat kuni va muddat o'tgach har hafta: mijozga xabar + menejerga vazifa."""
    from platform_core.models.inbox import Conversation
    from platform_core.services import inbox

    today = today or await tenant_today_for(session, tenant_id)
    invoices = (
        await session.scalars(
            select(Invoice).where(
                Invoice.tenant_id == tenant_id,
                Invoice.status.in_(("issued", "partially_paid")),
                Invoice.due_date.is_not(None),
                Invoice.deleted_at.is_(None),
            )
        )
    ).all()
    sent = 0
    for invoice in invoices:
        assert invoice.due_date is not None  # noqa: S101
        delta = (invoice.due_date - today).days
        if delta == 3:
            kind = "before_due"
        elif delta == 0:
            kind = "due"
        elif delta < 0 and (-delta) % 7 == 1:
            kind = "overdue"
        else:
            continue
        inserted = await session.execute(
            insert(PaymentReminder)
            .values(
                tenant_id=tenant_id,
                invoice_id=invoice.id,
                contact_id=invoice.contact_id,
                remind_on=today,
                kind=kind,
                status="sent",
                sent_at=datetime.now(UTC),
            )
            .on_conflict_do_nothing()
            .returning(PaymentReminder.id)
        )
        if inserted.scalar_one_or_none() is None:
            continue
        remaining = q2(invoice.amount - invoice.paid_amount)
        owner = None
        if invoice.deal_id:
            owner = await session.scalar(select(Deal.owner_id).where(Deal.id == invoice.deal_id))
        await tasks.create_auto_task(
            session,
            tenant_id=tenant_id,
            title=f"To'lov eslatmasi: {invoice.number} — {remaining} {invoice.currency}",
            assignee_id=owner,
            due_at=datetime.now(UTC) + timedelta(hours=4),
            kind="payment",
            contact_id=invoice.contact_id,
            deal_id=invoice.deal_id,
            dedupe_key=f"reminder:{invoice.id}:{kind}:{today}",
        )
        if invoice.contact_id is not None:
            conversation = (
                await session.scalars(
                    select(Conversation)
                    .where(
                        Conversation.tenant_id == tenant_id,
                        Conversation.contact_id == invoice.contact_id,
                        Conversation.deleted_at.is_(None),
                    )
                    .order_by(Conversation.last_message_at.desc().nulls_last())
                )
            ).first()
            if conversation is not None:
                from platform_core.i18n import translate

                lang = (
                    conversation.language if conversation.language in {"uz", "ru", "en"} else "uz"
                )
                await inbox.send_automatic(
                    session,
                    conversation=conversation,
                    text=translate(
                        f"reminder.{kind}",
                        lang,
                        {
                            "number": invoice.number,
                            "amount": str(remaining),
                            "currency": invoice.currency,
                            "due": invoice.due_date.isoformat(),
                        },
                    ),
                    author_kind="system",
                )
        sent += 1
    return sent


@contacts.timeline_source
async def _payment_timeline(
    session: AsyncSession, principal: Principal, contact_id: UUID
) -> list[TimelineEntry]:
    if not principal.can("finance.read"):
        return []
    rows = (
        await session.scalars(
            select(Payment)
            .where(
                Payment.tenant_id == principal.tenant_id,
                Payment.contact_id == contact_id,
                Payment.deleted_at.is_(None),
            )
            .limit(100)
        )
    ).all()
    return [
        TimelineEntry(
            at=p.received_at,
            kind=f"payment.{p.direction}",
            object_type="payment",
            object_id=p.id,
            title=f"{p.amount} {p.currency}",
            data={"method": p.method},
        )
        for p in rows
    ]


# --- Shablon bo'limi ---


class _CategoryRow(template_data.Row):
    code: str
    name: dict[str, str]
    kind: str = "other"


@template_data.section("expense_categories", _CategoryRow)
async def _seed_categories(session: AsyncSession, tenant_id: UUID, rows: list[_CategoryRow]) -> int:
    return await template_data.insert_missing(
        session,
        ExpenseCategory,
        tenant_id,
        [{**r.model_dump(), "position": i} for i, r in enumerate(rows)],
    )


async def notify_owners(
    session: AsyncSession, tenant_id: UUID, title_key: str, params: dict[str, Any]
) -> None:
    owners = await notifications.members_with_role(session, tenant_id, "owner")
    await notifications.notify(
        session,
        tenant_id=tenant_id,
        membership_ids=owners,
        kind=title_key,
        title_key=title_key,
        params=params,
    )
