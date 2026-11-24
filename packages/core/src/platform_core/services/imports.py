"""Excel/CSV import (CLAUDE.md 7.1): ustunlarni moslashtirish ekrani, dublikatlar (telefon,
INN, SKU bo'yicha). Ikki bosqich: fayl yuklanadi va ko'rib chiqiladi → moslashtirish
tasdiqlangach bajariladi. Har bir qator xatosi qaytariladi, butun import to'xtamaydi."""

from __future__ import annotations

import csv
import io
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import AppError, Conflict, PermissionDenied, ValidationFailed
from platform_core.models.crm import Company, Contact, ImportJob, LeadSource
from platform_core.money import to_decimal
from platform_core.phones import try_normalize_phone
from platform_core.rbac import Principal
from platform_core.services import audit, catalog, contacts, outbox, settings

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 20000
MAX_ERRORS = 500

# Maydon → sarlavha sinonimlari (uz / ru / en). Avtomatik moslashtirish shu ro'yxatdan.
FIELDS: dict[str, dict[str, tuple[str, ...]]] = {
    "contacts": {
        "full_name": ("ism", "f.i.sh", "fio", "фио", "имя", "name", "full name", "mijoz", "клиент"),
        "phone": ("telefon", "tel", "телефон", "phone", "mobile", "raqam", "номер"),
        "phone2": ("telefon 2", "телефон 2", "phone 2", "qo'shimcha telefon"),
        "email": ("email", "e-mail", "почта", "pochta"),
        "company": ("kompaniya", "компания", "company", "firma", "фирма", "tashkilot"),
        "kind": ("turi", "тип", "type", "kind", "toifa"),
        "city": ("shahar", "город", "city", "viloyat", "hudud"),
        "address": ("manzil", "адрес", "address"),
        "source": ("manba", "источник", "source"),
        "tags": ("teglar", "теги", "tags"),
        "notes": ("izoh", "комментарий", "notes", "note", "примечание"),
    },
    "companies": {
        "name": ("nomi", "название", "name", "kompaniya", "company"),
        "inn": ("inn", "инн", "stir", "tin"),
        "phone": ("telefon", "телефон", "phone"),
        "email": ("email", "почта"),
        "kind": ("turi", "тип", "type"),
        "city": ("shahar", "город", "city"),
        "address": ("manzil", "адрес", "address"),
    },
    "products": {
        "sku": ("sku", "artikul", "артикул", "kod", "код", "code"),
        "name_uz": ("nomi", "name", "mahsulot", "nomi uz"),
        "name_ru": ("название", "наименование", "nomi ru"),
        "name_en": ("name en", "nomi en"),
        "category": ("kategoriya", "категория", "category", "guruh"),
        "unit": ("birlik", "единица", "ед.изм", "unit"),
    },
    "prices": {
        "sku": ("sku", "artikul", "артикул", "kod", "код", "code"),
        "price_list": ("narx turi", "тип цены", "price list", "price type"),
        "amount": ("narx", "цена", "price", "amount", "summa"),
        "min_price": ("minimal narx", "мин. цена", "min price"),
    },
}
_PERMISSIONS = {
    "contacts": ("crm.import", "crm.manage"),
    "companies": ("crm.import", "crm.manage"),
    "products": ("crm.import", "catalog.manage"),
    "prices": ("crm.import", "prices.manage"),
}


def _clean(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


def parse_file(filename: str, content: bytes) -> tuple[list[str], list[dict[str, str]]]:
    if len(content) > MAX_BYTES:
        raise ValidationFailed("import.too_large", details={"max_mb": MAX_BYTES // 1024 // 1024})
    lower = filename.lower()
    if lower.endswith(".xlsx"):
        rows = _parse_xlsx(content)
    elif lower.endswith((".csv", ".txt")):
        rows = _parse_csv(content)
    else:
        raise ValidationFailed("import.unsupported_format")
    rows = [r for r in rows if any(c for c in r)]
    if not rows:
        raise ValidationFailed("import.empty")
    headers = [h or f"column_{i + 1}" for i, h in enumerate(rows[0])]
    if len(set(headers)) != len(headers):
        raise ValidationFailed("import.duplicate_headers")
    body = rows[1:]
    if len(body) > MAX_ROWS:
        raise ValidationFailed("import.too_many_rows", details={"max": MAX_ROWS})
    return headers, [
        dict(zip(headers, r + [""] * (len(headers) - len(r)), strict=False)) for r in body
    ]


def _parse_xlsx(content: bytes) -> list[list[str]]:
    from openpyxl import load_workbook

    try:
        workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception as exc:
        raise ValidationFailed("import.unreadable") from exc
    sheet = workbook.worksheets[0]
    result = [[_clean(c) for c in row] for row in sheet.iter_rows(values_only=True)]
    workbook.close()
    return result


def _parse_csv(content: bytes) -> list[list[str]]:
    for encoding in ("utf-8-sig", "cp1251"):
        try:
            text = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValidationFailed("import.unreadable")
    sample = text[:4096]
    try:
        dialect: Any = csv.Sniffer().sniff(sample, delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    return [[_clean(c) for c in row] for row in csv.reader(io.StringIO(text), dialect)]


def suggest_mapping(entity: str, headers: list[str]) -> dict[str, str]:
    """Sarlavha → maydon. Aniq moslik birinchi, keyin sinonim ichida bo'lishi."""
    mapping: dict[str, str] = {}
    synonyms = FIELDS[entity]
    used: set[str] = set()
    for header in headers:
        normalized = header.strip().lower()
        for field_name, names in synonyms.items():
            if field_name in used:
                continue
            if normalized == field_name or normalized in names:
                mapping[header] = field_name
                used.add(field_name)
                break
    for header in headers:
        if header in mapping:
            continue
        normalized = header.strip().lower()
        for field_name, names in synonyms.items():
            if field_name not in used and any(n in normalized for n in names if len(n) > 3):
                mapping[header] = field_name
                used.add(field_name)
                break
    return mapping


def _require(principal: Principal, entity: str) -> None:
    if entity not in _PERMISSIONS:
        raise ValidationFailed("import.unknown_entity")
    if not all(principal.can(p) for p in _PERMISSIONS[entity]):
        raise PermissionDenied()


async def create_job(
    session: AsyncSession, principal: Principal, *, entity: str, filename: str, content: bytes
) -> ImportJob:
    _require(principal, entity)
    headers, rows = parse_file(filename, content)
    job = ImportJob(
        tenant_id=principal.tenant_id,
        entity=entity,
        filename=filename[:200],
        headers=headers,
        rows=rows,
        mapping=suggest_mapping(entity, headers),
        total_rows=len(rows),
        created_by=principal.membership_id,
    )
    session.add(job)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="import.uploaded",
        object_type="import_job",
        object_id=job.id,
        new={"entity": entity, "filename": job.filename, "rows": len(rows)},
    )
    return job


async def get_job(session: AsyncSession, principal: Principal, job_id: UUID) -> ImportJob:
    if not principal.can("crm.import"):
        raise PermissionDenied()
    job = await session.scalar(
        select(ImportJob).where(
            ImportJob.tenant_id == principal.tenant_id,
            ImportJob.id == job_id,
            ImportJob.deleted_at.is_(None),
        )
    )
    if job is None:
        from platform_core.errors import NotFound

        raise NotFound()
    return job


Row = dict[str, str]
RowHandler = Callable[[AsyncSession, Principal, Row, dict[str, Any]], Awaitable[str]]


async def _source_by_code(session: AsyncSession, tenant_id: UUID, code: str) -> UUID | None:
    if not code:
        return None
    source_id: UUID | None = await session.scalar(
        select(LeadSource.id).where(
            LeadSource.tenant_id == tenant_id,
            LeadSource.code == code.lower(),
            LeadSource.deleted_at.is_(None),
        )
    )
    return source_id


async def _company_by_name(session: AsyncSession, principal: Principal, name: str) -> UUID | None:
    if not name:
        return None
    company = await session.scalar(
        select(Company).where(
            Company.tenant_id == principal.tenant_id,
            Company.name == name,
            Company.deleted_at.is_(None),
        )
    )
    if company is not None:
        return company.id
    created = await resources.create_item(
        session, principal, contacts.COMPANIES, {"name": name[:300]}
    )
    return created.id  # type: ignore[no-any-return]


async def _import_contact(
    session: AsyncSession, principal: Principal, row: Row, options: dict[str, Any]
) -> str:
    name = row.get("full_name", "")
    phone_raw = row.get("phone", "")
    code = options["country_code"]
    phone = try_normalize_phone(phone_raw, code)
    if phone_raw and phone is None:
        raise ValidationFailed("validation.phone")
    if not name and not phone:
        raise ValidationFailed("import.name_or_phone_required")
    if phone and phone in options["seen_phones"]:
        raise Conflict("import.duplicate_in_file")
    if phone:
        options["seen_phones"].add(phone)
    data: dict[str, Any] = {
        "full_name": name or phone,
        "phone": phone,
        "phone2": try_normalize_phone(row.get("phone2"), code),
        "email": row.get("email", "").lower() or None,
        "kind": row.get("kind") or None,
        "city": row.get("city") or None,
        "address": row.get("address") or None,
        "notes": row.get("notes") or None,
        "tags": [t.strip() for t in row.get("tags", "").split(",") if t.strip()],
    }
    source_id = await _source_by_code(session, principal.tenant_id, row.get("source", ""))
    if source_id:
        data["source_id"] = source_id
    company_id = await _company_by_name(session, principal, row.get("company", ""))
    if company_id:
        data["company_id"] = company_id
    existing = await contacts.find_by_phone(session, principal.tenant_id, phone) if phone else None
    if existing is not None:
        if not options.get("update_existing"):
            return "skipped"
        changes = {
            k: v
            for k, v in data.items()
            if v not in (None, "", []) and getattr(existing, k) in (None, "", [])
        }
        changes.pop("phone", None)
        if changes:
            await resources.update_item(
                session, principal, contacts.CONTACTS, existing.id, changes, obj=existing
            )
            return "updated"
        return "skipped"
    clean = {k: v for k, v in data.items() if v not in (None, "")}
    await resources.create_item(
        session, principal, contacts.CONTACTS, clean, audit_action="contact.imported"
    )
    return "created"


async def _import_company(
    session: AsyncSession, principal: Principal, row: Row, options: dict[str, Any]
) -> str:
    name = row.get("name", "")
    if not name:
        raise ValidationFailed("import.name_required")
    inn = row.get("inn") or None
    if inn:
        existing = await session.scalar(
            select(Company).where(
                Company.tenant_id == principal.tenant_id,
                Company.inn == inn,
                Company.deleted_at.is_(None),
            )
        )
        if existing is not None:
            return "skipped"
    data = {
        "name": name[:300],
        "inn": inn,
        "phone": row.get("phone") or None,
        "email": (row.get("email") or "").lower() or None,
        "kind": row.get("kind") or None,
        "city": row.get("city") or None,
        "address": row.get("address") or None,
    }
    await resources.create_item(
        session,
        principal,
        contacts.COMPANIES,
        {k: v for k, v in data.items() if v},
        audit_action="company.imported",
    )
    return "created"


async def _import_product(
    session: AsyncSession, principal: Principal, row: Row, options: dict[str, Any]
) -> str:
    sku = row.get("sku", "")
    if not sku:
        raise ValidationFailed("import.sku_required")
    name = {lang: row[f"name_{lang}"] for lang in ("uz", "ru", "en") if row.get(f"name_{lang}")}
    if not name:
        raise ValidationFailed("import.name_required")
    unit = (row.get("unit") or options.get("default_unit") or "").lower()
    attributes = {
        key.removeprefix("attr:"): value
        for key, value in row.items()
        if key.startswith("attr:") and value
    }
    data: dict[str, Any] = {
        "sku": sku,
        "name": name,
        "category": (row.get("category") or "").lower().replace(" ", "_") or None,
        "unit_code": unit,
        "attributes": attributes,
    }
    existing = await catalog.find_product_by_sku(session, principal.tenant_id, sku)
    if existing is not None:
        if not options.get("update_existing"):
            return "skipped"
        data.pop("sku")
        await resources.update_item(
            session, principal, catalog.PRODUCTS, existing.id, data, obj=existing
        )
        return "updated"
    await resources.create_item(
        session,
        principal,
        catalog.PRODUCTS,
        {k: v for k, v in data.items() if v is not None},
        audit_action="product.imported",
    )
    return "created"


async def _import_price(
    session: AsyncSession, principal: Principal, row: Row, options: dict[str, Any]
) -> str:
    product = await catalog.find_product_by_sku(session, principal.tenant_id, row.get("sku", ""))
    if product is None:
        raise ValidationFailed("import.unknown_sku")
    code = (row.get("price_list") or options.get("price_list") or "").lower()
    price_list = await catalog.find_price_list(session, principal.tenant_id, code)
    if price_list is None:
        raise ValidationFailed("import.unknown_price_list")
    amount = to_decimal(row.get("amount"))
    min_raw = row.get("min_price")
    result = await catalog.set_price(
        session,
        principal,
        price_list_id=price_list.id,
        product_id=product.id,
        amount=amount,
        min_price=to_decimal(min_raw) if min_raw else None,
        reason="import",
    )
    return {"applied": "updated", "unchanged": "skipped", "pending_approval": "updated"}[
        result.status
    ]


_HANDLERS: dict[str, RowHandler] = {
    "contacts": _import_contact,
    "companies": _import_company,
    "products": _import_product,
    "prices": _import_price,
}


async def commit(
    session: AsyncSession,
    principal: Principal,
    job_id: UUID,
    *,
    mapping: dict[str, str],
    options: dict[str, Any],
) -> ImportJob:
    job = await get_job(session, principal, job_id)
    _require(principal, job.entity)
    if job.status != "preview":
        raise Conflict("import.already_done")
    allowed = set(FIELDS[job.entity])
    bad = [
        f
        for f in mapping.values()
        if f and f not in allowed and not (job.entity == "products" and f.startswith("attr:"))
    ]
    unknown_headers = [h for h in mapping if h not in job.headers]
    if bad or unknown_headers:
        raise ValidationFailed(
            "import.bad_mapping", details={"fields": bad, "headers": unknown_headers}
        )
    run_options = {
        **options,
        "country_code": str(
            await settings.get_value(session, principal.tenant_id, "phone_country_code")
        ),
        "seen_phones": set(),
    }
    counts = {"created": 0, "updated": 0, "skipped": 0}
    errors: list[dict[str, Any]] = []
    handler = _HANDLERS[job.entity]
    for index, raw in enumerate(job.rows, start=2):
        row = {field: raw.get(header, "") for header, field in mapping.items() if field}
        try:
            async with session.begin_nested():
                outcome = await handler(session, principal, row, run_options)
        except AppError as exc:
            counts["skipped"] += 1
            if len(errors) < MAX_ERRORS:
                errors.append({"row": index, "code": exc.code, "details": exc.details})
            continue
        except ValueError as exc:
            counts["skipped"] += 1
            if len(errors) < MAX_ERRORS:
                errors.append(
                    {
                        "row": index,
                        "code": "validation.invalid",
                        "details": {"error": str(exc)[:100]},
                    }
                )
            continue
        counts[outcome] += 1
    job.mapping = mapping
    job.options = {k: v for k, v in options.items() if isinstance(v, str | bool | int)}
    job.status = "done"
    job.created_count = counts["created"]
    job.updated_count = counts["updated"]
    job.skipped_count = counts["skipped"]
    job.errors = errors
    job.rows = []  # shaxsiy ma'lumot import tugagach saqlanmaydi
    job.finished_at = datetime.now(UTC)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="import.completed",
        object_type="import_job",
        object_id=job.id,
        new={"entity": job.entity, **counts, "errors": len(errors)},
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type="import.completed",
        payload={"id": str(job.id), "entity": job.entity, **counts},
    )
    return job


def job_out(job: ImportJob, *, preview_rows: int = 20) -> dict[str, Any]:
    return {
        "id": job.id,
        "entity": job.entity,
        "filename": job.filename,
        "status": job.status,
        "headers": job.headers,
        "sample": job.rows[:preview_rows],
        "mapping": job.mapping,
        "fields": list(FIELDS[job.entity]),
        "total_rows": job.total_rows,
        "created_count": job.created_count,
        "updated_count": job.updated_count,
        "skipped_count": job.skipped_count,
        "errors": job.errors,
        "created_at": job.created_at,
        "finished_at": job.finished_at,
    }


__all__ = ["Contact", "commit", "create_job", "get_job", "job_out", "parse_file", "suggest_mapping"]
