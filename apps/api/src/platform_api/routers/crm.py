"""Mijozlar va savdo: umumiy CRUD'dan tashqari amallar (birlashtirish, bosqich, pozitsiyalar,
narx o'rnatish, vazifani bajarish, tasdiq, import, xabarnomalar)."""

from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field

from platform_api.crud import page_model
from platform_api.deps import AUTHENTICATED, PrincipalDep, SessionDep, require_permission
from platform_core import resources
from platform_core.i18n import pick_language
from platform_core.rbac import Principal
from platform_core.schemas.crm import (
    ApprovalDecisionIn,
    DealItemIn,
    DealItemOut,
    MergeIn,
    NextStepIn,
    NotificationOut,
    PriceOut,
    PriceSetIn,
    PriceSetOut,
    RethinkIn,
    StageMoveIn,
    TaskCompleteIn,
    TimelineEntry,
)
from platform_core.services import (
    approvals,
    catalog,
    contacts,
    deals,
    imports,
    notifications,
    tasks,
)

router = APIRouter(tags=["crm"])

CrmRead = Annotated[Principal, Depends(require_permission("crm.read"))]
CrmManage = Annotated[Principal, Depends(require_permission("crm.manage"))]
DealsRead = Annotated[Principal, Depends(require_permission("deals.read"))]
DealsManage = Annotated[Principal, Depends(require_permission("deals.manage"))]
PricesManage = Annotated[Principal, Depends(require_permission("prices.manage"))]
TasksManage = Annotated[Principal, Depends(require_permission("tasks.manage"))]
Decider = Annotated[Principal, Depends(require_permission("approvals.decide"))]
Importer = Annotated[Principal, Depends(require_permission("crm.import"))]

ContactOut: Any = contacts.CONTACTS.out_schema
DealOut: Any = deals.DEALS.out_schema
TaskOut: Any = tasks.SPEC.out_schema
ApprovalOut: Any = approvals.SPEC.out_schema


def _deal(principal: Principal, deal: Any) -> Any:
    return DealOut.model_validate(resources.serialize(deals.DEALS, principal, deal))


@router.post(
    "/contacts/{contact_id}/merge", response_model=ContactOut, response_model_exclude_unset=True
)
async def merge_contacts(
    contact_id: UUID, body: MergeIn, session: SessionDep, principal: CrmManage
) -> Any:
    """Dublikat kartani asosiysiga birlashtirish: barcha bog'liq yozuvlar ko'chiriladi."""
    target = await contacts.merge(session, principal, contact_id, body.into_id)
    return ContactOut.model_validate(resources.serialize(contacts.CONTACTS, principal, target))


@router.get("/contacts/{contact_id}/timeline", response_model=list[TimelineEntry])
async def contact_timeline(
    contact_id: UUID,
    session: SessionDep,
    principal: CrmRead,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[TimelineEntry]:
    """Mijozning barcha tarixi: bitimlar, xabarlar, qo'ng'iroqlar, tashriflar, to'lovlar."""
    return await contacts.timeline(session, principal, contact_id, limit=limit)


class KanbanStage(BaseModel):
    id: UUID
    code: str
    name: dict[str, str]
    kind: str
    count: int
    amount: str


class KanbanOut(BaseModel):
    pipeline_id: UUID
    stages: list[KanbanStage]


@router.get("/deals/kanban", response_model=KanbanOut)
async def deals_kanban(
    session: SessionDep, principal: DealsRead, pipeline_id: UUID | None = None
) -> Any:
    return await deals.kanban(session, principal, pipeline_id)


@router.post("/deals/{deal_id}/stage", response_model=DealOut, response_model_exclude_unset=True)
async def move_deal_stage(
    deal_id: UUID, body: StageMoveIn, session: SessionDep, principal: DealsManage
) -> Any:
    """Bosqichni o'zgartirish. "Yo'qotildi" uchun sabab majburiy."""
    deal = await deals.move_stage(
        session,
        principal,
        deal_id,
        stage_id=body.stage_id,
        lost_reason_id=body.lost_reason_id,
        lost_note=body.lost_note,
        enforce_next_step=True,
    )
    return _deal(principal, deal)


@router.post(
    "/deals/{deal_id}/next-step", response_model=DealOut, response_model_exclude_unset=True
)
async def deal_next_step(
    deal_id: UUID, body: NextStepIn, session: SessionDep, principal: DealsManage
) -> Any:
    deal = await deals.set_next_step(
        session, principal, deal_id, title=body.title, due_at=body.due_at, kind=body.kind
    )
    return _deal(principal, deal)


@router.post("/deals/{deal_id}/rethink", response_model=DealOut, response_model_exclude_unset=True)
async def deal_rethink(
    deal_id: UUID, body: RethinkIn, session: SessionDep, principal: DealsManage
) -> Any:
    """Mijoz "o'ylab ko'raman" dedi — sozlamadagi kunda avtomatik eslatma."""
    deal = await deals.rethink(session, principal, deal_id, note=body.note, days=body.days)
    return _deal(principal, deal)


@router.get(
    "/deals/{deal_id}/items", response_model=list[DealItemOut], response_model_exclude_unset=True
)
async def list_deal_items(deal_id: UUID, session: SessionDep, principal: DealsRead) -> Any:
    items = await deals.list_items(session, principal, deal_id)
    return [DealItemOut.model_validate(deals.item_out(principal, i)) for i in items]


@router.post(
    "/deals/{deal_id}/items",
    response_model=DealItemOut,
    response_model_exclude_unset=True,
    status_code=201,
)
async def add_deal_item(
    deal_id: UUID, body: DealItemIn, session: SessionDep, principal: DealsManage
) -> Any:
    item = await deals.add_item(session, principal, deal_id, body.model_dump(exclude_unset=True))
    return DealItemOut.model_validate(deals.item_out(principal, item))


DealItemPatch: Any = resources.partial_model(DealItemIn, "DealItemPatch")


@router.patch(
    "/deals/{deal_id}/items/{item_id}",
    response_model=DealItemOut,
    response_model_exclude_unset=True,
)
async def update_deal_item(
    deal_id: UUID,
    item_id: UUID,
    body: DealItemPatch,
    session: SessionDep,
    principal: DealsManage,
) -> Any:
    item = await deals.update_item(
        session, principal, deal_id, item_id, body.model_dump(exclude_unset=True)
    )
    return DealItemOut.model_validate(deals.item_out(principal, item))


@router.delete("/deals/{deal_id}/items/{item_id}", status_code=204)
async def remove_deal_item(
    deal_id: UUID, item_id: UUID, session: SessionDep, principal: DealsManage
) -> Response:
    await deals.remove_item(session, principal, deal_id, item_id)
    return Response(status_code=204)


@router.put("/prices", response_model=PriceSetOut, response_model_exclude_unset=True)
async def set_price(body: PriceSetIn, session: SessionDep, principal: PricesManage) -> Any:
    """Narx o'rnatish (tarix bilan). Keskin o'zgarish rahbar tasdig'idan keyin qo'llanadi."""
    result = await catalog.set_price(
        session,
        principal,
        price_list_id=body.price_list_id,
        product_id=body.product_id,
        amount=body.amount,
        min_price=body.min_price,
        reason=body.reason,
    )
    price = None
    if result.price is not None:
        price = PriceOut.model_validate(
            resources.strip_sensitive(
                principal,
                {
                    "id": result.price.id,
                    "price_list_id": result.price.price_list_id,
                    "product_id": result.price.product_id,
                    "amount": result.price.amount,
                    "currency": result.price.currency,
                    "min_price": result.price.min_price,
                    "updated_at": result.price.updated_at,
                },
            )
        )
    return PriceSetOut(status=result.status, price=price, approval_id=result.approval_id)


@router.post("/tasks/{task_id}/complete", response_model=TaskOut, response_model_exclude_unset=True)
async def complete_task(
    task_id: UUID, body: TaskCompleteIn, session: SessionDep, principal: TasksManage
) -> Any:
    task = await tasks.complete(session, principal, task_id, body.result)
    return TaskOut.model_validate(resources.serialize(tasks.SPEC, principal, task))


@router.post(
    "/approvals/{approval_id}/decide", response_model=ApprovalOut, response_model_exclude_unset=True
)
async def decide_approval(
    approval_id: UUID, body: ApprovalDecisionIn, session: SessionDep, principal: Decider
) -> Any:
    approval = await approvals.decide(
        session, principal, approval_id, approve=body.approve, note=body.note
    )
    return ApprovalOut.model_validate(resources.serialize(approvals.SPEC, principal, approval))


NotificationPage: Any = page_model(NotificationOut)


@router.get("/notifications", response_model=NotificationPage, openapi_extra=AUTHENTICATED)
async def list_notifications(
    request: Request,
    session: SessionDep,
    principal: PrincipalDep,
    unread: bool = False,
    cursor: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> Any:
    """O'z xabarnomalari (faqat o'ziga tegishli)."""
    lang = pick_language(request.headers.get("accept-language"), principal.locale)
    items, next_cursor = await notifications.list_for(
        session, principal, unread_only=unread, cursor=cursor, limit=limit
    )
    return NotificationPage(
        items=[
            NotificationOut(
                id=n.id,
                kind=n.kind,
                title=notifications.render(n, lang),
                params=n.params,
                link=n.link,
                read_at=n.read_at,
                created_at=n.created_at,
            )
            for n in items
        ],
        next_cursor=next_cursor,
    )


class MarkReadIn(BaseModel):
    ids: list[UUID] | None = Field(default=None, max_length=500)


class CountOut(BaseModel):
    count: int


@router.get("/notifications/unread-count", response_model=CountOut, openapi_extra=AUTHENTICATED)
async def unread_notifications_count(session: SessionDep, principal: PrincipalDep) -> CountOut:
    """O'qilmagan xabarnomalar soni (qo'ng'iroqcha nishoni uchun)."""
    return CountOut(count=await notifications.unread_count(session, principal))


@router.post("/notifications/read", response_model=CountOut, openapi_extra=AUTHENTICATED)
async def mark_notifications_read(
    body: MarkReadIn, session: SessionDep, principal: PrincipalDep
) -> CountOut:
    return CountOut(count=await notifications.mark_read(session, principal, body.ids))


async def _any_importer(request: Request, principal: PrincipalDep) -> Principal:
    """Import endpointlariga kirish: import turlaridan biriga ruxsat (aniq tur — servisda)."""
    if not imports.can_upload(principal):
        from platform_core.errors import PermissionDenied
        from platform_core.services import audit

        await audit.record_denied(principal, "crm.import", request.url.path)
        raise PermissionDenied()
    return principal


AnyImporter = Annotated[Principal, Depends(_any_importer)]
FinanceManage = Annotated[Principal, Depends(require_permission("finance.manage"))]


class ImportJobOut(BaseModel):
    id: UUID
    entity: str
    filename: str
    status: str
    headers: list[str]
    sample: list[dict[str, Any]]
    mapping: dict[str, Any]
    options: dict[str, Any] = Field(default_factory=dict)
    fields: list[str]
    total_rows: int
    created_count: int
    updated_count: int
    skipped_count: int
    errors: list[dict[str, Any]]
    created_at: Any = None
    finished_at: Any = None


class ImportCommitIn(BaseModel):
    mapping: dict[str, str] = Field(max_length=200)
    options: dict[str, str | bool | int] = Field(default_factory=dict, max_length=20)


_IMPORT_ENTITY = r"^(contacts|companies|products|prices|stock|costs|bank|social)$"


class ImportKindsOut(BaseModel):
    entities: list[str]


class ImportProfileOut(BaseModel):
    profile: str
    last_used_at: Any = None


@router.post("/imports", response_model=ImportJobOut, status_code=201)
async def upload_import(
    session: SessionDep,
    principal: AnyImporter,
    entity: Annotated[str, Form(pattern=_IMPORT_ENTITY)],
    file: Annotated[UploadFile, File()],
    profile: Annotated[str | None, Form(max_length=40)] = None,
) -> Any:
    """Excel (.xlsx) yoki CSV yuklash. Javobda: sarlavhalar, namunaviy qatorlar, taklif
    qilingan moslashtirish (`profile` berilsa — shu profilda saqlangani, masalan 1C kunlik
    eksporti). Keyin `/imports/{id}/commit` (`options.dry_run=true` — faqat sinov)."""
    content = await file.read(imports.MAX_BYTES + 1)
    job = await imports.create_job(
        session,
        principal,
        entity=entity,
        filename=file.filename or "import",
        content=content,
        profile=profile,
    )
    return imports.job_out(job)


@router.get("/imports/kinds", response_model=ImportKindsOut)
async def import_kinds(principal: AnyImporter) -> ImportKindsOut:
    """Foydalanuvchi ruxsati yetadigan import turlari (ekrandagi tanlov uchun)."""
    return ImportKindsOut(entities=imports.allowed_entities(principal))


@router.get("/imports/profiles", response_model=list[ImportProfileOut])
async def import_profiles(
    session: SessionDep,
    principal: AnyImporter,
    entity: Annotated[str, Query(pattern=_IMPORT_ENTITY)],
) -> Any:
    return await imports.list_profiles(session, principal, entity)


class BankCandidateOut(BaseModel):
    kind: str
    id: UUID
    deal_id: UUID | None = None
    label: str
    outstanding: str
    currency: str
    reasons: list[str]
    score: int


class BankMatchOut(BaseModel):
    payment_id: UUID
    reference: str | None = None
    received_at: Any = None
    amount: str
    unallocated: str
    currency: str
    note: str | None = None
    company_id: UUID | None = None
    candidates: list[BankCandidateOut]


@router.get("/imports/bank/matches", response_model=list[BankMatchOut])
async def bank_matches(session: SessionDep, principal: FinanceManage) -> Any:
    """Bank ko'chirmasidan kelgan, hali taqsimlanmagan kirimlar va mos invoys/bitimlar.
    Buxgalter tasdiqlaydi: `POST /payments/{id}/allocate`."""
    return await imports.bank_matches(session, principal)


@router.get("/imports/{job_id}", response_model=ImportJobOut)
async def get_import(job_id: UUID, session: SessionDep, principal: AnyImporter) -> Any:
    return imports.job_out(await imports.get_job(session, principal, job_id))


@router.post("/imports/{job_id}/commit", response_model=ImportJobOut)
async def commit_import(
    job_id: UUID, body: ImportCommitIn, session: SessionDep, principal: AnyImporter
) -> Any:
    job = await imports.commit(
        session, principal, job_id, mapping=body.mapping, options=dict(body.options)
    )
    return imports.job_out(job)
