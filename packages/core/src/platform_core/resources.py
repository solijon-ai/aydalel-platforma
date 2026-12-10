"""Umumiy resurs qatlami: ro'yxat, o'qish, yaratish, o'zgartirish, o'chirish.

Ko'p jadvallar (mijozlar, mahsulotlar, xarajatlar, tenderlar...) bir xil qoidalar bilan
boshqariladi. Qoidalar bir joyda yozilgani uchun hech biri unutilmaydi:

- RLS'dan tashqari tenant sharti ochiq yoziladi, soft delete (`deleted_at`) hisobga olinadi;
- ruxsat doirasi (`own` / `team` / `all`) mas'ul ustuni (`owner_field`) bo'yicha;
- maxfiy maydonlar (`cost_price`, `margin`, `profit`...) faqat `finance.view_margin` bilan
  qaytariladi va yoziladi (CLAUDE.md 4.2);
- sozlanadigan maydonlar (`custom_fields`) tenant ta'riflari bo'yicha tekshiriladi;
- har bir o'zgarish auditga yoziladi va `outbox` ga hodisa chiqadi.

Sohaga xos mantiq `before_save` / `after_save` ilgaklarida (servislarda) yoziladi.
"""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass, field
from decimal import Decimal
from functools import cached_property
from typing import Annotated, Any, cast
from uuid import UUID

from pydantic import BaseModel, ConfigDict, create_model
from sqlalchemy import ColumnElement, String, and_, func, or_, select, text
from sqlalchemy import cast as sa_cast
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.db.base import Base
from platform_core.errors import Conflict, NotFound, PermissionDenied, ValidationFailed
from platform_core.rbac import Principal, Scope
from platform_core.security.masking import SENSITIVE_FINANCE_FIELDS
from platform_core.services import audit, outbox

MARGIN_PERMISSION = "finance.view_margin"
# Tannarx, marja, foyda: ruxsatsiz rolga hech qachon qaytarilmaydi (serializer darajasida).
# Yagona ro'yxat `security.masking`da — audit maskalash ham aynan shu maydonlarni yashiradi.
SENSITIVE_FIELDS = SENSITIVE_FINANCE_FIELDS
_BASE_OUT = ("id", "created_at", "updated_at", "created_by")

BeforeSave = Callable[[AsyncSession, Principal, dict[str, Any], Any], Awaitable[dict[str, Any]]]
AfterSave = Callable[[AsyncSession, Principal, Any, dict[str, Any], bool], Awaitable[None]]
# Ro'yxat/yozuvga hisoblangan maydonlar qo'shish (masalan, mijoz nomi) — bitta so'rov bilan.
Decorate = Callable[[AsyncSession, Principal, list[dict[str, Any]]], Awaitable[None]]
# O'chirishdan oldin tekshiruv (masalan, rasmiy manbadan kelgan yozuvni o'chirib bo'lmaydi).
BeforeDelete = Callable[[AsyncSession, Principal, Any], Awaitable[None]]


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


def _optional(annotation: Any, metadata: Sequence[Any]) -> Any:
    inner = Annotated[(annotation, *metadata)] if metadata else annotation
    return inner | None


def partial_model(model: type[BaseModel], name: str) -> type[BaseModel]:
    """Barcha maydonlari ixtiyoriy nusxa (PATCH uchun). Cheklovlar saqlanadi."""
    fields: dict[str, Any] = {
        key: (_optional(info.annotation, info.metadata), None)
        for key, info in model.model_fields.items()
    }
    return _make_model(name, fields)


def _make_model(
    name: str, fields: dict[str, Any], base: type[BaseModel] | None = None
) -> type[BaseModel]:
    factory: Any = create_model
    return cast(type[BaseModel], factory(name, __base__=base or _Strict, **fields))


def can_view_margin(principal: Principal) -> bool:
    return principal.can(MARGIN_PERMISSION)


def _strip(value: Any) -> Any:
    # JSONB ichidagi maydonlar ham (masalan, tender smetasi `estimate.profit_estimate`).
    if isinstance(value, dict):
        return {k: _strip(v) for k, v in value.items() if k not in SENSITIVE_FIELDS}
    if isinstance(value, list):
        return [_strip(v) for v in value]
    return value


def strip_sensitive(principal: Principal, data: dict[str, Any]) -> dict[str, Any]:
    """Tannarx/marja/foyda maydonlarini kesadi (ichma-ich JSON ham) — `finance.view_margin` siz."""
    if can_view_margin(principal):
        return data
    stripped: dict[str, Any] = _strip(data)
    return stripped


def assert_sensitive_write(principal: Principal, data: Mapping[str, Any]) -> None:
    if not can_view_margin(principal) and SENSITIVE_FIELDS.intersection(data):
        raise PermissionDenied("finance.margin_forbidden")


def integrity_error_code(exc: IntegrityError) -> str | None:
    orig = exc.orig
    for candidate in (orig, getattr(orig, "__cause__", None)):
        state = getattr(candidate, "sqlstate", None) or getattr(candidate, "pgcode", None)
        if state:
            return str(state)
    return None


def raise_for_integrity(exc: IntegrityError, conflict_code: str = "error.duplicate") -> None:
    state = integrity_error_code(exc)
    if state == "23505":
        raise Conflict(conflict_code) from exc
    if state == "23503":
        raise ValidationFailed("validation.invalid_reference") from exc
    if state in {"23514", "23502", "22P02"}:
        raise ValidationFailed("validation.invalid") from exc
    raise exc


async def team_ids(session: AsyncSession, principal: Principal) -> list[UUID]:
    """O'zi va unga (to'g'ridan-to'g'ri yoki bilvosita) bo'ysunuvchi xodimlar."""
    rows = await session.execute(
        text(
            """
            WITH RECURSIVE team AS (
                SELECT id FROM memberships WHERE id = :me AND tenant_id = :tenant
                UNION
                SELECT m.id FROM memberships m JOIN team t ON m.reports_to_id = t.id
                WHERE m.tenant_id = :tenant AND m.deleted_at IS NULL
            )
            SELECT id FROM team
            """
        ),
        {"me": principal.membership_id, "tenant": principal.tenant_id},
    )
    return [row[0] for row in rows]


async def scope_condition(
    session: AsyncSession, principal: Principal, permission: str, column: Any
) -> ColumnElement[bool] | None:
    """Ruxsat doirasiga mos shart (`None` — cheklov yo'q). Ruxsat yo'q bo'lsa 403."""
    scope = principal.scope_of(permission)
    if scope is None:
        raise PermissionDenied()
    if scope is Scope.ALL:
        return None
    if scope is Scope.OWN:
        return cast(ColumnElement[bool], column == principal.membership_id)
    return cast(ColumnElement[bool], column.in_(await team_ids(session, principal)))


async def assert_owner_in_scope(
    session: AsyncSession, principal: Principal, permission: str, owner_id: UUID | None
) -> None:
    """Mas'ulni faqat o'z doirasidagi xodimga qo'yish mumkin (menejer — faqat o'ziga)."""
    scope = principal.scope_of(permission)
    if scope is None:
        raise PermissionDenied()
    if scope is Scope.ALL:
        return
    if owner_id is None:
        raise PermissionDenied("crm.owner_out_of_scope")
    allowed = (
        [principal.membership_id] if scope is Scope.OWN else await team_ids(session, principal)
    )
    if owner_id not in allowed:
        raise PermissionDenied("crm.owner_out_of_scope")


_CF_TYPES: dict[str, Callable[[Any], bool]] = {
    "text": lambda v: isinstance(v, str) and len(v) <= 2000,
    "number": lambda v: isinstance(v, int | float | Decimal) and not isinstance(v, bool),
    "bool": lambda v: isinstance(v, bool),
    "date": lambda v: isinstance(v, str) and _is_date(v),
    "select": lambda v: isinstance(v, str),
    "multiselect": lambda v: isinstance(v, list) and all(isinstance(i, str) for i in v),
}


def _is_date(value: str) -> bool:
    try:
        dt.date.fromisoformat(value)
    except ValueError:
        return False
    return True


async def validate_custom_fields(
    session: AsyncSession,
    tenant_id: UUID,
    entity: str,
    values: Mapping[str, Any] | None,
    *,
    creating: bool,
) -> dict[str, Any]:
    """Sozlanadigan maydonlar tenant ta'riflariga mos kelishini tekshiradi (dasturchisiz)."""
    from platform_core.models.crm import CustomFieldDefinition

    definitions = (
        await session.scalars(
            select(CustomFieldDefinition).where(
                CustomFieldDefinition.tenant_id == tenant_id,
                CustomFieldDefinition.entity == entity,
                CustomFieldDefinition.deleted_at.is_(None),
            )
        )
    ).all()
    by_key = {d.key: d for d in definitions}
    values = dict(values or {})
    errors: list[dict[str, str]] = []
    for key, value in values.items():
        definition = by_key.get(key)
        if definition is None:
            errors.append({"field": f"custom_fields.{key}", "type": "unknown"})
            continue
        if value is None:
            continue
        check = _CF_TYPES.get(definition.field_type, lambda _: False)
        if not check(value):
            errors.append({"field": f"custom_fields.{key}", "type": definition.field_type})
            continue
        options = [o.get("code") for o in definition.options or []]
        chosen = value if isinstance(value, list) else [value]
        if definition.field_type in {"select", "multiselect"} and any(
            c not in options for c in chosen
        ):
            errors.append({"field": f"custom_fields.{key}", "type": "option"})
    if creating:
        errors.extend(
            {"field": f"custom_fields.{d.key}", "type": "required"}
            for d in definitions
            if d.required and values.get(d.key) in (None, "", [])
        )
    if errors:
        raise ValidationFailed("validation.custom_fields", details={"fields": errors})
    return values


@dataclass(frozen=True)
class ResourceSpec:
    """Bitta resurs (jadval) qoidalari. API qobig'i shundan endpointlar yasaydi."""

    key: str
    object_type: str
    model: type[Base]
    fields: type[BaseModel]
    read: str
    manage: str
    tag: str
    owner_field: str | None = None
    search: tuple[str, ...] = ()
    filters: tuple[str, ...] = ()
    ranges: tuple[str, ...] = ()
    readonly: Mapping[str, Any] = field(default_factory=dict)
    immutable: tuple[str, ...] = ()
    custom_fields_entity: str | None = None
    deletable: bool = True
    creatable: bool = True
    updatable: bool = True
    custom_fields_column: str = "custom_fields"
    # Ma'lumotnoma (takliflar, manbalar, birliklar...): o'qish ruxsati bo'lsa — hammasi ko'rinadi,
    # `own`/`team` doirasi faqat egasi bor yozuvlarga qo'llanadi.
    reference: bool = False
    decorate: Decorate | None = None
    # Faqat yoziladigan maydonlar (masalan, ulanish siri): javob sxemasiga kirmaydi.
    writeonly: tuple[str, ...] = ()
    before_save: BeforeSave | None = None
    after_save: AfterSave | None = None
    before_delete: BeforeDelete | None = None
    # Ro'yxat tartibi: shu butun sonli ustun bo'yicha o'sib boruvchi (masalan, `position`),
    # teng bo'lsa — yaratilgan tartibda. Bo'lmasa — eng yangisi birinchi.
    ordering: str | None = None
    description: str = ""

    @cached_property
    def create_schema(self) -> type[BaseModel]:
        return self.fields

    @cached_property
    def update_schema(self) -> type[BaseModel]:
        schema = partial_model(self.fields, f"{self.fields.__name__}Patch")
        if not self.immutable:
            return schema
        kept = {
            k: (_optional(i.annotation, i.metadata), None)
            for k, i in schema.model_fields.items()
            if k not in self.immutable
        }
        return _make_model(f"{self.fields.__name__}Patch", kept)

    @cached_property
    def out_schema(self) -> type[BaseModel]:
        fields: dict[str, Any] = {
            "id": (UUID, ...),
            "created_at": (dt.datetime, ...),
            "updated_at": (dt.datetime | None, None),
            "created_by": (UUID | None, None),
        }
        for key, info in self.fields.model_fields.items():
            if key not in self.writeonly:
                fields[key] = (_optional(info.annotation, ()), None)
        for key, annotation in self.readonly.items():
            fields[key] = (annotation | None, None)
        name = self.fields.__name__.removesuffix("In") + "Out"
        return _make_model(name, fields, _Out)

    @cached_property
    def out_columns(self) -> tuple[str, ...]:
        columns = set(self.model.__table__.columns.keys())
        return tuple(k for k in self.out_schema.model_fields if k in columns)

    def column(self, name: str) -> Any:
        return getattr(self.model, name)

    @property
    def scope_column(self) -> Any:
        return self.column(self.owner_field or "created_by")

    @property
    def has_soft_delete(self) -> bool:
        return "deleted_at" in self.model.__table__.columns


def serialize(spec: ResourceSpec, principal: Principal, obj: Any) -> dict[str, Any]:
    data = {name: getattr(obj, name) for name in spec.out_columns}
    return strip_sensitive(principal, data)


async def _visible(
    session: AsyncSession, principal: Principal, spec: ResourceSpec, permission: str
) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = [spec.column("tenant_id") == principal.tenant_id]
    if spec.has_soft_delete:
        conditions.append(spec.column("deleted_at").is_(None))
    if spec.reference and permission == spec.read:
        if principal.scope_of(permission) is None:
            raise PermissionDenied()
        return conditions
    scoped = await scope_condition(session, principal, permission, spec.scope_column)
    if scoped is not None:
        conditions.append(scoped)
    return conditions


def _parse_filter(column: Any, raw: str) -> Any:
    python_type: type[Any] = column.type.python_type
    if raw == "null":
        return None
    try:
        if python_type is bool:
            return raw.lower() in {"1", "true", "yes"}
        if python_type is UUID:
            return UUID(raw)
        if python_type is dt.datetime:
            return dt.datetime.fromisoformat(raw)
        if python_type is dt.date:
            return dt.date.fromisoformat(raw)
        if python_type is Decimal:
            return Decimal(raw)
        if python_type is int:
            return int(raw)
    except (ValueError, ArithmeticError) as exc:
        raise ValidationFailed("validation.invalid_filter", details={"value": raw[:40]}) from exc
    return raw


_DATE_ONLY = re.compile(r"^\d{4}-\d{2}-\d{2}$")


async def _local_midnight(session: AsyncSession, tenant_id: UUID, raw: str) -> dt.datetime:
    from zoneinfo import ZoneInfo

    from platform_core.models import Tenant

    try:
        day = dt.date.fromisoformat(raw)
    except ValueError as exc:
        raise ValidationFailed("validation.invalid_filter", details={"value": raw[:40]}) from exc
    timezone = await session.scalar(select(Tenant.timezone).where(Tenant.id == tenant_id))
    return dt.datetime.combine(day, dt.time(), tzinfo=ZoneInfo(timezone or "Asia/Tashkent"))


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def list_items(
    session: AsyncSession,
    principal: Principal,
    spec: ResourceSpec,
    *,
    cursor: UUID | None = None,
    limit: int = 50,
    q: str | None = None,
    filters: Mapping[str, str] | None = None,
    extra: Sequence[ColumnElement[bool]] = (),
) -> tuple[list[dict[str, Any]], UUID | None]:
    conditions = await _list_conditions(session, principal, spec, q=q, filters=filters, extra=extra)
    id_column = spec.column("id")
    if spec.ordering:
        # Keyset sahifalash (tartib ustuni, id) juftligi bo'yicha: kursor yozuvidan keyingilari.
        position = spec.column(spec.ordering)
        if cursor is not None:
            after = select(position).where(id_column == cursor).scalar_subquery()
            conditions.append(or_(position > after, and_(position == after, id_column > cursor)))
        order_by: tuple[Any, ...] = (position.asc(), id_column.asc())
    else:
        if cursor is not None:
            conditions.append(id_column < cursor)
        order_by = (id_column.desc(),)
    rows = (
        await session.scalars(
            select(spec.model).where(*conditions).order_by(*order_by).limit(limit + 1)
        )
    ).all()
    items = [serialize(spec, principal, row) for row in rows[:limit]]
    if spec.decorate is not None and items:
        await spec.decorate(session, principal, items)
    return items, (rows[limit - 1].id if len(rows) > limit else None)  # type: ignore[attr-defined]


async def count_items(
    session: AsyncSession,
    principal: Principal,
    spec: ResourceSpec,
    *,
    q: str | None = None,
    filters: Mapping[str, str] | None = None,
    extra: Sequence[ColumnElement[bool]] = (),
) -> int:
    """Shu filtrga mos yozuvlar soni (foydalanuvchi ko'ra oladiganlari)."""
    conditions = await _list_conditions(session, principal, spec, q=q, filters=filters, extra=extra)
    return int(
        await session.scalar(select(func.count()).select_from(spec.model).where(*conditions)) or 0
    )


async def _list_conditions(
    session: AsyncSession,
    principal: Principal,
    spec: ResourceSpec,
    *,
    q: str | None,
    filters: Mapping[str, str] | None,
    extra: Sequence[ColumnElement[bool]],
) -> list[ColumnElement[bool]]:
    conditions = list(await _visible(session, principal, spec, spec.read))
    for key, raw in (filters or {}).items():
        base_key, _, op = key.partition("__")
        if op and base_key in spec.ranges:
            column = spec.column(base_key)
            if column.type.python_type is dt.datetime and _DATE_ONLY.match(raw):
                # Sana (vaqtsiz) — tenant vaqt zonasidagi butun kun: "…gacha" shu kun oxirigacha.
                start = await _local_midnight(session, principal.tenant_id, raw)
                if op == "gte":
                    conditions.append(column >= start)
                else:
                    conditions.append(column < start + dt.timedelta(days=1))
                continue
            value = _parse_filter(column, raw)
            conditions.append(column >= value if op == "gte" else column <= value)
        elif not op and key in spec.filters:
            column = spec.column(key)
            if column.type.python_type is list:
                conditions.append(column.contains([raw]))
            else:
                value = _parse_filter(column, raw)
                conditions.append(column.is_(None) if value is None else column == value)
    if q and spec.search:
        pattern = f"%{_escape_like(q.strip())}%"
        conditions.append(
            or_(*(sa_cast(spec.column(c), String).ilike(pattern) for c in spec.search))
        )
    conditions.extend(extra)
    return conditions


async def load(
    session: AsyncSession,
    principal: Principal,
    spec: ResourceSpec,
    item_id: UUID,
    *,
    permission: str | None = None,
    for_update: bool = False,
) -> Any:
    conditions = await _visible(session, principal, spec, permission or spec.read)
    query = select(spec.model).where(spec.column("id") == item_id, *conditions)
    if for_update:
        query = query.with_for_update()
    obj = (await session.scalars(query)).one_or_none()
    if obj is None:
        raise NotFound()
    return obj


async def get_item(
    session: AsyncSession, principal: Principal, spec: ResourceSpec, item_id: UUID
) -> dict[str, Any]:
    item = serialize(spec, principal, await load(session, principal, spec, item_id))
    if spec.decorate is not None:
        await spec.decorate(session, principal, [item])
    return item


async def _flush(session: AsyncSession, conflict_code: str) -> None:
    try:
        async with session.begin_nested():
            await session.flush()
    except IntegrityError as exc:
        raise_for_integrity(exc, conflict_code)


def _jsonable(value: Any) -> Any:
    if isinstance(value, UUID | Decimal | dt.date | dt.datetime):
        return str(value)
    if isinstance(value, list):
        return [_jsonable(v) for v in value]
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    return value


async def create_item(
    session: AsyncSession,
    principal: Principal,
    spec: ResourceSpec,
    data: dict[str, Any],
    *,
    audit_action: str | None = None,
) -> Any:
    """Yangi yozuv. Modelni qaytaradi (ilgaklar va boshqa servislar uchun)."""
    if not principal.can(spec.manage):
        raise PermissionDenied()
    assert_sensitive_write(principal, data)
    data = dict(data)
    if spec.owner_field:
        data[spec.owner_field] = data.get(spec.owner_field) or principal.membership_id
        await assert_owner_in_scope(session, principal, spec.manage, data[spec.owner_field])
    cf = spec.custom_fields_column
    if spec.custom_fields_entity and cf in spec.fields.model_fields:
        data[cf] = await validate_custom_fields(
            session,
            principal.tenant_id,
            spec.custom_fields_entity,
            data.get(cf),
            creating=True,
        )
    if spec.before_save is not None:
        data = await spec.before_save(session, principal, data, None)
    obj = spec.model(tenant_id=principal.tenant_id, created_by=principal.membership_id, **data)
    session.add(obj)
    await _flush(session, "error.duplicate")
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action=audit_action or f"{spec.object_type}.created",
        object_type=spec.object_type,
        object_id=obj.id,  # type: ignore[attr-defined]
        new=_jsonable(data),
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type=f"{spec.object_type}.created",
        payload={"id": str(obj.id), "by": str(principal.membership_id)},  # type: ignore[attr-defined]
    )
    if spec.after_save is not None:
        await spec.after_save(session, principal, obj, data, True)
    return obj


async def update_item(
    session: AsyncSession,
    principal: Principal,
    spec: ResourceSpec,
    item_id: UUID,
    changes: dict[str, Any],
    *,
    obj: Any = None,
) -> Any:
    assert_sensitive_write(principal, changes)
    if obj is None:
        obj = await load(session, principal, spec, item_id, permission=spec.manage, for_update=True)
    changes = {k: v for k, v in changes.items() if k not in spec.immutable}
    if spec.owner_field and spec.owner_field in changes:
        if changes[spec.owner_field] is None:
            raise ValidationFailed("validation.invalid", details={"field": spec.owner_field})
        await assert_owner_in_scope(session, principal, spec.manage, changes[spec.owner_field])
    cf = spec.custom_fields_column
    if spec.custom_fields_entity and cf in changes and changes[cf] is not None:
        merged = {**(getattr(obj, cf) or {}), **changes[cf]}
        changes[cf] = {
            k: v
            for k, v in (
                await validate_custom_fields(
                    session, principal.tenant_id, spec.custom_fields_entity, merged, creating=False
                )
            ).items()
            if v is not None
        }
    if spec.before_save is not None:
        changes = await spec.before_save(session, principal, changes, obj)
    old = {k: getattr(obj, k) for k in changes if hasattr(obj, k)}
    real = {k: v for k, v in changes.items() if old.get(k) != v}
    if not real:
        return obj
    for key, value in real.items():
        setattr(obj, key, value)
    await _flush(session, "error.duplicate")
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action=f"{spec.object_type}.updated",
        object_type=spec.object_type,
        object_id=item_id,
        old=_jsonable({k: old.get(k) for k in real}),
        new=_jsonable(real),
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type=f"{spec.object_type}.updated",
        payload={"id": str(item_id), "fields": sorted(real), "by": str(principal.membership_id)},
    )
    if spec.after_save is not None:
        await spec.after_save(session, principal, obj, real, False)
    return obj


async def delete_item(
    session: AsyncSession, principal: Principal, spec: ResourceSpec, item_id: UUID
) -> None:
    """Soft delete: yozuv `deleted_at` bilan belgilanadi, tarix va hisobotlar buzilmaydi."""
    if not spec.deletable:
        raise Conflict("error.not_deletable")
    obj = await load(session, principal, spec, item_id, permission=spec.manage, for_update=True)
    if spec.before_delete is not None:
        await spec.before_delete(session, principal, obj)
    if spec.has_soft_delete:
        obj.deleted_at = dt.datetime.now(dt.UTC)
    else:
        await session.delete(obj)
    await _flush(session, "error.conflict")
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action=f"{spec.object_type}.deleted",
        object_type=spec.object_type,
        object_id=item_id,
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type=f"{spec.object_type}.deleted",
        payload={"id": str(item_id), "by": str(principal.membership_id)},
    )


# --- Ro'yxatga olish: API qobig'i shu ro'yxatdan endpointlar yasaydi ---

REGISTRY: dict[str, ResourceSpec] = {}


def register(spec: ResourceSpec) -> ResourceSpec:
    if spec.key in REGISTRY:
        raise ValueError(f"resurs takrorlandi: {spec.key}")
    from platform_core.modules import module_of

    module_of(spec.read)
    module_of(spec.manage)
    REGISTRY[spec.key] = spec
    return spec


__all__ = [
    "REGISTRY",
    "SENSITIVE_FIELDS",
    "ResourceSpec",
    "assert_owner_in_scope",
    "assert_sensitive_write",
    "can_view_margin",
    "create_item",
    "delete_item",
    "get_item",
    "list_items",
    "load",
    "partial_model",
    "raise_for_integrity",
    "register",
    "scope_condition",
    "serialize",
    "strip_sensitive",
    "team_ids",
    "update_item",
    "validate_custom_fields",
]
