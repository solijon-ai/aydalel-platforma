"""Vazifa va eslatmalar (CLAUDE.md 6, 7.1): mas'ul, muddat, bog'langan obyekt.

Tizim yaratadigan vazifalar (`create_auto_task`) `dedupe_key` bilan: bir xil sabab uchun
ochiq vazifa ikki marta yaratilmaydi (outbox obunachisi qayta chaqirilsa ham).
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict
from platform_core.models.crm import AutomationRule, Task
from platform_core.rbac import Principal
from platform_core.schemas.crm import TaskIn
from platform_core.services import audit, notifications, outbox


async def _before_save(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Task | None
) -> dict[str, Any]:
    status = data.get("status")
    if status == "done" and (existing is None or existing.status != "done"):
        data["completed_at"] = datetime.now(UTC)
        data["completed_by"] = principal.membership_id
    elif status == "open" and existing is not None and existing.status != "open":
        data["completed_at"] = None
        data["completed_by"] = None
    return data


async def _after_save(
    session: AsyncSession, principal: Principal, task: Task, changes: dict[str, Any], created: bool
) -> None:
    assignee_changed = created or "assignee_id" in changes
    if assignee_changed and task.assignee_id and task.assignee_id != principal.membership_id:
        await notifications.notify(
            session,
            tenant_id=task.tenant_id,
            membership_ids=[task.assignee_id],
            kind="task.assigned",
            title_key="notify.task_assigned",
            params={"title": task.title},
            link=f"/tasks/{task.id}",
        )
    if not created and changes.get("status") == "done":
        await outbox.emit(
            session,
            tenant_id=task.tenant_id,
            event_type="task.completed",
            payload={"id": str(task.id), "kind": task.kind, "deal_id": str(task.deal_id or "")},
        )


SPEC = resources.register(
    resources.ResourceSpec(
        key="tasks",
        object_type="task",
        model=Task,
        fields=TaskIn,
        read="tasks.read",
        manage="tasks.manage",
        tag="tasks",
        owner_field="assignee_id",
        search=("title",),
        filters=("status", "kind", "assignee_id", "contact_id", "deal_id", "source", "priority"),
        ranges=("due_at", "created_at"),
        readonly={
            "completed_at": datetime,
            "completed_by": UUID,
            "source": str,
            "rule_code": str,
        },
        custom_fields_entity=None,
        before_save=_before_save,
        after_save=_after_save,
    )
)


async def create_auto_task(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    title: str,
    assignee_id: UUID | None,
    due_at: datetime | None,
    kind: str = "todo",
    priority: str = "normal",
    contact_id: UUID | None = None,
    deal_id: UUID | None = None,
    related_type: str | None = None,
    related_id: UUID | None = None,
    source: str = "auto",
    rule_code: str | None = None,
    dedupe_key: str | None = None,
    description: str | None = None,
) -> UUID | None:
    """Tizim vazifasi. Shu `dedupe_key` bilan ochiq vazifa bo'lsa — yangisi yaratilmaydi."""
    values = {
        "tenant_id": tenant_id,
        "title": title[:300],
        "description": description,
        "kind": kind,
        "assignee_id": assignee_id,
        "due_at": due_at,
        "priority": priority,
        "contact_id": contact_id,
        "deal_id": deal_id,
        "related_type": related_type,
        "related_id": related_id,
        "source": source,
        "rule_code": rule_code,
        "dedupe_key": dedupe_key,
    }
    base = insert(Task).values(**values)
    if dedupe_key is not None:
        base = base.on_conflict_do_nothing(
            index_elements=["tenant_id", "dedupe_key"],
            index_where=(Task.dedupe_key.is_not(None)) & (Task.status == "open"),
        )
    task_id = (await session.execute(base.returning(Task.id))).scalar_one_or_none()
    if task_id is None:
        return None
    await outbox.emit(
        session,
        tenant_id=tenant_id,
        event_type="task.created",
        payload={"id": str(task_id), "kind": kind, "source": source},
    )
    if assignee_id is not None:
        await notifications.notify(
            session,
            tenant_id=tenant_id,
            membership_ids=[assignee_id],
            kind="task.assigned",
            title_key="notify.task_assigned",
            params={"title": title},
            link=f"/tasks/{task_id}",
        )
    return task_id


async def cancel_auto_tasks(session: AsyncSession, tenant_id: UUID, dedupe_key: str) -> None:
    await session.execute(
        update(Task)
        .where(Task.tenant_id == tenant_id, Task.dedupe_key == dedupe_key, Task.status == "open")
        .values(status="canceled")
    )


async def settle_deal_tasks(
    session: AsyncSession, tenant_id: UUID, deal_id: UUID, *, reason: str
) -> int:
    """Bitim holati o'zgarganda eskirgan avtomatik vazifalarni yopadi (ro'yxat tozaligi uchun).

    - `first_contact`: "yangi so'rovga bog'laning" turidagi vazifalar (`deal.created` qoidasidan,
      qo'ng'iroq turi) bajarildi deb belgilanadi — menejer bog'landi.
    - `closed`: bitim yutildi/yo'qotildi — shu bitimning barcha ochiq avtomatik vazifalari bekor.
      (Yopilishdan keyin keladigan qoidalar, masalan tavsiya so'rash, keyin yaratiladi.)
    Qo'lda yaratilgan vazifalarga tegilmaydi.
    """
    conditions = [
        Task.tenant_id == tenant_id,
        Task.deal_id == deal_id,
        Task.status == "open",
        Task.source != "manual",
        Task.deleted_at.is_(None),
    ]
    values: dict[str, object]
    if reason == "first_contact":
        created_rules = select(AutomationRule.code).where(
            AutomationRule.tenant_id == tenant_id, AutomationRule.trigger == "deal.created"
        )
        conditions += [Task.kind == "call", Task.rule_code.in_(created_rules)]
        values = {
            "status": "done",
            "completed_at": datetime.now(UTC),
            "result": "auto:first_contact",
        }
    elif reason == "closed":
        values = {"status": "canceled", "result": "auto:deal_closed"}
    else:
        raise ValueError(reason)
    result = await session.execute(update(Task).where(*conditions).values(**values))
    return int(getattr(result, "rowcount", 0) or 0)


async def complete(
    session: AsyncSession, principal: Principal, task_id: UUID, result: str | None
) -> Task:
    task: Task = await resources.load(
        session, principal, SPEC, task_id, permission=SPEC.manage, for_update=True
    )
    if task.status != "open":
        raise Conflict("tasks.not_open")
    updated: Task = await resources.update_item(
        session,
        principal,
        SPEC,
        task_id,
        {"status": "done", "result": result},
        obj=task,
    )
    return updated


async def open_count(session: AsyncSession, tenant_id: UUID, assignee_id: UUID) -> int:
    rows = await session.execute(
        select(Task.id).where(
            Task.tenant_id == tenant_id,
            Task.assignee_id == assignee_id,
            Task.status == "open",
            Task.deleted_at.is_(None),
        )
    )
    return len(rows.all())


__all__ = [
    "SPEC",
    "audit",
    "cancel_auto_tasks",
    "complete",
    "create_auto_task",
    "open_count",
    "settle_deal_tasks",
]
