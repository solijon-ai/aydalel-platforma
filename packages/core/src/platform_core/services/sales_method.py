"""Sotuv metodikasi tizim ichida (CLAUDE.md 7.17).

- CLOSER skripti bitim kartasida: playbook mijoz turidan tanlanadi, qadamlar belgilanadi.
- To'siqlar kutubxonasi va takliflar konstruktori (tenant sozlaydi, shablondan keladi).
- Voronka: so'rov → uchrashuv belgilandi → bo'ldi (show) → taklif (offer) → sotildi (close) →
  oldindan yig'ilgan pul (cash collected); "tor joy" avtomatik ko'rsatiladi.
- Tezlik: yangi so'rovga 5 daqiqada aloqa bo'lmasa — menejerga, 15 daqiqada — rahbarga.
- Eng yaxshi so'rov — eng yaxshi menejerga (manba sifati × menejer konversiyasi).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.i18n import localized
from platform_core.models.crm import Deal, DealStageHistory
from platform_core.models.finance import Quote
from platform_core.models.sales import Appointment, Objection, Offer, Playbook
from platform_core.money import ZERO, q2, ratio
from platform_core.rbac import Principal
from platform_core.schemas.sales import (
    AppointmentIn,
    ObjectionIn,
    OfferIn,
    PlaybookIn,
    ScriptOut,
    ScriptStepOut,
)
from platform_core.services import (
    assignment,
    audit,
    deals,
    notifications,
    outbox,
    settings,
    template_data,
)

# Voronka xulosasi ("tor joy") shuncha so'rovdan kam bo'lsa chiqarilmaydi: 3–5 so'rovda bitta
# bitim ulushni keskin o'zgartiradi, "tor joy" tasodif bo'lib qoladi.
FUNNEL_MIN_LEADS = 20

PLAYBOOKS = resources.register(
    resources.ResourceSpec(
        key="playbooks",
        reference=True,
        object_type="playbook",
        model=Playbook,
        fields=PlaybookIn,
        read="sales_method.read",
        manage="sales_method.manage",
        tag="sales",
        filters=("active", "is_default"),
        immutable=("code",),
    )
)
OBJECTIONS = resources.register(
    resources.ResourceSpec(
        key="objections",
        reference=True,
        object_type="objection",
        model=Objection,
        fields=ObjectionIn,
        read="sales_method.read",
        manage="sales_method.manage",
        tag="sales",
        filters=("category", "active"),
        immutable=("code",),
        ordering="position",
    )
)
OFFERS = resources.register(
    resources.ResourceSpec(
        key="offers",
        reference=True,
        object_type="offer",
        model=Offer,
        fields=OfferIn,
        read="deals.read",
        manage="sales_method.manage",
        tag="sales",
        filters=("kind", "active"),
        immutable=("code",),
    )
)


async def _appointment_milestone(
    session: AsyncSession,
    principal: Principal,
    item: Appointment,
    changes: dict[str, Any],
    created: bool,
) -> None:
    if item.deal_id is None:
        return
    deal = await session.get(Deal, item.deal_id)
    if deal is not None and (created or changes.get("status") == "held"):
        await deals.mark_first_contact(session, deal)


APPOINTMENTS = resources.register(
    resources.ResourceSpec(
        key="appointments",
        object_type="appointment",
        model=Appointment,
        fields=AppointmentIn,
        read="deals.read",
        manage="deals.manage",
        tag="sales",
        owner_field="owner_id",
        filters=("deal_id", "contact_id", "owner_id", "kind", "status"),
        ranges=("scheduled_at",),
        after_save=_appointment_milestone,
    )
)


async def playbook_for(session: AsyncSession, deal: Deal) -> Playbook | None:
    rows = (
        await session.scalars(
            select(Playbook).where(
                Playbook.tenant_id == deal.tenant_id,
                Playbook.active.is_(True),
                Playbook.deleted_at.is_(None),
            )
        )
    ).all()
    if deal.playbook_code:
        chosen = next((p for p in rows if p.code == deal.playbook_code), None)
        if chosen is not None:
            return chosen
    if deal.client_kind:
        chosen = next((p for p in rows if deal.client_kind in (p.client_kinds or [])), None)
        if chosen is not None:
            return chosen
    if deal.market == "export":
        chosen = next((p for p in rows if "export" in (p.client_kinds or [])), None)
        if chosen is not None:
            return chosen
    return next((p for p in rows if p.is_default), rows[0] if rows else None)


async def script(session: AsyncSession, principal: Principal, deal_id: UUID) -> ScriptOut:
    deal = await deals.load_deal(session, principal, deal_id)
    playbook = await playbook_for(session, deal)
    if playbook is None:
        return ScriptOut(playbook_code=None, steps=[])
    lang = principal.locale
    progress = deal.script_progress or {}
    return ScriptOut(
        playbook_code=playbook.code,
        steps=[
            ScriptStepOut(
                code=step["code"],
                title=localized(step.get("title"), lang),
                hint=localized(step.get("hint"), lang),
                done=bool((progress.get(step["code"]) or {}).get("done")),
                note=(progress.get(step["code"]) or {}).get("note"),
            )
            for step in playbook.steps
        ],
    )


async def set_step(
    session: AsyncSession,
    principal: Principal,
    deal_id: UUID,
    *,
    step_code: str,
    done: bool,
    note: str | None,
) -> ScriptOut:
    deal = await deals.load_deal(session, principal, deal_id, manage=True)
    playbook = await playbook_for(session, deal)
    codes = {s["code"] for s in (playbook.steps if playbook else [])}
    if step_code not in codes:
        from platform_core.errors import ValidationFailed

        raise ValidationFailed("sales.unknown_step")
    progress = dict(deal.script_progress or {})
    progress[step_code] = {
        "done": done,
        "note": note,
        "at": datetime.now(UTC).isoformat(),
        "by": str(principal.membership_id),
    }
    deal.script_progress = progress
    deal.playbook_code = deal.playbook_code or (playbook.code if playbook else None)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="deal.script_step",
        object_type="deal",
        object_id=deal.id,
        new={"step": step_code, "done": done},
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type="deal.script_step",
        payload={"id": str(deal.id), "step": step_code, "done": done},
    )
    return await script(session, principal, deal_id)


async def funnel(
    session: AsyncSession,
    tenant_id: UUID,
    start: datetime,
    end: datetime,
    *,
    owner_filter: ColumnElement[bool] | None = None,
) -> dict[str, Any]:
    """Davrda yaratilgan so'rovlar kogortasi bo'yicha voronka va "tor joy"."""
    conditions: list[ColumnElement[bool]] = [
        Deal.tenant_id == tenant_id,
        Deal.deleted_at.is_(None),
        Deal.created_at >= start,
        Deal.created_at < end,
    ]
    if owner_filter is not None:
        conditions.append(owner_filter)
    cohort = (await session.scalars(select(Deal).where(*conditions))).all()
    ids = [d.id for d in cohort]
    leads = len(cohort)
    milestones: dict[str, set[UUID]] = {"appointment": set(), "offer": set()}
    if ids:
        for deal_id, milestone in (
            await session.execute(
                select(DealStageHistory.deal_id, DealStageHistory.milestone).where(
                    DealStageHistory.tenant_id == tenant_id,
                    DealStageHistory.deal_id.in_(ids),
                    DealStageHistory.milestone.in_(("appointment", "offer")),
                )
            )
        ).all():
            if milestone in milestones:
                milestones[milestone].add(deal_id)
        appointments = (
            await session.execute(
                select(Appointment.deal_id, Appointment.status).where(
                    Appointment.tenant_id == tenant_id,
                    Appointment.deal_id.in_(ids),
                    Appointment.deleted_at.is_(None),
                )
            )
        ).all()
        quoted = set(
            (
                await session.scalars(
                    select(Quote.deal_id).where(
                        Quote.tenant_id == tenant_id, Quote.deal_id.in_(ids)
                    )
                )
            ).all()
        )
    else:
        appointments, quoted = [], set()
    scheduled = {d for d, _ in appointments} | milestones["appointment"]
    held = {d for d, status in appointments if status == "held"}
    # Bosqich "uchrashuv" orqali o'tgan, lekin uchrashuv yozilmagan bitim — bo'lib o'tgan deb olinadi.
    held |= {d for d in milestones["appointment"] if d not in {a for a, _ in appointments}}
    offered = quoted | milestones["offer"]
    won = [d for d in cohort if d.stage_kind == "won"]
    won_ids = {d.id for d in won}
    offered |= won_ids
    held |= {d for d in offered}  # taklif berilgan bo'lsa, uchrashuv bo'lgan hisoblanadi
    scheduled |= held
    contract_total = sum((d.amount for d in won), ZERO)
    collected = sum((min(d.paid_amount, d.amount) for d in won), ZERO)
    stages = [
        {"code": "leads", "count": leads, "rate": None},
        {"code": "scheduled", "count": len(scheduled), "rate": _s(ratio(len(scheduled), leads))},
        {"code": "held", "count": len(held), "rate": _s(ratio(len(held), len(scheduled)))},
        {"code": "offered", "count": len(offered), "rate": _s(ratio(len(offered), len(held)))},
        {"code": "won", "count": len(won), "rate": _s(ratio(len(won), len(offered)))},
    ]
    rated = [s for s in stages[1:] if s["rate"] is not None]
    bottleneck = (
        min(rated, key=lambda s: Decimal(str(s["rate"])))["code"]
        if rated and leads >= FUNNEL_MIN_LEADS
        else None
    )
    return {
        "min_leads": FUNNEL_MIN_LEADS,
        "stages": stages,
        "show_rate": stages[2]["rate"],
        "offer_rate": stages[3]["rate"],
        "close_rate": stages[4]["rate"],
        "cash_collected": _s(ratio(collected, contract_total) if contract_total else None),
        "bottleneck": bottleneck,
    }


def _s(value: Decimal | None) -> str | None:
    return None if value is None else str(value)


async def check_speed_to_lead(session: AsyncSession, tenant_id: UUID) -> int:
    """Yangi so'rovga birinchi aloqa kechiksa: N daqiqada menejerga, M daqiqada rahbarga."""
    from platform_core.services import automation

    # Daqiqalar va kimga xabar — `automation_rules` da (tenant sozlaydi). Quyidagisi qoidasi
    # hali qo'shilmagan kompaniyalar uchun (`make prod-reapply-template` gacha).
    if await automation.has_rules(session, tenant_id, "schedule.deal_no_contact"):
        return await automation.run_schedule(session, tenant_id, "schedule.deal_no_contact")
    config = await settings.get_settings_for(session, tenant_id)
    warn = timedelta(minutes=int(config["speed_to_lead_warn_minutes"]))
    escalate = timedelta(minutes=int(config["speed_to_lead_escalate_minutes"]))
    now = datetime.now(UTC)
    pending = (
        await session.scalars(
            select(Deal).where(
                Deal.tenant_id == tenant_id,
                Deal.stage_kind == "open",
                Deal.first_contact_at.is_(None),
                Deal.speed_alert_level < 2,
                Deal.created_at < now - warn,
                Deal.created_at > now - timedelta(days=2),
                Deal.deleted_at.is_(None),
            )
        )
    ).all()
    alerted = 0
    for deal in pending:
        age = now - deal.created_at
        level = 2 if age >= escalate else 1
        if level <= deal.speed_alert_level:
            continue
        recipients: list[UUID | None] = [deal.owner_id]
        if level == 2 and deal.owner_id is not None:
            recipients = [await notifications.manager_of(session, tenant_id, deal.owner_id)]
        if level == 2 and not any(recipients):
            recipients = list(await notifications.members_with_role(session, tenant_id, "owner"))
        await notifications.notify(
            session,
            tenant_id=tenant_id,
            membership_ids=recipients,
            kind=f"sales.speed_{level}",
            title_key=f"notify.speed_to_lead_{level}",
            params={"title": deal.title, "minutes": int(age.total_seconds() // 60)},
            link=f"/deals/{deal.id}",
        )
        deal.speed_alert_level = level
        alerted += 1
    await session.flush()
    return alerted


async def _smart_owner(
    session: AsyncSession, tenant_id: UUID, source_id: UUID | None
) -> UUID | None:
    """Manba bo'yicha eng yaxshi konversiyali menejer (yuklama oqilona bo'lsa)."""
    if not await settings.get_value(session, tenant_id, "smart_assignment"):
        return None
    members = await assignment.candidates(session, tenant_id)
    if len(members) < 2:
        return None
    since = datetime.now(UTC) - timedelta(days=90)
    rows = (
        await session.execute(
            select(Deal.owner_id, Deal.stage_kind, func.count())
            .where(
                Deal.tenant_id == tenant_id,
                Deal.owner_id.in_(members),
                Deal.created_at >= since,
                Deal.deleted_at.is_(None),
                *([Deal.source_id == source_id] if source_id else []),
            )
            .group_by(Deal.owner_id, Deal.stage_kind)
        )
    ).all()
    stats: dict[UUID, dict[str, int]] = {}
    for owner, kind, count in rows:
        if owner is not None:
            stats.setdefault(owner, {})[kind] = int(count)
    load = dict(
        (
            await session.execute(
                select(Deal.owner_id, func.count())
                .where(
                    Deal.tenant_id == tenant_id,
                    Deal.owner_id.in_(members),
                    Deal.stage_kind == "open",
                )
                .group_by(Deal.owner_id)
            )
        ).all()
    )
    average = sum(load.values()) / len(members) if load else 0

    def score(member: UUID) -> Decimal:
        data = stats.get(member, {})
        total = sum(data.values())
        if total < 5:
            return Decimal("-1")
        return Decimal(data.get("won", 0)) / Decimal(total)

    eligible = [m for m in members if load.get(m, 0) <= max(average * 1.5, average + 3)]
    best = max(eligible or members, key=lambda m: (score(m), -load.get(m, 0)))
    return best if score(best) >= 0 else None


assignment.PICKERS.append(_smart_owner)


# --- Shablon bo'limlari ---


class _PlaybookRow(template_data.Row):
    code: str
    name: dict[str, str]
    client_kinds: list[str] = []  # noqa: RUF012
    steps: list[dict[str, Any]]
    is_default: bool = False


class _ObjectionRow(template_data.Row):
    code: str
    category: str
    title: dict[str, str]
    responses: dict[str, list[str]] = {}  # noqa: RUF012


class _OfferRow(template_data.Row):
    code: str
    kind: str
    title: dict[str, str]
    description: dict[str, str] = {}  # noqa: RUF012


@template_data.section("playbooks", _PlaybookRow)
async def _seed_playbooks(session: AsyncSession, tenant_id: UUID, rows: list[_PlaybookRow]) -> int:
    return await template_data.insert_missing(
        session, Playbook, tenant_id, [r.model_dump() for r in rows]
    )


@template_data.section("objections", _ObjectionRow)
async def _seed_objections(
    session: AsyncSession, tenant_id: UUID, rows: list[_ObjectionRow]
) -> int:
    return await template_data.insert_missing(
        session,
        Objection,
        tenant_id,
        [{**r.model_dump(), "position": i} for i, r in enumerate(rows, start=1)],
    )


@template_data.section("offers", _OfferRow)
async def _seed_offers(session: AsyncSession, tenant_id: UUID, rows: list[_OfferRow]) -> int:
    return await template_data.insert_missing(
        session, Offer, tenant_id, [r.model_dump() for r in rows]
    )


def money(value: Decimal) -> str:
    return str(q2(value))
