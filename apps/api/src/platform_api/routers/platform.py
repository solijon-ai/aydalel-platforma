"""AI (xodim savoli, xulosalar), fayllar, obuna va onboarding endpointlari."""

from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from platform_api.deps import (
    AUTHENTICATED,
    PUBLIC,
    PrincipalDep,
    SessionDep,
    enforce_ai_limits,
    require_permission,
)
from platform_core import resources
from platform_core.db.session import db_context
from platform_core.errors import AuthError, NotFound, PermissionDenied
from platform_core.models.ai import AiInsight, StoredFile
from platform_core.rbac import Principal, Scope
from platform_core.schemas.ai import (
    BillingOut,
    InsightOut,
    OnboardingOut,
    PlanOut,
    PlanRequestIn,
    PlanRequestOut,
)
from platform_core.services import billing, files

router = APIRouter(tags=["platform"])

TenantRead = Annotated[Principal, Depends(require_permission("tenant.read"))]
BillingManage = Annotated[Principal, Depends(require_permission("billing.manage"))]
AnalyticsDirector = Annotated[Principal, Depends(require_permission("analytics.director"))]

# Fayl maqsadi → yuklash/o'qish uchun kerakli ruxsat.
_PURPOSE_PERMISSION = {
    "visit_photo": "visits.manage",
    "product_photo": "catalog.manage",
    "document": "deals.manage",
    "contract": "deals.manage",
    "attachment": "inbox.reply",
    "call_recording": "calls.manage",
}


class FileOut(BaseModel):
    id: UUID
    key: str
    filename: str
    mime: str
    size: int
    purpose: str
    public: bool
    url: str
    created_at: Any = None


@router.post("/files", response_model=FileOut, status_code=201, openapi_extra=AUTHENTICATED)
async def upload_file(
    session: SessionDep,
    principal: PrincipalDep,
    purpose: Annotated[str, Form(pattern=r"^[a-z_]{3,30}$")],
    file: Annotated[UploadFile, File()],
    public: Annotated[bool, Form()] = False,
) -> Any:
    """Fayl yuklash: tur sehrli baytlar bo'yicha, hajm (≤15 MB), antivirus. Ruxsat — maqsadga qarab."""
    permission = _PURPOSE_PERMISSION.get(purpose)
    if permission is None or not principal.can(permission):
        raise PermissionDenied()
    if public and purpose != "product_photo":
        raise PermissionDenied("files.public_not_allowed")
    content = await file.read(files.MAX_BYTES + 1)
    item = await files.upload(
        session,
        principal,
        filename=file.filename or "file",
        content=content,
        purpose=purpose,
        public=public,
    )
    return FileOut.model_validate(files.file_out(item))


@router.get("/files/{file_id}", response_model=FileOut, openapi_extra=AUTHENTICATED)
async def file_info(file_id: UUID, session: SessionDep, principal: PrincipalDep) -> Any:
    """Fayl ma'lumoti va yangi vaqtli havola (10 daqiqa)."""
    item = await session.get(StoredFile, file_id)
    return await _authorized_file(session, principal, item)


@router.get("/files-by-key", response_model=FileOut, openapi_extra=AUTHENTICATED)
async def file_by_key(
    key: Annotated[str, Query(max_length=300)], session: SessionDep, principal: PrincipalDep
) -> Any:
    """Yozuvda saqlangan kalit (tashrif rasmi, qo'ng'iroq yozuvi) → vaqtli ko'rish havolasi."""
    from sqlalchemy import select

    item = await session.scalar(
        select(StoredFile).where(StoredFile.tenant_id == principal.tenant_id, StoredFile.key == key)
    )
    return await _authorized_file(session, principal, item)


async def _authorized_file(
    session: AsyncSession, principal: Principal, item: StoredFile | None
) -> Any:
    """Fayl maqsadiga mos o'qish ruxsati (tashrif rasmi — visits, yozuv — calls ...) va
    ruxsat doirasi (`own`/`team`): fayl bog'langan yozuvni ko'ra olgan xodimgina ochadi."""
    if item is None or item.tenant_id != principal.tenant_id or item.deleted_at is not None:
        raise NotFound()
    permission = _PURPOSE_PERMISSION.get(item.purpose, "tenant.manage")
    read_permission = permission.replace(".manage", ".read").replace(".reply", ".read")
    if not (principal.can(permission) or principal.can(read_permission)):
        raise PermissionDenied()
    if item.purpose not in _UNSCOPED_PURPOSES:
        await _assert_file_in_scope(session, principal, item, (permission, read_permission))
    return FileOut.model_validate(files.file_out(item))


# Katalog rasmlari mas'ulga bog'lanmaydi (catalog.read — hamma uchun bir xil).
_UNSCOPED_PURPOSES = frozenset({"product_photo"})


def _best_scope(principal: Principal, permissions: tuple[str, ...]) -> Scope | None:
    scopes = [s for p in permissions if (s := principal.scope_of(p)) is not None]
    return max(scopes, key=lambda s: s.rank) if scopes else None


async def _file_links(
    session: AsyncSession, item: StoredFile
) -> list[tuple[tuple[str, ...], UUID | None]]:
    """Fayl kaliti saqlangan yozuvlar: (o'qish ruxsatlari, mas'ul xodim)."""
    from sqlalchemy import and_, select

    from platform_core.models.crm import Deal
    from platform_core.models.finance import Contract
    from platform_core.models.inbox import Conversation, Message
    from platform_core.models.sales import Call, Visit

    tenant_id, key = item.tenant_id, item.key
    links: list[tuple[tuple[str, ...], UUID | None]] = []
    visits = await session.scalars(
        select(Visit.membership_id).where(
            Visit.tenant_id == tenant_id,
            Visit.deleted_at.is_(None),
            Visit.photo_keys.contains([key]),
        )
    )
    links += [(("visits.read", "visits.manage"), owner) for owner in visits]
    calls = await session.scalars(
        select(Call.membership_id).where(
            Call.tenant_id == tenant_id, Call.deleted_at.is_(None), Call.recording_key == key
        )
    )
    links += [(("calls.read", "calls.manage"), owner) for owner in calls]
    # Shartnoma fayli: shartnomani (doira — `created_by`) yoki uning bitimini (`owner_id`) ko'ra
    # oladigan xodim ochadi.
    contracts = await session.execute(
        select(Contract.created_by, Deal.owner_id)
        .select_from(Contract)
        .join(Deal, and_(Deal.tenant_id == Contract.tenant_id, Deal.id == Contract.deal_id))
        .where(
            Contract.tenant_id == tenant_id,
            Contract.deleted_at.is_(None),
            Contract.file_key == key,
        )
    )
    for creator, deal_owner in contracts:
        links += [
            (("deals.read", "deals.manage"), creator),
            (("deals.read", "deals.manage"), deal_owner),
        ]
    messages = await session.scalars(
        select(Conversation.assignee_id)
        .select_from(Message)
        .join(
            Conversation,
            and_(
                Conversation.tenant_id == Message.tenant_id,
                Conversation.id == Message.conversation_id,
            ),
        )
        .where(
            Message.tenant_id == tenant_id,
            Message.deleted_at.is_(None),
            Message.attachments.contains([{"key": key}]),
        )
    )
    links += [(("inbox.read", "inbox.reply", "inbox.manage"), owner) for owner in messages]
    return links


async def _assert_file_in_scope(
    session: AsyncSession,
    principal: Principal,
    item: StoredFile,
    purpose_permissions: tuple[str, ...],
) -> None:
    """Bog'langan yozuvlardan birortasi xodim doirasida bo'lsa — ruxsat (bitim/tashrif/qo'ng'iroq/
    suhbatni o'qish qoidasi bilan bir xil). Hech qayerga bog'lanmagan fayl — faqat yuklagan
    xodimga yoki maqsad ruxsati `all` doirasida bo'lganga."""
    links = await _file_links(session, item)
    team: list[UUID] | None = None
    for permissions, owner_id in links:
        scope = _best_scope(principal, permissions)
        if scope is None:
            continue
        if scope is Scope.ALL:
            return
        if owner_id is None:
            continue
        if scope is Scope.OWN and owner_id == principal.membership_id:
            return
        if scope is Scope.TEAM:
            if team is None:
                team = await resources.team_ids(session, principal)
            if owner_id in team:
                return
    if not links:
        if item.created_by is not None and item.created_by == principal.membership_id:
            return
        if _best_scope(principal, purpose_permissions) is Scope.ALL:
            return
    raise PermissionDenied()


@router.get("/files-download", openapi_extra=PUBLIC)
async def download_file(
    key: Annotated[str, Query(max_length=300)],
    expires: int,
    sig: Annotated[str, Query(max_length=128)],
) -> Response:
    """Vaqtli imzolangan havola bo'yicha yuklab olish (kirishsiz, imzo va muddat tekshiriladi)."""
    if not files.verify_signature(key, expires, sig):
        raise AuthError("files.link_expired")
    tenant_id = files.tenant_of_key(key)
    async with db_context(tenant_id=tenant_id) as session:
        from sqlalchemy import select

        item = await session.scalar(
            select(StoredFile).where(StoredFile.tenant_id == tenant_id, StoredFile.key == key)
        )
        if item is None:
            raise NotFound()
        mime, filename = item.mime, item.filename
    content = await files.storage().get(key)
    safe_name = "".join(c for c in filename if c.isalnum() or c in "._- ")[:100] or "file"
    return Response(
        content,
        media_type=mime,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=300",
        },
    )


@router.get("/insights", response_model=list[InsightOut], response_model_exclude_unset=True)
async def list_insights(
    session: SessionDep, principal: AnalyticsDirector, kind: str | None = None
) -> list[dict[str, Any]]:
    """AI va qoidaga asoslangan xulosalar (haftalik, reklama, kontent)."""
    from sqlalchemy import select

    query = select(AiInsight).where(
        AiInsight.tenant_id == principal.tenant_id, AiInsight.deleted_at.is_(None)
    )
    if kind:
        query = query.where(AiInsight.kind == kind)
    if not resources.can_view_margin(principal):
        query = query.where(AiInsight.kind.not_in(MARGIN_INSIGHT_KINDS))
    rows = (await session.scalars(query.order_by(AiInsight.id.desc()).limit(50))).all()
    return [_insight_out(i) for i in rows]


# Haftalik xulosa `show_margin=True` hisobot asosida quriladi (foyda, marja, ROAS — AI matnida
# ham). Matnni ishonchli "tozalab" bo'lmaydi, shuning uchun bunday xulosalar faqat
# `finance.view_margin` egasiga ko'rinadi (4.2); boshqalarga ro'yxatda chiqmaydi, ochilsa 403.
MARGIN_INSIGHT_KINDS = ("weekly_summary", "ads")


def _insight_out(i: AiInsight) -> dict[str, Any]:
    return {
        "id": str(i.id),
        "kind": i.kind,
        "period_start": i.period_start,
        "period_end": i.period_end,
        "source": i.source,
        "content": i.content,
        "created_at": i.created_at,
    }


@router.get("/insights/{insight_id}", response_model=InsightOut, response_model_exclude_unset=True)
async def get_insight(
    insight_id: UUID, session: SessionDep, principal: AnalyticsDirector
) -> dict[str, Any]:
    item = await session.get(AiInsight, insight_id)
    if item is None or item.tenant_id != principal.tenant_id or item.deleted_at is not None:
        raise NotFound()
    if item.kind in MARGIN_INSIGHT_KINDS and not resources.can_view_margin(principal):
        raise PermissionDenied("finance.margin_forbidden")
    return _insight_out(item)


@router.post("/billing/plan-request", response_model=PlanRequestOut)
async def request_plan(
    body: PlanRequestIn, session: SessionDep, principal: BillingManage
) -> dict[str, Any]:
    """Tarifga o'tish so'rovi (to'lovli obuna qurilguncha administrator tasdiqlaydi)."""
    return await billing.request_plan(session, principal, body.plan_code, body.note)


@router.get("/billing", response_model=BillingOut, response_model_exclude_unset=True)
async def billing_overview(session: SessionDep, principal: BillingManage) -> dict[str, Any]:
    return await billing.overview(session, principal.tenant_id)


@router.get(
    "/plans",
    openapi_extra=AUTHENTICATED,
    response_model=list[PlanOut],
    response_model_exclude_unset=True,
)
async def list_plans(session: SessionDep, principal: PrincipalDep) -> list[dict[str, Any]]:
    return await billing.plans(session)


@router.get("/onboarding", response_model=OnboardingOut, response_model_exclude_unset=True)
async def onboarding_status(session: SessionDep, principal: TenantRead) -> dict[str, Any]:
    """Ishga tushirish bosqichlari: shablon, mahsulotlar, mijozlar importi, kanallar, jamoa."""
    return await billing.onboarding(session, principal.tenant_id)


AiUser = Annotated[Principal, Depends(require_permission("ai.use"))]


class AskBody(BaseModel):
    question: str = Field(min_length=3, max_length=2000)


class AskAnswer(BaseModel):
    answer: str


@router.post("/ai/ask", response_model=AskAnswer)
async def ai_ask(
    body: AskBody, request: Request, session: SessionDep, principal: AiUser
) -> AskAnswer:
    """Xodim savoli: AI faqat shu xodimning ruxsatlari doirasidagi ma'lumotni ko'radi (4.6).

    Xodim va kompaniya bo'yicha daqiqalik limit + kunlik byudjet (429 `ai.*`).
    """
    await enforce_ai_limits(request, principal)
    import json

    from platform_connectors import llm
    from platform_connectors.http import ConnectorError
    from platform_core.errors import Conflict
    from platform_core.services import ai

    credentials = await ai.credentials(session, principal.tenant_id)
    if credentials is None and llm._backend is None:
        raise Conflict("ai.not_configured")
    key, model = credentials or ("", None)
    context = await ai.staff_context(session, principal)
    user = (
        f"<data>{json.dumps(context, ensure_ascii=False)}</data>\n"
        f"<question>{ai.redact(body.question)}</question>"
    )
    try:
        result = await llm.complete(
            key, system=ai.STAFF_SYSTEM, user=user, effort="low", model=model
        )
    except ConnectorError as exc:
        raise Conflict("ai.unavailable") from exc
    await ai.journal(
        session,
        tenant_id=principal.tenant_id,
        membership_id=principal.membership_id,
        purpose="staff_ask",
        result=result,
        request_summary=user,
    )
    return AskAnswer(answer=result.text if not result.refused else "")
