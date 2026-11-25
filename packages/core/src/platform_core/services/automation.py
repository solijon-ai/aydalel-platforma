"""Avtomatlashtirish qoidalari (CLAUDE.md 6): hodisa → shart → amal.

"Yangi so'rov → 5 daqiqada qo'ng'iroq vazifasi", "yutildi → tavsiya so'rash" kabi qoidalar
kodga yozilmaydi: shablondan keladi va tenant sozlaydi. Qoida `outbox` hodisasiga obuna:

    trigger:    deal.stage_changed
    conditions: [{"field": "to_kind", "op": "eq", "value": "won"}]
    actions:    [{"type": "create_task", "title": {"uz": "Tavsiya so'rang"}, "kind": "referral",
                  "assignee": "owner", "due_in_minutes": 1440}]
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any
from uuid import UUID

from pydantic import Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.i18n import _SafeParams, localized
from platform_core.models import OutboxEvent, Tenant
from platform_core.models.crm import AutomationRule, Contact, Deal, Task
from platform_core.schemas.crm import AutomationRuleIn
from platform_core.services import notifications, outbox, tasks

logger = logging.getLogger(__name__)

_SKIP_PREFIXES = ("notification.", "automation.", "security.", "auth.")
_ENTITY_MODELS: dict[str, type[Any]] = {"deal": Deal, "contact": Contact, "task": Task}

SPEC = resources.register(
    resources.ResourceSpec(
        key="automation-rules",
        reference=True,
        object_type="automation_rule",
        model=AutomationRule,
        fields=AutomationRuleIn,
        read="tenant.read",
        manage="tenant.manage",
        tag="settings",
        filters=("trigger", "active"),
        immutable=("code",),
    )
)


def _number(value: Any) -> Decimal | None:
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


def matches(conditions: list[dict[str, Any]], context: dict[str, Any]) -> bool:
    for condition in conditions:
        value = context.get(str(condition.get("field", "")))
        expected = condition.get("value")
        op = condition.get("op", "eq")
        if op == "eq" and str(value) != str(expected):
            return False
        if op == "ne" and str(value) == str(expected):
            return False
        if op == "in" and str(value) not in {str(v) for v in expected or []}:
            return False
        if op == "not_in" and str(value) in {str(v) for v in expected or []}:
            return False
        if op == "exists" and value in (None, "", []):
            return False
        if op == "empty" and value not in (None, "", []):
            return False
        if op in {"gt", "gte", "lt", "lte"}:
            left, right = _number(value), _number(expected)
            if left is None or right is None:
                return False
            ok = {
                "gt": left > right,
                "gte": left >= right,
                "lt": left < right,
                "lte": left <= right,
            }[op]
            if not ok:
                return False
    return True


async def _context(session: AsyncSession, event: OutboxEvent) -> dict[str, Any]:
    context: dict[str, Any] = {"event": event.event_type, **event.payload}
    prefix = event.event_type.split(".", 1)[0]
    model = _ENTITY_MODELS.get(prefix)
    raw_id = event.payload.get("id")
    if model is not None and raw_id:
        try:
            obj = await session.get(model, UUID(str(raw_id)))
        except ValueError:
            obj = None
        if obj is not None and obj.tenant_id == event.tenant_id:
            for column in model.__table__.columns.keys():  # noqa: SIM118 - ustun nomlari
                context.setdefault(column, getattr(obj, column))
            if prefix == "deal" and obj.contact_id:
                contact = await session.get(Contact, obj.contact_id)
                if contact is not None:
                    context.setdefault("contact_name", contact.full_name)
                    context.setdefault("contact_phone", contact.phone or "")
    return context


async def _recipients(
    session: AsyncSession, tenant_id: UUID, target: str, context: dict[str, Any]
) -> list[UUID]:
    def as_uuid(value: Any) -> UUID | None:
        try:
            return value if isinstance(value, UUID) else UUID(str(value))
        except ValueError:
            return None

    if target in {"owner", "assignee"}:
        member = as_uuid(context.get("owner_id") or context.get("assignee_id"))
        return [member] if member else []
    if target == "manager_of_owner":
        owner = as_uuid(context.get("owner_id") or context.get("assignee_id"))
        manager = await notifications.manager_of(session, tenant_id, owner) if owner else None
        return [manager] if manager else []
    if target.startswith("role:"):
        return await notifications.members_with_role(session, tenant_id, target[5:])
    if target.startswith("permission:"):
        return await notifications.members_with_permission(session, tenant_id, target[11:])
    return []


def _render(template: Any, lang: str, context: dict[str, Any]) -> str:
    text = localized(template, lang) if isinstance(template, dict) else str(template or "")
    return text.format_map(_SafeParams({k: v for k, v in context.items() if v is not None}))


async def _execute(
    session: AsyncSession,
    rule: AutomationRule,
    event: OutboxEvent,
    context: dict[str, Any],
    lang: str,
) -> None:
    entity_id = str(context.get("id", event.id))
    for index, action in enumerate(rule.actions):
        kind = action.get("type")
        if kind == "create_task":
            assignees = await _recipients(
                session, event.tenant_id, action.get("assignee", "owner"), context
            )
            due = datetime.now(UTC) + timedelta(minutes=int(action.get("due_in_minutes", 60)))
            deal_id = context.get("id") if event.event_type.startswith("deal.") else None
            if await _already_settled(session, event, deal_id, action):
                continue
            await tasks.create_auto_task(
                session,
                tenant_id=event.tenant_id,
                title=_render(action.get("title"), lang, context) or rule.name,
                assignee_id=assignees[0] if assignees else None,
                due_at=due,
                kind=action.get("kind", "todo"),
                priority=action.get("priority", "normal"),
                contact_id=_uuid_or_none(context.get("contact_id")),
                deal_id=_uuid_or_none(deal_id),
                source="rule",
                rule_code=rule.code,
                dedupe_key=f"rule:{rule.code}:{index}:{entity_id}",
            )
        elif kind == "notify":
            recipients = await _recipients(
                session, event.tenant_id, action.get("to", "owner"), context
            )
            await notifications.notify(
                session,
                tenant_id=event.tenant_id,
                membership_ids=recipients,
                kind=f"rule.{rule.code}",
                title_key=action.get("title_key", "notify.rule"),
                params={"rule": rule.name, "text": _render(action.get("text"), lang, context)},
                link=action.get("link"),
            )
        else:
            logger.warning("noma'lum amal turi", extra={"rule": rule.code, "type": str(kind)})


def _uuid_or_none(value: Any) -> UUID | None:
    if value in (None, ""):
        return None
    try:
        return value if isinstance(value, UUID) else UUID(str(value))
    except ValueError:
        return None


@outbox.on("*")
async def run_rules(session: AsyncSession, event: OutboxEvent) -> None:
    if event.event_type.startswith(_SKIP_PREFIXES):
        return
    rules = (
        await session.scalars(
            select(AutomationRule).where(
                AutomationRule.tenant_id == event.tenant_id,
                AutomationRule.trigger == event.event_type,
                AutomationRule.active.is_(True),
                AutomationRule.deleted_at.is_(None),
            )
        )
    ).all()
    if not rules:
        return
    context = await _context(session, event)
    tenant = await session.get(Tenant, event.tenant_id)
    lang = tenant.default_language if tenant else "uz"
    for rule in rules:
        if matches(rule.conditions or [], context):
            await _execute(session, rule, event, context, lang)
            rule.last_run_at = datetime.now(UTC)
    await session.flush()


# --- Shablon bo'limi ---


async def _already_settled(
    session: AsyncSession, event: OutboxEvent, deal_id: Any, action: dict[str, Any]
) -> bool:
    """Hodisa kechikib qayta ishlansa: bitim allaqachon yopilgan yoki mijoz bilan bog'lanilgan
    bo'lsa, "yangi so'rovga bog'laning" vazifasi ochilmaydi (tasks.settle_deal_tasks bilan bir xil)."""
    if event.event_type != "deal.created" or not deal_id:
        return False
    deal = await session.get(Deal, _uuid_or_none(deal_id))
    if deal is None:
        return False
    if deal.stage_kind != "open":
        return True
    return action.get("kind") == "call" and deal.first_contact_at is not None


from platform_core.services import template_data  # noqa: E402


class _RuleRow(template_data.Row):
    code: str
    name: str
    trigger: str
    conditions: list[dict[str, Any]] = Field(default_factory=list)
    actions: list[dict[str, Any]]


@template_data.section("automation_rules", _RuleRow)
async def _seed_rules(session: AsyncSession, tenant_id: UUID, rows: list[_RuleRow]) -> int:
    return await template_data.insert_missing(
        session, AutomationRule, tenant_id, [r.model_dump() for r in rows]
    )
