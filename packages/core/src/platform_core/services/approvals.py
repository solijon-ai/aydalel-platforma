"""Tasdiqlash oqimi (CLAUDE.md 7.11): menejer so'raydi → rahbar tasdiqlaydi yoki rad etadi.

Har bir tur o'z ishlovchisini ro'yxatdan o'tkazadi (`@handler("price_change")`): tasdiq
berilganda yoki rad etilganda shu ishlovchi obyektni yangilaydi. Owner'ga Telegram tugmalari
`approval.requested` hodisasi orqali yuboriladi.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Mapping
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict, PermissionDenied
from platform_core.models.crm import Approval
from platform_core.rbac import Principal
from platform_core.services import audit, notifications, outbox

Handler = Callable[[AsyncSession, Approval, bool, UUID | None], Awaitable[None]]
_HANDLERS: dict[str, Handler] = {}


def handler(kind: str) -> Callable[[Handler], Handler]:
    def register(fn: Handler) -> Handler:
        _HANDLERS[kind] = fn
        return fn

    return register


class _ApprovalFields(BaseModel):
    kind: str
    object_type: str
    object_id: UUID
    reason: str | None = None


SPEC = resources.register(
    resources.ResourceSpec(
        key="approvals",
        object_type="approval",
        model=Approval,
        fields=_ApprovalFields,
        read="approvals.read",
        manage="approvals.decide",
        tag="approvals",
        owner_field="requested_by",
        filters=("status", "kind", "object_type", "object_id", "requested_by"),
        ranges=("created_at",),
        readonly={
            "status": str,
            "payload": dict[str, Any],
            "requested_by": UUID,
            "decision_note": str,
            "decided_by": UUID,
            "decided_at": datetime,
        },
        creatable=False,
        updatable=False,
        deletable=False,
    )
)


async def request(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    kind: str,
    object_type: str,
    object_id: UUID,
    requested_by: UUID | None,
    reason: str | None = None,
    payload: Mapping[str, Any] | None = None,
) -> Approval:
    """Yangi so'rov. Shu obyekt va tur bo'yicha oldingi kutilayotgan so'rov bekor qilinadi."""
    await session.execute(
        update(Approval)
        .where(
            Approval.tenant_id == tenant_id,
            Approval.object_id == object_id,
            Approval.kind == kind,
            Approval.status == "pending",
        )
        .values(status="canceled", decided_at=datetime.now(UTC))
    )
    approval = Approval(
        tenant_id=tenant_id,
        kind=kind,
        object_type=object_type,
        object_id=object_id,
        requested_by=requested_by,
        created_by=requested_by,
        reason=reason,
        payload=dict(payload or {}),
    )
    session.add(approval)
    await session.flush()
    await audit.record(
        session,
        tenant_id=tenant_id,
        action="approval.requested",
        object_type="approval",
        object_id=approval.id,
        new={"kind": kind, "object_type": object_type, "object_id": str(object_id)},
    )
    await outbox.emit(
        session,
        tenant_id=tenant_id,
        event_type="approval.requested",
        payload={"id": str(approval.id), "kind": kind, "object_id": str(object_id)},
    )
    deciders = await notifications.members_with_permission(session, tenant_id, "approvals.decide")
    await notifications.notify(
        session,
        tenant_id=tenant_id,
        membership_ids=[d for d in deciders if d != requested_by],
        kind="approval.requested",
        title_key=f"notify.approval_{kind}",
        params={"reason": reason or ""},
        link=f"/approvals/{approval.id}",
    )
    return approval


async def cancel_pending(
    session: AsyncSession, tenant_id: UUID, object_id: UUID, kinds: tuple[str, ...]
) -> None:
    await session.execute(
        update(Approval)
        .where(
            Approval.tenant_id == tenant_id,
            Approval.object_id == object_id,
            Approval.kind.in_(kinds),
            Approval.status == "pending",
        )
        .values(status="canceled", decided_at=datetime.now(UTC))
    )


async def decide(
    session: AsyncSession,
    principal: Principal,
    approval_id: UUID,
    *,
    approve: bool,
    note: str | None = None,
) -> Approval:
    if not principal.can("approvals.decide"):
        raise PermissionDenied()
    approval = (
        await session.scalars(
            select(Approval)
            .where(Approval.id == approval_id, Approval.tenant_id == principal.tenant_id)
            .with_for_update()
        )
    ).one_or_none()
    if approval is None:
        from platform_core.errors import NotFound

        raise NotFound()
    if approval.status != "pending":
        raise Conflict("approvals.already_decided")
    if approval.requested_by == principal.membership_id and not principal.is_superuser:
        raise PermissionDenied("approvals.self_decision")
    approval.status = "approved" if approve else "rejected"
    approval.decision_note = note
    approval.decided_by = principal.membership_id
    approval.decided_at = datetime.now(UTC)
    await session.flush()
    fn = _HANDLERS.get(approval.kind)
    if fn is not None:
        await fn(session, approval, approve, principal.membership_id)
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="approval.approved" if approve else "approval.rejected",
        object_type="approval",
        object_id=approval.id,
        new={"note": note or "", "kind": approval.kind},
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type="approval.decided",
        payload={"id": str(approval.id), "kind": approval.kind, "approved": approve},
    )
    await notifications.notify(
        session,
        tenant_id=principal.tenant_id,
        membership_ids=[approval.requested_by],
        kind="approval.decided",
        title_key="notify.approval_approved" if approve else "notify.approval_rejected",
        params={"note": note or ""},
        link=f"/approvals/{approval.id}",
    )
    return approval
