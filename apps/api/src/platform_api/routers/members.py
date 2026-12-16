from __future__ import annotations

from collections.abc import Callable
from dataclasses import asdict
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel

from platform_api.deps import SessionDep, page_limit, require_permission, track_rows
from platform_api.schemas import (
    MemberContactsIn,
    MemberCreateIn,
    MemberOut,
    MemberPage,
    MemberPasswordIn,
    MemberPatchIn,
)
from platform_core.rbac import Principal
from platform_core.services import members
from platform_core.services.accounts import AccountLookup

router = APIRouter(prefix="/members", tags=["members"])

Reader = Annotated[Principal, Depends(require_permission("members.read"))]
Manager = Annotated[Principal, Depends(require_permission("members.manage"))]


def _lookups(body: MemberCreateIn) -> list[AccountLookup]:
    """Kiritilgan barcha kalitlar (sxema kamida bittasini kafolatlaydi)."""
    lookups: list[AccountLookup] = []
    if body.telegram_id is not None:
        lookups.append(AccountLookup.telegram(body.telegram_id))
    if body.email is not None:
        lookups.append(AccountLookup.email(body.email))
    if body.phone is not None:
        lookups.append(AccountLookup.phone(body.phone))
    return lookups


@router.get("", response_model=MemberPage)
async def list_members(
    request: Request,
    session: SessionDep,
    principal: Reader,
    cursor: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    include_removed: bool = False,
) -> MemberPage:
    """Xodimlar ro'yxati. Doira ruxsatga bog'liq: o'zi, jamoasi yoki hamma.

    `include_removed` — ro'yxatdan olib tashlanganlar ham (tarixdagi ismlar uchun).
    """
    items, next_cursor = await members.list_members(
        session,
        principal,
        cursor=cursor,
        limit=page_limit(limit),
        include_removed=include_removed,
    )
    await track_rows(request, principal, len(items))
    return MemberPage(items=[MemberOut(**asdict(m)) for m in items], next_cursor=next_cursor)


@router.post("", response_model=MemberOut, status_code=201)
async def add_member(body: MemberCreateIn, session: SessionDep, principal: Manager) -> MemberOut:
    member = await members.add_member(
        session,
        principal,
        lookup=_lookups(body),
        display_name=body.display_name,
        role_codes=list(body.roles),
        reports_to_id=body.reports_to_id,
        password=body.password,
        profile={
            key: getattr(body, key)
            for key in members.PROFILE_FIELDS
            if getattr(body, key) is not None
        },
    )
    return MemberOut(**asdict(member))


@router.patch("/{membership_id}", response_model=MemberOut)
async def update_member(
    membership_id: UUID, body: MemberPatchIn, session: SessionDep, principal: Manager
) -> MemberOut:
    member = await members.update_member(
        session,
        principal,
        membership_id,
        display_name=body.display_name,
        role_codes=list(body.roles) if body.roles is not None else None,
        reports_to_id=body.reports_to_id,
        clear_reports_to="reports_to_id" in body.model_fields_set and body.reports_to_id is None,
        # Faqat yuborilgan maydonlar; `null` — tozalash
        profile={
            key: getattr(body, key)
            for key in members.PROFILE_FIELDS
            if key in body.model_fields_set
        },
    )
    return MemberOut(**asdict(member))


class DeactivateIn(BaseModel):
    """Bo'shatilayotgan xodimning mijozlari, ochiq bitimlari, vazifalari va suhbatlari kimga o'tadi."""

    transfer_to_id: UUID | None = None


@router.post("/{membership_id}/deactivate", response_model=MemberOut)
async def deactivate_member(
    membership_id: UUID,
    session: SessionDep,
    principal: Manager,
    body: DeactivateIn | None = None,
) -> MemberOut:
    """Xodim ishdan ketdi: kirish bir amal bilan yopiladi, sessiyalari bekor bo'ladi; ishi o'tkaziladi."""
    member = await members.deactivate_member(
        session,
        principal,
        membership_id,
        transfer_to_id=body.transfer_to_id if body else None,
    )
    return MemberOut(**asdict(member))


@router.delete("/{membership_id}", status_code=204)
async def remove_member(membership_id: UUID, session: SessionDep, principal: Manager) -> None:
    """Kirishi o'chirilgan xodimni ro'yxatdan olib tashlash (tarix saqlanadi)."""
    await members.remove_member(session, principal, membership_id)


def _contact(value: str | None, make: Callable[[str], AccountLookup]) -> AccountLookup | None:
    return make(value) if value is not None and value.strip() else None


@router.put("/{membership_id}/contacts", response_model=MemberOut)
async def change_member_contacts(
    membership_id: UUID, body: MemberContactsIn, session: SessionDep, principal: Manager
) -> MemberOut:
    """Xodimning kirish email/telefonini to'g'rilash (shu kompaniyagagina tegishli shaxs uchun)."""
    changes: dict[str, AccountLookup | None] = {}
    if "email" in body.model_fields_set:
        changes["email"] = _contact(body.email, AccountLookup.email)
    if "phone" in body.model_fields_set:
        changes["phone"] = _contact(body.phone, AccountLookup.phone)
    member = await members.change_contacts(session, principal, membership_id, changes)
    return MemberOut(**asdict(member))


@router.post("/{membership_id}/password", status_code=204)
async def reset_member_password(
    membership_id: UUID, body: MemberPasswordIn, session: SessionDep, principal: Manager
) -> None:
    """Parolni unutgan xodimga vaqtinchalik parol: sessiyalari yopiladi, auditga yoziladi.

    Faqat shu kompaniyagagina tegishli shaxs uchun (boshqa kompaniyada ham ishlasa — rad etiladi).
    """
    await members.reset_password(session, principal, membership_id, new_password=body.password)
