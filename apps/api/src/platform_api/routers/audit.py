from __future__ import annotations

from dataclasses import asdict
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from platform_api.deps import SessionDep, page_limit, require_permission, track_rows
from platform_api.schemas import AuditEntryOut, AuditPage
from platform_core.rbac import Principal, Scope
from platform_core.services import audit

router = APIRouter(prefix="/audit", tags=["audit"])


@router.get("", response_model=AuditPage)
async def list_audit(
    request: Request,
    session: SessionDep,
    principal: Annotated[Principal, Depends(require_permission("audit.read", Scope.ALL))],
    cursor: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    action: Annotated[str | None, Query(max_length=100)] = None,
    object_type: Annotated[str | None, Query(max_length=100)] = None,
    object_id: Annotated[str | None, Query(max_length=100)] = None,
) -> AuditPage:
    """Harakatlar jurnali, yangidan eskiga (cursor bilan sahifalanadi)."""
    entries, next_cursor = await audit.list_entries(
        session,
        principal,
        cursor=cursor,
        limit=page_limit(limit),
        action=action,
        object_type=object_type,
        object_id=object_id,
    )
    await track_rows(request, principal, len(entries))
    return AuditPage(items=[AuditEntryOut(**asdict(e)) for e in entries], next_cursor=next_cursor)
