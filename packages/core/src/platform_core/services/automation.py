"""Avtomatlashtirish qoidalari (CLAUDE.md 6): hodisa → shart → amal.

"Yangi so'rov → 5 daqiqada qo'ng'iroq vazifasi", "yutildi → tavsiya so'rash" kabi qoidalar
kodga yozilmaydi: shablondan keladi va tenant sozlaydi. Qoida `outbox` hodisasiga obuna:

    trigger:    deal.stage_changed
    conditions: [{"field": "to_kind", "op": "eq", "value": "won"}]
    actions:    [{"type": "create_task", "title": {"uz": "Tavsiya so'rang"}, "kind": "referral",
                  "assignee": "owner", "due_in_minutes": 1440}]

Vaqtga bog'liq qoidalar ham shu yerda (kodga yozilmaydi, tenant daqiqa/kunni o'zgartiradi):

- `schedule.<kuzatuvchi>` — worker davriy chaqiradi (`run_schedule`). Kuzatuvchi nomzod
  obyektlarni va ularning kontekstini beradi (`minutes_waiting` ...), shart va amal — qoidada.
  Bitta obyekt uchun qoida bir marta ishlaydi (`automation_runs`).
    schedule.deal_no_contact         — yangi so'rovga birinchi aloqa yo'q (speed to lead)
    schedule.conversation_unanswered — mijoz xabari javobsiz (ish vaqtida, SLA)
- `retention.at_risk` — mijoz "xavf ostida" holatiga o'tdi (retention moduli, `run_inline`).
- `manual.deal_rethink` — menejer "o'ylab ko'raman" bosdi: eslatma muddati shu qoidadan
  (`action_minutes`).
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any
from uuid import UUID

from pydantic import Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.i18n import _SafeParams, localized, translate
from platform_core.models import OutboxEvent, Tenant
from platform_core.models.crm import AutomationRule, AutomationRun, Contact, Deal, Task
from platform_core.models.inbox import Conversation
from platform_core.schemas.crm import AutomationRuleIn
from platform_core.services import notifications, outbox, settings, tasks
from platform_core.worktime import work_seconds_between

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


async def _targets(
    session: AsyncSession, tenant_id: UUID, action: dict[str, Any], context: dict[str, Any]
) -> list[UUID]:
    """`to` — bitta yoki ro'yxat; hech kim topilmasa `fallback` (masalan, `role:owner`)."""
    targets = action.get("to", "owner")
    found: list[UUID] = []
    for target in targets if isinstance(targets, list) else [targets]:
        found.extend(await _recipients(session, tenant_id, str(target), context))
    if not found and action.get("fallback"):
        found = await _recipients(session, tenant_id, str(action["fallback"]), context)
    return found


async def _execute(
    session: AsyncSession,
    rule: AutomationRule,
    *,
    tenant_id: UUID,
    event_type: str,
    context: dict[str, Any],
    lang: str,
    entity_key: str,
) -> None:
    for index, action in enumerate(rule.actions):
        kind = action.get("type")
        if kind == "create_task":
            assignees = await _recipients(
                session, tenant_id, action.get("assignee", "owner"), context
            )
            due = datetime.now(UTC) + timedelta(minutes=int(action.get("due_in_minutes", 60)))
            deal_id = context.get("deal_id") or (
                context.get("id") if event_type.startswith("deal.") else None
            )
            if await _already_settled(session, event_type, deal_id, action):
                continue
            description = (
                translate(str(action["description_key"]), lang, context)
                if action.get("description_key")
                else _render(action.get("description"), lang, context) or None
            )
            await tasks.create_auto_task(
                session,
                tenant_id=tenant_id,
                title=_render(action.get("title"), lang, context) or rule.name,
                description=description,
                assignee_id=assignees[0] if assignees else None,
                due_at=due,
                kind=action.get("kind", "todo"),
                priority=action.get("priority", "normal"),
                contact_id=_uuid_or_none(context.get("contact_id")),
                deal_id=_uuid_or_none(deal_id),
                source="rule",
                rule_code=rule.code,
                dedupe_key=f"rule:{rule.code}:{index}:{entity_key}",
            )
        elif kind == "notify":
            recipients = await _targets(session, tenant_id, action, context)
            params = (
                {str(k): _render(v, lang, context) for k, v in action["params"].items()}
                if isinstance(action.get("params"), dict)
                else {"rule": rule.name, "text": _render(action.get("text"), lang, context)}
            )
            await notifications.notify(
                session,
                tenant_id=tenant_id,
                membership_ids=recipients,
                kind=str(action.get("kind") or f"rule.{rule.code}"),
                title_key=action.get("title_key", "notify.rule"),
                params=params,
                link=_render(action["link"], lang, context) if action.get("link") else None,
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
            await _execute(
                session,
                rule,
                tenant_id=event.tenant_id,
                event_type=event.event_type,
                context=context,
                lang=lang,
                entity_key=str(context.get("id", event.id)),
            )
            rule.last_run_at = datetime.now(UTC)
    await session.flush()


# --- Vaqtga bog'liq qoidalar ---

Candidates = list[tuple[str, dict[str, Any]]]
Watcher = Callable[[AsyncSession, Tenant, dict[str, Any]], Awaitable[Candidates]]
_WATCHERS: dict[str, Watcher] = {}


def watcher(trigger: str) -> Callable[[Watcher], Watcher]:
    """`schedule.*` kuzatuvchisi: (takrorlanmas kalit, kontekst) juftliklarini qaytaradi."""

    def decorator(fn: Watcher) -> Watcher:
        _WATCHERS[trigger] = fn
        return fn

    return decorator


def _columns(obj: Any) -> dict[str, Any]:
    return {c: getattr(obj, c) for c in obj.__table__.columns.keys()}  # noqa: SIM118


async def active_rules(
    session: AsyncSession, tenant_id: UUID, trigger: str
) -> list[AutomationRule]:
    return list(
        (
            await session.scalars(
                select(AutomationRule)
                .where(
                    AutomationRule.tenant_id == tenant_id,
                    AutomationRule.trigger == trigger,
                    AutomationRule.active.is_(True),
                    AutomationRule.deleted_at.is_(None),
                )
                .order_by(AutomationRule.code)
            )
        ).all()
    )


async def has_rules(session: AsyncSession, tenant_id: UUID, trigger: str) -> bool:
    """Tenantda shu trigger uchun qoida bormi (o'chirilgan/nofaol ham hisob: tenant ataylab
    o'chirgan bo'lsa, eski koddagi xatti-harakat qaytib kelmasligi kerak)."""
    found = await session.scalar(
        select(AutomationRule.id)
        .where(AutomationRule.tenant_id == tenant_id, AutomationRule.trigger == trigger)
        .limit(1)
    )
    return found is not None


async def action_minutes(
    session: AsyncSession, tenant_id: UUID, trigger: str, *, action_type: str = "create_task"
) -> int | None:
    """Faol qoidadagi amal muddati (`due_in_minutes`); qoida yo'q bo'lsa — None."""
    for rule in await active_rules(session, tenant_id, trigger):
        for action in rule.actions or []:
            if action.get("type") == action_type and action.get("due_in_minutes") is not None:
                return int(action["due_in_minutes"])
    return None


async def _claim(session: AsyncSession, tenant_id: UUID, rule_id: UUID, key: str) -> bool:
    inserted = await session.scalar(
        insert(AutomationRun)
        .values(tenant_id=tenant_id, rule_id=rule_id, dedupe_key=key[:300])
        .on_conflict_do_nothing(index_elements=["tenant_id", "rule_id", "dedupe_key"])
        .returning(AutomationRun.id)
    )
    return inserted is not None


async def run_inline(
    session: AsyncSession,
    tenant: Tenant,
    trigger: str,
    context: dict[str, Any],
    *,
    entity_key: str,
) -> bool:
    """Modul o'z holat o'zgarishida qoidalarni darhol bajaradi. Biror qoida ishladimi."""
    fired = False
    for rule in await active_rules(session, tenant.id, trigger):
        if matches(rule.conditions or [], context):
            await _execute(
                session,
                rule,
                tenant_id=tenant.id,
                event_type=trigger,
                context=context,
                lang=tenant.default_language,
                entity_key=entity_key,
            )
            rule.last_run_at = datetime.now(UTC)
            fired = True
    await session.flush()
    return fired


async def run_schedule(session: AsyncSession, tenant_id: UUID, trigger: str) -> int:
    """`schedule.*` qoidalari: kuzatuvchi nomzodlari × qoidalar. Nechta obyekt uchun ishladi."""
    rules = await active_rules(session, tenant_id, trigger)
    tenant = await session.get(Tenant, tenant_id)
    if not rules or tenant is None or trigger not in _WATCHERS:
        return 0
    config = await settings.get_settings_for(session, tenant_id)
    now = datetime.now(UTC)
    fired_objects = 0
    for key, context in await _WATCHERS[trigger](session, tenant, config):
        fired = False
        for rule in rules:
            if not matches(rule.conditions or [], context):
                continue
            if not await _claim(session, tenant_id, rule.id, key):
                continue
            await _execute(
                session,
                rule,
                tenant_id=tenant_id,
                event_type=trigger,
                context=context,
                lang=tenant.default_language,
                entity_key=key,
            )
            rule.last_run_at = now
            fired = True
        fired_objects += fired
    await session.flush()
    return fired_objects


@watcher("schedule.deal_no_contact")
async def _deals_without_contact(
    session: AsyncSession, tenant: Tenant, config: dict[str, Any]
) -> Candidates:
    """Ochiq, hali bog'lanilmagan yangi so'rovlar (oxirgi 2 kun): `minutes_waiting`."""
    now = datetime.now(UTC)
    rows = (
        await session.scalars(
            select(Deal).where(
                Deal.tenant_id == tenant.id,
                Deal.stage_kind == "open",
                Deal.first_contact_at.is_(None),
                Deal.created_at > now - timedelta(days=2),
                Deal.deleted_at.is_(None),
            )
        )
    ).all()
    return [
        (
            str(deal.id),
            {
                **_columns(deal),
                "deal_id": deal.id,
                "minutes_waiting": int((now - deal.created_at).total_seconds() // 60),
            },
        )
        for deal in rows
    ]


@watcher("schedule.conversation_unanswered")
async def _unanswered_conversations(
    session: AsyncSession, tenant: Tenant, config: dict[str, Any]
) -> Candidates:
    """Javob kutayotgan suhbatlar: `minutes_waiting` — ish vaqtidagi daqiqalar."""
    now = datetime.now(UTC)
    rows = (
        await session.scalars(
            select(Conversation).where(
                Conversation.tenant_id == tenant.id,
                Conversation.awaiting_since.is_not(None),
                Conversation.status == "open",
                Conversation.handler == "human",
                Conversation.deleted_at.is_(None),
            )
        )
    ).all()
    result: Candidates = []
    for conversation in rows:
        assert conversation.awaiting_since is not None  # noqa: S101 - so'rov sharti
        elapsed = work_seconds_between(
            conversation.awaiting_since, now, tenant.timezone, config.get("work_hours")
        )
        result.append(
            (
                f"{conversation.id}:{conversation.awaiting_since.isoformat()}",
                {**_columns(conversation), "minutes_waiting": elapsed // 60},
            )
        )
    return result


# --- Shablon bo'limi ---


async def _already_settled(
    session: AsyncSession, event_type: str, deal_id: Any, action: dict[str, Any]
) -> bool:
    """Hodisa kechikib qayta ishlansa: bitim allaqachon yopilgan yoki mijoz bilan bog'lanilgan
    bo'lsa, "yangi so'rovga bog'laning" vazifasi ochilmaydi (tasks.settle_deal_tasks bilan bir xil)."""
    if event_type != "deal.created" or not deal_id:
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
    active: bool = True


def resolve_settings(value: Any, config: dict[str, Any]) -> Any:
    """Shablondagi `{setting: kalit, times: N}` → tenant sozlamasidagi qiymat × N.

    Qoida yaratilayotgan paytdagi sozlamadan olinadi: mavjud kompaniyaga qo'shilganda ham
    xatti-harakat (daqiqa, kun) o'zgarmaydi. Keyin tenant qoidani o'zi sozlaydi."""
    if isinstance(value, dict):
        if set(value) <= {"setting", "times"} and "setting" in value:
            base = Decimal(str(config[str(value["setting"])]))
            result = base * Decimal(str(value.get("times", 1)))
            return int(result) if result == result.to_integral_value() else str(result)
        return {k: resolve_settings(v, config) for k, v in value.items()}
    if isinstance(value, list):
        return [resolve_settings(v, config) for v in value]
    return value


@template_data.section("automation_rules", _RuleRow)
async def _seed_rules(session: AsyncSession, tenant_id: UUID, rows: list[_RuleRow]) -> int:
    config = await settings.get_settings_for(session, tenant_id)
    return await template_data.insert_missing(
        session,
        AutomationRule,
        tenant_id,
        [resolve_settings(r.model_dump(), config) for r in rows],
    )
