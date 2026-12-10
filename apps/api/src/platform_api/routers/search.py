"""Paneldagi umumiy qidiruv (Ctrl+K): mijozlar, bitimlar, tenderlar bitta so'rovda.

Kirish: `crm.read`, `deals.read` yoki `radar.read` dan biri bo'lsa. Har bir guruh servisda o'z
ruxsati va doirasi (`own` / `team` / `all`) bilan, ro'yxat endpointi bilan bir xil o'qiladi.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from platform_api.deps import PrincipalDep, SessionDep, track_rows
from platform_core.errors import PermissionDenied
from platform_core.rbac import Principal
from platform_core.services import audit
from platform_core.services import search as search_service

router = APIRouter(tags=["panel"])


async def _any_searcher(request: Request, principal: PrincipalDep) -> Principal:
    if not search_service.can_search(principal):
        await audit.record_denied(principal, "crm.read", request.url.path)
        raise PermissionDenied()
    return principal


Searcher = Annotated[Principal, Depends(_any_searcher)]


class SearchHitOut(BaseModel):
    id: UUID
    title: str
    subtitle: str | None = None
    amount: Decimal | None = None
    currency: str | None = None


class SearchOut(BaseModel):
    contacts: list[SearchHitOut] = Field(default_factory=list)
    deals: list[SearchHitOut] = Field(default_factory=list)
    tenders: list[SearchHitOut] = Field(default_factory=list)


@router.get("/search", response_model=SearchOut)
async def global_search(
    request: Request,
    session: SessionDep,
    principal: Searcher,
    q: Annotated[
        str,
        Query(
            min_length=search_service.MIN_QUERY_LENGTH,
            max_length=search_service.MAX_QUERY_LENGTH,
        ),
    ],
    limit: Annotated[int, Query(ge=1, le=search_service.MAX_GROUP_LIMIT)] = (
        search_service.DEFAULT_GROUP_LIMIT
    ),
) -> SearchOut:
    """Mijoz (ism, telefon, email), bitim (nomi) va tender (nomi, buyurtmachi, lot) bo'yicha.

    Telefon istalgan ko'rinishda yozilishi mumkin ("90 123-45-67", "+998 90 123"). Har bir
    guruhda ko'pi bilan `limit` ta natija; ruxsat bo'lmagan guruh bo'sh qaytadi.
    """
    result = await search_service.search(session, principal, q, limit=limit)
    await track_rows(
        request, principal, len(result.contacts) + len(result.deals) + len(result.tenders)
    )
    return SearchOut(
        contacts=[SearchHitOut(**h) for h in result.contacts],
        deals=[SearchHitOut(**h) for h in result.deals],
        tenders=[SearchHitOut(**h) for h in result.tenders],
    )
