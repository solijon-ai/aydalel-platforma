"""Telefoniya (CLAUDE.md 7.13): kompaniya raqamlari, yozuvlar, mijoz kartasiga bog'lash,
javobsiz qo'ng'iroqqa vazifa. Provayder tanlanmagan — ulagich hodisani umumiy formatga
(`TelephonyEvent`) aylantiradi; qaysi liniyaga qo'ng'iroq bo'lgani — so'rov manbasi
("kanal telefon raqami", 7.8)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.models.crm import LeadSource
from platform_core.models.inbox import Integration
from platform_core.models.sales import Call, CallScore
from platform_core.phones import try_normalize_phone
from platform_core.rbac import Principal
from platform_core.schemas.crm import TimelineEntry
from platform_core.schemas.sales import CallScoreIn, TelephonyEvent
from platform_core.services import (
    assignment,
    audit,
    contacts,
    deals,
    outbox,
    settings,
    tasks,
)


class _CallFields(BaseModel):
    direction: str
    status: str
    from_phone: str | None = None
    to_phone: str | None = None
    line: str | None = None
    contact_id: UUID | None = None
    membership_id: UUID | None = None
    deal_id: UUID | None = None
    started_at: datetime
    duration_seconds: int = 0
    recording_key: str | None = None
    transcript: str | None = None
    summary: str | None = None


CALLS = resources.register(
    resources.ResourceSpec(
        key="calls",
        object_type="call",
        model=Call,
        fields=_CallFields,
        read="calls.read",
        manage="calls.manage",
        tag="telephony",
        owner_field="membership_id",
        filters=("direction", "status", "contact_id", "membership_id", "deal_id", "line"),
        ranges=("started_at",),
        creatable=False,
        updatable=False,
        deletable=False,
    )
)

CALL_SCORES = resources.register(
    resources.ResourceSpec(
        key="call-scores",
        object_type="call_score",
        model=CallScore,
        fields=CallScoreIn,
        read="calls.read",
        manage="sales_method.manage",
        tag="sales",
        owner_field="membership_id",
        filters=("membership_id", "call_id", "conversation_id"),
        ranges=("created_at",),
        readonly={"source": str},
    )
)


async def ingest(session: AsyncSession, integration: Integration, event: TelephonyEvent) -> Call:
    """Qo'ng'iroq hodisasi: idempotent (provayder + call_id), mijoz telefon bo'yicha topiladi."""
    tenant_id = integration.tenant_id
    code = str(await settings.get_value(session, tenant_id, "phone_country_code"))
    client_raw = event.from_phone if event.direction == "in" else event.to_phone
    line_raw = event.to_phone if event.direction == "in" else event.from_phone
    client_phone = try_normalize_phone(client_raw, code)
    line = try_normalize_phone(line_raw, code) or line_raw
    extensions: dict[str, Any] = integration.settings.get("extensions") or {}
    staff_id = None
    if event.extension and extensions.get(event.extension):
        try:
            staff_id = UUID(str(extensions[event.extension]))
        except ValueError:
            staff_id = None

    call = await session.scalar(
        select(Call).where(
            Call.tenant_id == tenant_id,
            Call.provider == integration.kind + ":" + integration.name,
            Call.external_id == event.call_id,
        )
    )
    created = call is None
    if call is None:
        call = Call(
            tenant_id=tenant_id,
            provider=integration.kind + ":" + integration.name,
            external_id=event.call_id,
            direction=event.direction,
            status=event.status,
            started_at=event.started_at,
        )
        session.add(call)
    call.status = event.status
    call.duration_seconds = event.duration
    call.from_phone = try_normalize_phone(event.from_phone, code) or event.from_phone
    call.to_phone = try_normalize_phone(event.to_phone, code) or event.to_phone
    call.line = line
    call.recording_key = event.recording_url or call.recording_key
    call.membership_id = staff_id or call.membership_id

    if client_phone and call.contact_id is None:
        source_id = None
        if line:
            source_id = await session.scalar(
                select(LeadSource.id).where(
                    LeadSource.tenant_id == tenant_id,
                    LeadSource.phone == line,
                    LeadSource.deleted_at.is_(None),
                )
            )
        source_id = source_id or await session.scalar(
            select(LeadSource.id).where(
                LeadSource.tenant_id == tenant_id,
                LeadSource.code == "phone",
                LeadSource.deleted_at.is_(None),
            )
        )
        contact, _ = await contacts.resolve_contact(
            session,
            tenant_id=tenant_id,
            channel="phone",
            external_id=client_phone,
            phone=client_phone,
            source_id=source_id,
        )
        call.contact_id = contact.id
        deal = await deals.open_deal_of(session, tenant_id, contact.id)
        if deal is None and event.direction == "in":
            owner = staff_id or await assignment.pick_owner(
                session, tenant_id, contact=contact, source_id=source_id
            )
            if contact.owner_id is None:
                contact.owner_id = owner
            deal = await deals.create_system_deal(
                session,
                tenant_id=tenant_id,
                title=f"☎ {contact.full_name}",
                contact=contact,
                source_id=source_id,
                owner_id=owner,
            )
        if deal is not None:
            call.deal_id = deal.id
            if event.status == "answered":
                await deals.mark_first_contact(session, deal)
        call.membership_id = call.membership_id or contact.owner_id
    await session.flush()

    if event.event == "call.ended" and event.status == "missed" and event.direction == "in":
        await tasks.create_auto_task(
            session,
            tenant_id=tenant_id,
            title=f"Javobsiz qo'ng'iroq: {call.from_phone or ''}",
            assignee_id=call.membership_id,
            due_at=datetime.now(UTC) + timedelta(minutes=10),
            kind="call",
            priority="high",
            contact_id=call.contact_id,
            deal_id=call.deal_id,
            dedupe_key=f"missed:{call.id}",
        )
    if created:
        await audit.record(
            session,
            tenant_id=tenant_id,
            action="call.logged",
            object_type="call",
            object_id=call.id,
            new={"direction": call.direction, "status": call.status},
        )
    if event.event == "call.ended":
        await outbox.emit(
            session,
            tenant_id=tenant_id,
            event_type="call.ended",
            payload={
                "id": str(call.id),
                "status": call.status,
                "recording": bool(call.recording_key),
                "owner_id": str(call.membership_id) if call.membership_id else None,
            },
        )
    return call


@contacts.timeline_source
async def _call_timeline(
    session: AsyncSession, principal: Principal, contact_id: UUID
) -> list[TimelineEntry]:
    if not principal.can("calls.read"):
        return []
    rows = (
        await session.scalars(
            select(Call)
            .where(Call.tenant_id == principal.tenant_id, Call.contact_id == contact_id)
            .limit(100)
        )
    ).all()
    return [
        TimelineEntry(
            at=c.started_at,
            kind=f"call.{c.status}",
            object_type="call",
            object_id=c.id,
            title=c.summary or f"{c.direction} · {c.duration_seconds}s",
            data={"direction": c.direction, "duration": c.duration_seconds},
        )
        for c in rows
    ]
