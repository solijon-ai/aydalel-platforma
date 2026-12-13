"""Excel/CSV import (CLAUDE.md 7.1): ustunlarni moslashtirish ekrani, dublikatlar (telefon,
INN, SKU bo'yicha). Ikki bosqich: fayl yuklanadi va ko'rib chiqiladi → moslashtirish
tasdiqlangach bajariladi. Har bir qator xatosi qaytariladi, butun import to'xtamaydi.

Qo'shimcha turlar (7.9, 7.5, 10): ombor qoldig'i (`stock`), tannarx tarixi (`costs`, faqat
`finance.view_margin`), bank ko'chirmasi (`bank` → to'lovlar, bank hujjat raqami bo'yicha
idempotent), LinkedIn sahifa statistikasi (`social`, API ruxsati olinmaguncha).

- `dry_run` — hamma qatorlar tekshiriladi, natija ko'rsatiladi, bazaga hech narsa yozilmaydi.
- Profil (`profile`, masalan "1c_daily"): bajarilgan importning ustun moslashtirishi profil nomi
  bilan saqlanadi; keyingi yuklashda avtomatik qo'llanadi (buxgalter har kuni qayta moslamaydi).
"""

from __future__ import annotations

import csv
import io
import re
from collections.abc import Awaitable, Callable, Iterable
from datetime import UTC, date, datetime, time
from decimal import Decimal, InvalidOperation
from itertools import islice
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import AppError, Conflict, PermissionDenied, ValidationFailed
from platform_core.models import Tenant
from platform_core.models.ads import SocialStatsDaily
from platform_core.models.crm import Company, Contact, Deal, ImportJob, LeadSource, ProductCost
from platform_core.models.finance import Invoice, Payment, PaymentAllocation, StockBatch
from platform_core.money import q2, to_decimal
from platform_core.phones import try_normalize_phone
from platform_core.rbac import Principal
from platform_core.schemas.finance import PaymentIn
from platform_core.services import (
    ads,
    audit,
    catalog,
    contacts,
    finance,
    outbox,
    settings,
    warehouse,
)
from platform_core.timeutil import DEFAULT_TIMEZONE, tenant_today

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 20000
# Bo'sh qatorlar bilan birga o'qiladigan eng ko'p qator va ustun (xotira chegarasi)
MAX_RAW_ROWS = MAX_ROWS * 2 + 1
MAX_COLUMNS = 200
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
        # Artikul bo'lmasa — mahsulot nomi bo'yicha (oxirida: boshqa ustunlar avval moslanadi)
        "name": ("nomi", "mahsulot", "название", "наименование", "номенклатура", "name"),
    },
    # Ombor qoldig'i (1C "Остатки товаров" eksporti ham shu sarlavhalar bilan tanib olinadi).
    "stock": {
        "sku": ("sku", "artikul", "артикул", "kod", "код", "code"),
        "batch_code": ("partiya", "партия", "batch", "lot", "серия"),
        "location": ("joy", "ombor", "склад", "место", "location", "warehouse"),
        "grade": ("nav", "сорт", "grade"),
        "quantity": ("qoldiq", "miqdor", "остаток", "количество", "кол-во", "quantity", "qty"),
        "unit": ("birlik", "единица", "ед.изм", "ед. изм.", "unit"),
        "received_on": ("kelgan sana", "дата поступления", "received", "received on"),
        "note": ("izoh", "комментарий", "note", "примечание"),
        # Artikul bo'lmasa — mahsulot nomi bo'yicha (oxirida: boshqa ustunlar avval moslanadi)
        "name": ("nomi", "mahsulot", "название", "наименование", "номенклатура", "name"),
    },
    # Tannarx tarixi (1C "Себестоимость" eksporti).
    "costs": {
        "sku": ("sku", "artikul", "артикул", "kod", "код", "code"),
        "cost_price": ("tannarx", "себестоимость", "cost", "cost price"),
        "currency": ("valyuta", "валюта", "currency"),
        "valid_from": ("sana", "дата", "date", "valid from", "действует с"),
        "batch_ref": ("partiya", "партия", "batch", "документ"),
        # Artikul bo'lmasa — mahsulot nomi bo'yicha (oxirida: boshqa ustunlar avval moslanadi)
        "name": ("nomi", "mahsulot", "название", "наименование", "номенклатура", "name"),
    },
    # Bank ko'chirmasi: kirim/chiqim alohida ustunda yoki bitta summa (manfiy — chiqim).
    "bank": {
        "reference": ("hujjat raqami", "номер документа", "№ документа", "reference", "ref"),
        "date": ("sana", "дата", "date", "дата операции", "operation date"),
        "amount": ("summa", "сумма", "amount"),
        "credit": ("kirim", "кредит", "поступление", "приход", "credit"),
        "debit": ("chiqim", "дебет", "списание", "расход", "debit"),
        "currency": ("valyuta", "валюта", "currency"),
        "payer": ("to'lovchi", "плательщик", "контрагент", "payer", "counterparty"),
        "inn": ("inn", "инн", "stir", "tin"),
        "purpose": ("to'lov maqsadi", "назначение платежа", "назначение", "purpose", "details"),
    },
    # LinkedIn sahifa statistikasi (Page analytics → Export, CSV/XLSX).
    "social": {
        "day": ("date", "sana", "дата", "day"),
        "followers": ("total followers", "followers", "obunachilar", "подписчики"),
        "impressions": ("impressions (total)", "impressions", "ko'rishlar", "показы"),
        "reach": ("unique impressions (organic)", "unique impressions", "reach", "охват"),
        "engagement": ("reactions (total)", "engagement", "reactions", "реакции"),
        "profile_visits": ("total page views", "page views", "просмотры страницы"),
        "messages": ("messages", "xabarlar", "сообщения"),
        "website_clicks": ("clicks (total)", "clicks", "website clicks", "клики"),
        "account_ref": ("page", "account", "sahifa", "страница"),
    },
}
_PERMISSIONS = {
    "contacts": ("crm.import", "crm.manage"),
    "companies": ("crm.import", "crm.manage"),
    "products": ("crm.import", "catalog.manage"),
    "prices": ("crm.import", "prices.manage"),
    "stock": ("stock.manage",),
    # Tannarx maxfiy (4.2): faqat marjani ko'ra oladiganlar yuklaydi.
    "costs": ("finance.view_margin",),
    "bank": ("finance.manage",),
    "social": ("marketing.manage",),
}
# Yuklash endpointlariga kirish: shu ruxsatlardan kamida bittasi (aniq tur — servisda).
UPLOAD_PERMISSIONS: tuple[str, ...] = (
    "crm.import",
    "stock.manage",
    "finance.view_margin",
    "finance.manage",
    "marketing.manage",
)
PROFILE_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")
_SOCIAL_PLATFORMS = ("linkedin",)
BANK_PROVIDER = "bank"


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
    try:
        # Chegaralangan o'qish: "zip-bomba" (5 MB fayl ichida millionlab qator yoki ustun) xotirani
        # to'ldirib API'ni to'xtatib qo'ymasin — chegaradan oshsa darhol to'xtaydi.
        rows = sheet.iter_rows(values_only=True, max_col=MAX_COLUMNS)
        result = [[_clean(c) for c in row] for row in islice(rows, MAX_RAW_ROWS + 1)]
    finally:
        workbook.close()
    if len(result) > MAX_RAW_ROWS:
        raise ValidationFailed("import.too_many_rows", details={"max": MAX_ROWS})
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
    reader = csv.reader(io.StringIO(text), dialect)
    result = [[_clean(c) for c in row[:MAX_COLUMNS]] for row in islice(reader, MAX_RAW_ROWS + 1)]
    if len(result) > MAX_RAW_ROWS:
        raise ValidationFailed("import.too_many_rows", details={"max": MAX_ROWS})
    return result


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


def can_upload(principal: Principal) -> bool:
    return any(principal.can(p) for p in UPLOAD_PERMISSIONS)


def allowed_entities(principal: Principal) -> list[str]:
    return [e for e, perms in _PERMISSIONS.items() if all(principal.can(p) for p in perms)]


def _check_profile(profile: Any) -> str | None:
    if profile in (None, ""):
        return None
    if not isinstance(profile, str) or not PROFILE_RE.match(profile):
        raise ValidationFailed("import.bad_profile")
    return profile


async def _profile_mapping(
    session: AsyncSession, tenant_id: UUID, entity: str, profile: str, headers: list[str]
) -> dict[str, str] | None:
    """Shu profil bilan oxirgi bajarilgan importning moslashtirishi (fayldagi ustunlar bo'yicha)."""
    previous = await session.scalar(
        select(ImportJob)
        .where(
            ImportJob.tenant_id == tenant_id,
            ImportJob.entity == entity,
            ImportJob.status == "done",
            ImportJob.deleted_at.is_(None),
            ImportJob.options["profile"].astext == profile,
        )
        .order_by(ImportJob.finished_at.desc().nulls_last(), ImportJob.id.desc())
        .limit(1)
    )
    if previous is None:
        return None
    present = set(headers)
    return {h: f for h, f in (previous.mapping or {}).items() if h in present and f}


async def list_profiles(
    session: AsyncSession, principal: Principal, entity: str
) -> list[dict[str, Any]]:
    """Tenantda saqlangan moslashtirish profillari (nomi, oxirgi ishlatilgan vaqt)."""
    _require(principal, entity)
    name = ImportJob.options["profile"].astext
    rows = await session.execute(
        select(name, func.max(ImportJob.finished_at))
        .where(
            ImportJob.tenant_id == principal.tenant_id,
            ImportJob.entity == entity,
            ImportJob.status == "done",
            ImportJob.deleted_at.is_(None),
            name.is_not(None),
        )
        .group_by(name)
        .order_by(func.max(ImportJob.finished_at).desc())
    )
    return [{"profile": p, "last_used_at": at} for p, at in rows.all() if p]


async def create_job(
    session: AsyncSession,
    principal: Principal,
    *,
    entity: str,
    filename: str,
    content: bytes,
    profile: str | None = None,
) -> ImportJob:
    _require(principal, entity)
    profile = _check_profile(profile)
    headers, rows = parse_file(filename, content)
    mapping = suggest_mapping(entity, headers)
    if profile:
        saved = await _profile_mapping(session, principal.tenant_id, entity, profile, headers)
        if saved:
            mapping = saved
    job = ImportJob(
        tenant_id=principal.tenant_id,
        entity=entity,
        filename=filename[:200],
        headers=headers,
        rows=rows,
        mapping=mapping,
        options={"profile": profile} if profile else {},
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
        new={"entity": entity, "filename": job.filename, "rows": len(rows), "profile": profile},
    )
    return job


async def get_job(session: AsyncSession, principal: Principal, job_id: UUID) -> ImportJob:
    if not can_upload(principal):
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
    _require(principal, job.entity)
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


_TRUE = {"1", "true", "yes", "ha", "да", "+"}
_FALSE = {"0", "false", "no", "yo'q", "нет", "-"}


async def _typed_attributes(
    session: AsyncSession, tenant_id: UUID, values: dict[str, str]
) -> dict[str, Any]:
    """Fayldagi matn → maydon turi: son ("1,8" → 1.8), ha/yo'q, ro'yxat ("a, b").

    O'girib bo'lmasa qiymat matnligicha qoladi — tekshiruv qatorni aniq xato bilan rad etadi.
    """
    from platform_core.models.crm import CustomFieldDefinition

    if not values:
        return {}
    kinds = dict(
        (
            await session.execute(
                select(CustomFieldDefinition.key, CustomFieldDefinition.field_type).where(
                    CustomFieldDefinition.tenant_id == tenant_id,
                    CustomFieldDefinition.entity == "product",
                    CustomFieldDefinition.key.in_(list(values)),
                    CustomFieldDefinition.deleted_at.is_(None),
                )
            )
        ).all()
    )
    typed: dict[str, Any] = {}
    for key, raw in values.items():
        kind = kinds.get(key)
        value: Any = raw
        if kind == "number":
            try:
                number = to_decimal(raw)
            except ValueError:
                pass
            else:
                value = int(number) if number == number.to_integral_value() else float(number)
        elif kind == "bool" and raw.strip().lower() in _TRUE | _FALSE:
            value = raw.strip().lower() in _TRUE
        elif kind == "multiselect":
            value = [part.strip() for part in re.split(r"[,;]", raw) if part.strip()]
        typed[key] = value
    return typed


async def _import_product(
    session: AsyncSession, principal: Principal, row: Row, options: dict[str, Any]
) -> str:
    # Artikul ixtiyoriy: bo'lmasa mahsulot nomi bo'yicha topiladi, yangisiga artikul avtomatik
    sku = row.get("sku", "")
    name = {lang: row[f"name_{lang}"] for lang in ("uz", "ru", "en") if row.get(f"name_{lang}")}
    if not name:
        raise ValidationFailed("import.name_required")
    unit = (row.get("unit") or options.get("default_unit") or "").lower()
    attributes = await _typed_attributes(
        session,
        principal.tenant_id,
        {
            key.removeprefix("attr:"): value
            for key, value in row.items()
            if key.startswith("attr:") and value
        },
    )
    data: dict[str, Any] = {
        "sku": sku or None,
        "name": name,
        "category": (row.get("category") or "").lower().replace(" ", "_") or None,
        "unit_code": unit,
        "attributes": attributes,
    }
    if sku:
        existing = await catalog.find_product_by_sku(session, principal.tenant_id, sku)
    else:
        existing = await _product_by_name(session, principal, name.values())
    if existing is not None:
        if not options.get("update_existing"):
            return "skipped"
        data.pop("sku", None)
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
    product = await _product(session, principal, row)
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


# --- Qiymatlarni o'qish (Excel / 1C / bank formatlari) ---

_DATE_FORMATS = ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%y")


def parse_date(value: str | None) -> date:
    """`2026-12-01`, `01.12.2026`, Excel sanasi (`2026-12-01 00:00:00`) → sana."""
    text = (value or "").strip()
    if not text:
        raise ValidationFailed("import.date_required")
    head = text.split(" ")[0].split("T")[0]
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(head, fmt).date()
        except ValueError:
            continue
    raise ValidationFailed("import.bad_date", details={"value": text[:40]})


def parse_amount(value: str | None) -> Decimal:
    """Bank/1C summasi: `1 234 567,89`, `1,234.50`, `-500` → Decimal (float ishlatilmaydi)."""
    text = re.sub(r"[\s  ']", "", value or "")
    if not text:
        raise ValidationFailed("import.amount_required")
    if "," in text and "." in text:
        thousands = "." if text.rfind(",") > text.rfind(".") else ","
        text = text.replace(thousands, "").replace(",", ".")
    else:
        text = text.replace(",", ".")
    try:
        amount = Decimal(text)
    except InvalidOperation as exc:
        raise ValidationFailed("import.bad_amount", details={"value": (value or "")[:40]}) from exc
    if not amount.is_finite():
        raise ValidationFailed("import.bad_amount", details={"value": (value or "")[:40]})
    return amount


def _count(value: str | None) -> int:
    if not (value or "").strip():
        return 0
    amount = parse_amount(value)
    if amount < 0:
        raise ValidationFailed("import.bad_amount", details={"value": str(value)[:40]})
    return int(amount)


def _once_in_file(options: dict[str, Any], key: tuple[Any, ...]) -> None:
    seen: set[tuple[Any, ...]] = options["seen_keys"]
    if key in seen:
        raise Conflict("import.duplicate_in_file")
    seen.add(key)


async def _product_by_name(
    session: AsyncSession, principal: Principal, names: Iterable[str]
) -> Any:
    """Nomi aynan mos (istalgan tilda) bitta mahsulot; topilmasa None, bir nechta bo'lsa — xato."""
    for name in names:
        found = await catalog.find_products_by_name(session, principal.tenant_id, name)
        if len(found) > 1:
            raise ValidationFailed("import.ambiguous_product", details={"name": name[:100]})
        if found:
            return found[0]
    return None


async def _product(session: AsyncSession, principal: Principal, row: Row) -> Any:
    """Narx/qoldiq/tannarx qatoridagi mahsulot: artikul bo'yicha, bo'lmasa — nomi bo'yicha."""
    sku = row.get("sku", "")
    if sku:
        product = await catalog.find_product_by_sku(session, principal.tenant_id, sku)
    else:
        name = row.get("name", "")
        if not name:
            raise ValidationFailed("import.sku_required")
        product = await _product_by_name(session, principal, [name])
    if product is None:
        raise ValidationFailed("import.unknown_sku")
    return product


async def _import_stock(
    session: AsyncSession, principal: Principal, row: Row, options: dict[str, Any]
) -> str:
    """Qoldiq: SKU + partiya bo'yicha. Mavjud partiya — qoldig'i yangilanadi (1C kunlik)."""
    product = await _product(session, principal, row)
    batch_code = (row.get("batch_code") or str(options.get("default_batch") or "") or "main")[:100]
    _once_in_file(options, (product.id, batch_code))
    quantity = parse_amount(row.get("quantity"))
    if quantity < 0:
        raise ValidationFailed("import.bad_amount", details={"value": row.get("quantity", "")})
    data = warehouse.STOCK.create_schema.model_validate(
        {
            "product_id": product.id,
            "batch_code": batch_code,
            "location": row.get("location") or None,
            "grade": row.get("grade") or None,
            "quantity": quantity,
            "unit_code": (row.get("unit") or product.unit_code).lower(),
            "received_on": parse_date(row["received_on"]) if row.get("received_on") else None,
            "note": row.get("note") or None,
        }
    ).model_dump(exclude={"photo_keys", "cost_price"})
    existing = await session.scalar(
        select(StockBatch).where(
            StockBatch.tenant_id == principal.tenant_id,
            StockBatch.product_id == product.id,
            StockBatch.batch_code == batch_code,
            StockBatch.deleted_at.is_(None),
        )
    )
    if existing is not None:
        if not options.get("update_existing"):
            return "skipped"
        changes = {
            k: v
            for k, v in data.items()
            if k not in ("product_id", "batch_code") and v is not None and getattr(existing, k) != v
        }
        if not changes:
            return "skipped"
        await resources.update_item(
            session, principal, warehouse.STOCK, existing.id, changes, obj=existing
        )
        return "updated"
    await resources.create_item(
        session,
        principal,
        warehouse.STOCK,
        {k: v for k, v in data.items() if v is not None},
        audit_action="stock_batch.imported",
    )
    return "created"


async def _import_cost(
    session: AsyncSession, principal: Principal, row: Row, options: dict[str, Any]
) -> str:
    """Tannarx tarixi: (SKU, valyuta, sana) bo'yicha bitta yozuv; yangi sana — tarixga qo'shiladi."""
    product = await _product(session, principal, row)
    currency = str(
        row.get("currency") or options.get("currency") or options["base_currency"]
    ).upper()
    if row.get("valid_from"):
        valid_from = parse_date(row["valid_from"])
    elif options.get("valid_from"):
        valid_from = parse_date(str(options["valid_from"]))
    else:
        valid_from = options["today"]
    _once_in_file(options, (product.id, currency, valid_from))
    data = catalog.PRODUCT_COSTS.create_schema.model_validate(
        {
            "product_id": product.id,
            "cost_price": parse_amount(row.get("cost_price")),
            "currency": currency,
            "valid_from": valid_from,
            "source": options.get("profile") or "import",
            "batch_ref": row.get("batch_ref") or None,
        }
    ).model_dump()
    existing = await session.scalar(
        select(ProductCost).where(
            ProductCost.tenant_id == principal.tenant_id,
            ProductCost.product_id == product.id,
            ProductCost.currency == currency,
            ProductCost.valid_from == valid_from,
            ProductCost.deleted_at.is_(None),
        )
    )
    if existing is not None:
        if existing.cost_price == data["cost_price"] or not options.get("update_existing"):
            return "skipped"
        await resources.update_item(
            session,
            principal,
            catalog.PRODUCT_COSTS,
            existing.id,
            {"cost_price": data["cost_price"], "batch_ref": data["batch_ref"]},
            obj=existing,
        )
        return "updated"
    await resources.create_item(
        session,
        principal,
        catalog.PRODUCT_COSTS,
        {k: v for k, v in data.items() if v is not None},
        audit_action="product_cost.imported",
    )
    return "created"


async def _import_bank(
    session: AsyncSession, principal: Principal, row: Row, options: dict[str, Any]
) -> str:
    """Bank ko'chirmasi qatori → to'lov. Bank hujjat raqami bo'yicha idempotent (qayta yuklansa
    takrorlanmaydi). Invoys/bitimga taqsimlashni buxgalter tasdiqlaydi (`bank_matches`)."""
    reference = (row.get("reference") or "").strip()[:120]
    if not reference:
        raise ValidationFailed("import.reference_required")
    _once_in_file(options, ("bank", reference))
    if row.get("credit") or row.get("debit"):
        credit = parse_amount(row["credit"]) if row.get("credit") else Decimal(0)
        debit = parse_amount(row["debit"]) if row.get("debit") else Decimal(0)
        signed = abs(credit) if credit else -abs(debit)
    else:
        signed = parse_amount(row.get("amount"))
    if q2(signed) == 0:
        raise ValidationFailed("import.bad_amount", details={"value": "0"})
    day = parse_date(row.get("date"))
    existing = await session.scalar(
        select(Payment.id).where(
            Payment.tenant_id == principal.tenant_id,
            Payment.provider == BANK_PROVIDER,
            Payment.external_id == reference,
        )
    )
    if existing is not None:
        return "skipped"
    company_id = None
    if row.get("inn"):
        company_id = await session.scalar(
            select(Company.id).where(
                Company.tenant_id == principal.tenant_id,
                Company.inn == row["inn"].strip(),
                Company.deleted_at.is_(None),
            )
        )
    note = " · ".join(
        x for x in ((row.get("payer") or "").strip(), (row.get("purpose") or "").strip()) if x
    )
    currency = str(
        row.get("currency") or options.get("currency") or options["base_currency"]
    ).upper()
    data = PaymentIn.model_validate(
        {
            "direction": "in" if signed > 0 else "out",
            "method": "bank",
            "amount": q2(abs(signed)),
            "currency": currency,
            "company_id": company_id,
            # Tenant zonasida kun o'rtasi: UTC'ga o'tganda sana boshqa kunga siljimaydi.
            "received_at": datetime.combine(day, time(12), ZoneInfo(options["timezone"])),
            "note": note[:2000] or None,
        }
    ).model_dump()
    await finance.record_payment(
        session,
        tenant_id=principal.tenant_id,
        data=data,
        actor=principal,
        provider=BANK_PROVIDER,
        external_id=reference,
    )
    return "created"


_SOCIAL_METRICS = (
    "followers",
    "reach",
    "impressions",
    "engagement",
    "profile_visits",
    "messages",
    "website_clicks",
)


async def _import_social(
    session: AsyncSession, principal: Principal, row: Row, options: dict[str, Any]
) -> str:
    """LinkedIn sahifa statistikasi: (platforma, sahifa, kun) bo'yicha bitta qator."""
    platform = str(options.get("platform") or "linkedin")
    if platform not in _SOCIAL_PLATFORMS:
        raise ValidationFailed("import.bad_platform")
    account_ref = (row.get("account_ref") or str(options.get("account_ref") or "")).strip()[:200]
    if not account_ref:
        raise ValidationFailed("import.account_required")
    day = parse_date(row.get("day"))
    _once_in_file(options, (platform, account_ref, day))
    metrics = {k: _count(row.get(k)) for k in _SOCIAL_METRICS if k in row}
    data = ads.SOCIAL_STATS.create_schema.model_validate(
        {"platform": platform, "account_ref": account_ref, "day": day, **metrics}
    ).model_dump()
    existing = await session.scalar(
        select(SocialStatsDaily).where(
            SocialStatsDaily.tenant_id == principal.tenant_id,
            SocialStatsDaily.platform == platform,
            SocialStatsDaily.account_ref == account_ref,
            SocialStatsDaily.day == day,
            SocialStatsDaily.deleted_at.is_(None),
        )
    )
    if existing is not None:
        changes = {k: v for k, v in metrics.items() if getattr(existing, k) != v}
        if not changes or not options.get("update_existing"):
            return "skipped"
        await resources.update_item(
            session, principal, ads.SOCIAL_STATS, existing.id, changes, obj=existing
        )
        return "updated"
    await resources.create_item(
        session, principal, ads.SOCIAL_STATS, data, audit_action="social_stats.imported"
    )
    return "created"


_HANDLERS: dict[str, RowHandler] = {
    "contacts": _import_contact,
    "companies": _import_company,
    "products": _import_product,
    "prices": _import_price,
    "stock": _import_stock,
    "costs": _import_cost,
    "bank": _import_bank,
    "social": _import_social,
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
    tenant = await session.get(Tenant, principal.tenant_id)
    tz_name = tenant.timezone if tenant else DEFAULT_TIMEZONE
    profile = _check_profile(options.get("profile") or (job.options or {}).get("profile"))
    run_options = {
        **options,
        "profile": profile,
        "country_code": str(
            await settings.get_value(session, principal.tenant_id, "phone_country_code")
        ),
        "seen_phones": set(),
        "seen_keys": set(),
        "base_currency": tenant.base_currency if tenant else "USD",
        "timezone": tz_name,
        "today": tenant_today(tz_name),
    }
    dry_run = bool(options.get("dry_run"))
    counts = {"created": 0, "updated": 0, "skipped": 0}
    errors: list[dict[str, Any]] = []
    handler = _HANDLERS[job.entity]
    # Sinov rejimi: barcha qatorlar bitta tashqi savepoint ichida bajariladi va bekor qilinadi.
    outer = await session.begin_nested() if dry_run else None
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
    if outer is not None:
        await outer.rollback()
        await session.refresh(job)
        job.mapping = mapping
        job.created_count = counts["created"]
        job.updated_count = counts["updated"]
        job.skipped_count = counts["skipped"]
        job.errors = errors
        job.options = {**(job.options or {}), "dry_run": True}
        await session.flush()
        return job
    job.mapping = mapping
    kept = {k: v for k, v in options.items() if isinstance(v, str | bool | int) and k != "dry_run"}
    job.options = {**kept, **({"profile": profile} if profile else {})}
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
        new={"entity": job.entity, **counts, "errors": len(errors), "profile": profile},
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
        "options": job.options or {},
        "fields": list(FIELDS[job.entity]),
        "total_rows": job.total_rows,
        "created_count": job.created_count,
        "updated_count": job.updated_count,
        "skipped_count": job.skipped_count,
        "errors": job.errors,
        "created_at": job.created_at,
        "finished_at": job.finished_at,
    }


# --- Bank ko'chirmasi: taqsimlash takliflari (buxgalter tasdiqlaydi) ---


def _candidate(
    kind: str,
    obj_id: UUID,
    deal_id: UUID | None,
    label: str,
    outstanding: Decimal,
    currency: str,
    reasons: list[str],
) -> dict[str, Any]:
    return {
        "kind": kind,
        "id": obj_id,
        "deal_id": deal_id,
        "label": label,
        "outstanding": str(q2(outstanding)),
        "currency": currency,
        "reasons": reasons,
        # Hujjat raqami summadan kuchliroq dalil.
        "score": len(reasons) + (1 if "reference" in reasons else 0),
    }


async def bank_matches(
    session: AsyncSession, principal: Principal, *, limit: int = 100
) -> list[dict[str, Any]]:
    """Taqsimlanmagan bank kirimlari va mos invoys/bitimlar (summa, hujjat raqami, INN).

    Avtomatik taqsimlanmaydi: buxgalter tanlab `POST /payments/{id}/allocate` bilan tasdiqlaydi."""
    if not principal.can("finance.manage"):
        raise PermissionDenied()
    allocated = (
        select(func.coalesce(func.sum(PaymentAllocation.amount), 0))
        .where(
            PaymentAllocation.tenant_id == Payment.tenant_id,
            PaymentAllocation.payment_id == Payment.id,
            PaymentAllocation.deleted_at.is_(None),
        )
        .correlate(Payment)
        .scalar_subquery()
    )
    payments = (
        await session.execute(
            select(Payment, allocated)
            .where(
                Payment.tenant_id == principal.tenant_id,
                Payment.provider == BANK_PROVIDER,
                Payment.direction == "in",
                Payment.status == "completed",
                Payment.deleted_at.is_(None),
                Payment.amount > allocated,
            )
            .order_by(Payment.received_at.desc(), Payment.id.desc())
            .limit(limit)
        )
    ).all()
    result: list[dict[str, Any]] = []
    for payment, used in payments:
        remaining = q2(payment.amount - Decimal(used or 0))
        note = (payment.note or "").lower()
        by_company = [payment.company_id] if payment.company_id else []
        candidates: list[dict[str, Any]] = []
        invoices = (
            await session.scalars(
                select(Invoice).where(
                    Invoice.tenant_id == principal.tenant_id,
                    Invoice.status.in_(("issued", "partially_paid")),
                    Invoice.currency == payment.currency,
                    Invoice.deleted_at.is_(None),
                    or_(
                        Invoice.amount - Invoice.paid_amount == remaining,
                        Invoice.company_id.in_(by_company),
                        func.strpos(func.lower(payment.note or ""), func.lower(Invoice.number)) > 0,
                    ),
                )
            )
        ).all()
        for invoice in invoices:
            outstanding = invoice.amount - invoice.paid_amount
            reasons = [
                reason
                for reason, ok in (
                    ("amount", q2(outstanding) == remaining),
                    ("reference", bool(invoice.number) and invoice.number.lower() in note),
                    ("company", bool(by_company) and invoice.company_id == payment.company_id),
                )
                if ok
            ]
            candidates.append(
                _candidate(
                    "invoice",
                    invoice.id,
                    invoice.deal_id,
                    invoice.number,
                    outstanding,
                    invoice.currency,
                    reasons,
                )
            )
        invoiced = {c["deal_id"] for c in candidates if c["deal_id"]}
        deals_rows = (
            await session.scalars(
                select(Deal).where(
                    Deal.tenant_id == principal.tenant_id,
                    Deal.stage_kind == "won",
                    Deal.currency == payment.currency,
                    Deal.deleted_at.is_(None),
                    Deal.amount > Deal.paid_amount,
                    or_(
                        Deal.amount - Deal.paid_amount == remaining,
                        Deal.company_id.in_(by_company),
                    ),
                )
            )
        ).all()
        for deal in deals_rows:
            if deal.id in invoiced:
                continue
            outstanding = deal.amount - deal.paid_amount
            reasons = [
                reason
                for reason, ok in (
                    ("amount", q2(outstanding) == remaining),
                    ("company", bool(by_company) and deal.company_id == payment.company_id),
                )
                if ok
            ]
            candidates.append(
                _candidate(
                    "deal", deal.id, deal.id, deal.title, outstanding, deal.currency, reasons
                )
            )
        candidates.sort(key=lambda c: -int(c["score"]))
        result.append(
            {
                "payment_id": payment.id,
                "reference": payment.external_id,
                "received_at": payment.received_at,
                "amount": str(payment.amount),
                "unallocated": str(remaining),
                "currency": payment.currency,
                "note": payment.note,
                "company_id": payment.company_id,
                "candidates": candidates[:5],
            }
        )
    return result


__all__ = [
    "Contact",
    "bank_matches",
    "commit",
    "create_job",
    "get_job",
    "job_out",
    "list_profiles",
    "parse_amount",
    "parse_date",
    "parse_file",
    "suggest_mapping",
]
