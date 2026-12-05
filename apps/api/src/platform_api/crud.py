"""`ResourceSpec` dan REST endpointlar yasaydi: GET ro'yxat, GET bitta, POST, PATCH, DELETE.

Har bir endpoint `require_permission(...)` orqali himoyalanadi (route guard testi shuni
tekshiradi). Ro'yxatda: cursor sahifalash, `q` qidiruv, spec'da ruxsat etilgan filtrlar.
"""

# Bu faylda `from __future__ import annotations` yo'q: endpoint annotatsiyalari mahalliy
# o'zgaruvchilarga (Reader, Create...) tayanadi va FastAPI ularni darhol ko'rishi kerak.

import datetime as dt
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, create_model

from platform_api.deps import SessionDep, page_limit, require_permission, track_rows
from platform_core import resources
from platform_core.errors import ValidationFailed
from platform_core.rbac import Principal
from platform_core.resources import ResourceSpec

_RESERVED = {"cursor", "limit", "q", "ids", "with_total"}
_MAX_IDS = 200


def _parse_ids(raw: str) -> list[UUID]:
    """`ids=a,b,c` → UUID ro'yxati; noto'g'ri qiymat yoki juda ko'p ID — 422."""
    parts = [p.strip() for p in raw.split(",") if p.strip()]
    if len(parts) > _MAX_IDS:
        raise ValidationFailed("validation.invalid", details={"field": "ids"})
    try:
        return [UUID(p) for p in parts]
    except ValueError as exc:
        raise ValidationFailed("validation.invalid", details={"field": "ids"}) from exc


def _column_schema(spec: ResourceSpec, name: str) -> dict[str, Any]:
    """Filtr parametrining OpenAPI turi — model ustunidan."""
    try:
        python_type = spec.column(name).type.python_type
    except NotImplementedError:
        return {"type": "string"}
    if python_type is bool:
        return {"type": "boolean"}
    if python_type is int:
        return {"type": "integer"}
    if python_type is UUID:
        return {"type": "string", "format": "uuid"}
    if python_type is dt.date:
        return {"type": "string", "format": "date"}
    if python_type is dt.datetime:
        return {"type": "string", "format": "date-time"}
    if python_type is Decimal:
        return {"type": "string", "pattern": r"^-?\d+(\.\d+)?$"}
    return {"type": "string"}


def filter_parameters(spec: ResourceSpec) -> list[dict[str, Any]]:
    """`spec.filters` va `spec.ranges` ni sxemaga query parametr sifatida chiqaradi.

    Endpoint ularni `request.query_params` dan o'qiydi (ro'yxat spec'ga bog'liq), shuning uchun
    FastAPI o'zi ko'rmaydi; frontend turlari shu ro'yxatdan generatsiya qilinadi.
    """
    params: list[dict[str, Any]] = []
    for name in spec.filters:
        params.append(
            {"name": name, "in": "query", "required": False, "schema": _column_schema(spec, name)}
        )
    for name in spec.ranges:
        for op in ("gte", "lte"):
            params.append(
                {
                    "name": f"{name}__{op}",
                    "in": "query",
                    "required": False,
                    "schema": _column_schema(spec, name),
                }
            )
    return params


def page_model(out: type[BaseModel]) -> type[BaseModel]:
    return create_model(
        f"{out.__name__}Page",
        items=(list[out], ...),  # type: ignore[valid-type]
        next_cursor=(UUID | None, None),
        total=(int | None, None),
    )


def crud_router(spec: ResourceSpec) -> APIRouter:
    router = APIRouter(prefix=f"/{spec.key}", tags=[spec.tag])
    Reader = Annotated[Principal, Depends(require_permission(spec.read))]
    Writer = Annotated[Principal, Depends(require_permission(spec.manage))]
    Out: Any = spec.out_schema
    Create: Any = spec.create_schema
    Update: Any = spec.update_schema
    Page: Any = page_model(spec.out_schema)
    name = spec.key.replace("-", "_")

    async def list_endpoint(
        request: Request,
        session: SessionDep,
        principal: Reader,
        cursor: UUID | None = None,
        limit: Annotated[int, Query(ge=1, le=200)] = 50,
        q: Annotated[str | None, Query(max_length=100)] = None,
        ids: Annotated[
            str | None,
            Query(
                max_length=_MAX_IDS * 37,
                description="Vergul bilan ajratilgan ID'lar (≤ 200): faqat shu yozuvlar.",
            ),
        ] = None,
        with_total: Annotated[
            bool, Query(description="Javobga filtrga mos yozuvlar jami sonini qo'shish.")
        ] = False,
    ) -> Any:
        extra = []
        if ids is not None:
            extra.append(spec.column("id").in_(_parse_ids(ids)))
        filters = {
            k: v
            for k, v in request.query_params.items()
            if k not in _RESERVED and (k in spec.filters or k.partition("__")[0] in spec.ranges)
        }
        items, next_cursor = await resources.list_items(
            session,
            principal,
            spec,
            cursor=cursor,
            limit=page_limit(limit),
            q=q,
            filters=filters,
            extra=extra,
        )
        # Sahifama-sahifa yig'ib olish — amalda eksport: qatorlar sanaladi (CLAUDE.md 4.2, 4.4).
        await track_rows(request, principal, len(items))
        total = (
            await resources.count_items(session, principal, spec, q=q, filters=filters, extra=extra)
            if with_total
            else None
        )
        return Page(
            items=[Out.model_validate(i) for i in items], next_cursor=next_cursor, total=total
        )

    list_endpoint.__name__ = f"list_{name}"
    router.add_api_route(
        "",
        list_endpoint,
        methods=["GET"],
        response_model=Page,
        response_model_exclude_unset=True,
        summary=f"{spec.key}: ro'yxat",
        openapi_extra={"parameters": filter_parameters(spec)}
        if spec.filters or spec.ranges
        else None,
        description=spec.description
        + (f"\n\nFiltrlar: {', '.join(spec.filters)}" if spec.filters else "")
        + (f"\n\nOraliq (`__gte`/`__lte`): {', '.join(spec.ranges)}" if spec.ranges else ""),
    )

    async def get_endpoint(item_id: UUID, session: SessionDep, principal: Reader) -> Any:
        return Out.model_validate(await resources.get_item(session, principal, spec, item_id))

    get_endpoint.__name__ = f"get_{name}"
    router.add_api_route(
        "/{item_id}",
        get_endpoint,
        methods=["GET"],
        response_model=Out,
        response_model_exclude_unset=True,
    )

    if spec.creatable:

        async def create_endpoint(body: Create, session: SessionDep, principal: Writer) -> Any:
            obj = await resources.create_item(
                session, principal, spec, body.model_dump(exclude_unset=False)
            )
            return Out.model_validate(resources.serialize(spec, principal, obj))

        create_endpoint.__name__ = f"create_{name}"
        router.add_api_route(
            "",
            create_endpoint,
            methods=["POST"],
            response_model=Out,
            response_model_exclude_unset=True,
            status_code=201,
        )

    if spec.updatable:

        async def update_endpoint(
            item_id: UUID, body: Update, session: SessionDep, principal: Writer
        ) -> Any:
            obj = await resources.update_item(
                session, principal, spec, item_id, body.model_dump(exclude_unset=True)
            )
            return Out.model_validate(resources.serialize(spec, principal, obj))

        update_endpoint.__name__ = f"update_{name}"
        router.add_api_route(
            "/{item_id}",
            update_endpoint,
            methods=["PATCH"],
            response_model=Out,
            response_model_exclude_unset=True,
        )

    if spec.deletable:

        async def delete_endpoint(
            item_id: UUID, session: SessionDep, principal: Writer
        ) -> Response:
            await resources.delete_item(session, principal, spec, item_id)
            return Response(status_code=204)

        delete_endpoint.__name__ = f"delete_{name}"
        router.add_api_route("/{item_id}", delete_endpoint, methods=["DELETE"], status_code=204)

    return router


def all_resource_routers() -> list[APIRouter]:
    import platform_core.domain  # noqa: F401 - resurslar ro'yxatga tushadi

    return [crud_router(spec) for spec in resources.REGISTRY.values()]
