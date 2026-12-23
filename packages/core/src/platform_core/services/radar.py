"""Imkoniyatlar radari (CLAUDE.md 7.14): tenderlar, ko'rgazmalar, raqobatchilar narxi.

Oddiy filtrdan farqi (majburiy):
- tenderdan shartnomagacha zanjir: "Qatnashamiz" → bitim (tender voronkasi), mas'ul, hujjatlar
  ro'yxati, ariza topshirildi, natija (yutdi/yutqazdi + sabab);
- smeta va ombor bilan solishtirish: lot hajmi → mahsulot, narx, tannarx, qoldiq, taxminiy foyda;
- IKPU + kalit so'z + hudud + summa bo'yicha saralash, mos kelish bahosi (1–10);
- g'oliblar arxividan raqobatchilar tahlili; g'olib pudratchilar → "imkoniyat".
"""

from __future__ import annotations

import re
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict, NotFound, PermissionDenied, ValidationFailed
from platform_core.i18n import localized
from platform_core.models import OutboxEvent, Tenant
from platform_core.models.crm import Contact, Product
from platform_core.models.finance import StockBatch
from platform_core.models.radar import (
    CompetitorPrice,
    Event,
    Opportunity,
    Tender,
    TenderAward,
    TenderFilter,
    TenderSource,
)
from platform_core.money import ZERO, q2
from platform_core.rbac import Principal
from platform_core.schemas.radar import (
    AwardItem,
    CompetitorPriceIn,
    EventIn,
    OpportunityIn,
    TenderFilterIn,
    TenderIn,
    TenderItem,
    TenderSourceIn,
)
from platform_core.services import (
    assignment,
    audit,
    catalog,
    contacts,
    deals,
    notifications,
    outbox,
    settings,
    staff_bot,
    tasks,
    template_data,
)
from platform_core.timeutil import local_date, tenant_timezone, tenant_today, tenant_today_for

SOURCES = resources.register(
    resources.ResourceSpec(
        key="tender-sources",
        object_type="tender_source",
        model=TenderSource,
        fields=TenderSourceIn,
        read="radar.read",
        manage="radar.manage",
        tag="radar",
        reference=True,
        filters=("active",),
        readonly={
            "last_run_at": datetime,
            "last_success_at": datetime,
            "last_error": str,
            "error_count": int,
        },
        immutable=("code",),
    )
)
FILTERS = resources.register(
    resources.ResourceSpec(
        key="tender-filters",
        object_type="tender_filter",
        model=TenderFilter,
        fields=TenderFilterIn,
        read="radar.read",
        manage="radar.manage",
        tag="radar",
        reference=True,
        filters=("active",),
    )
)
TENDERS = resources.register(
    resources.ResourceSpec(
        key="tenders",
        object_type="tender",
        model=Tender,
        fields=TenderIn,
        read="radar.read",
        manage="radar.manage",
        tag="radar",
        reference=True,
        search=("title", "customer_name", "description", "lot_number"),
        filters=("status", "source_code", "region", "owner_id", "score", "ikpu_codes"),
        ranges=("deadline_at", "published_at", "amount", "score"),
        readonly={
            "lot_number": str,
            "status": str,
            "score": int,
            "matched_filters": list[str],
            "summary": dict[str, Any],
            "estimate": dict[str, Any],
            "checklist": list[dict[str, Any]],
            "deal_id": UUID,
            "owner_id": UUID,
            "decided_by": UUID,
            "decided_at": datetime,
            "result_reason": str,
            "our_price": Decimal,
        },
        immutable=("source_code", "external_id"),
    )
)
AWARDS = resources.register(
    resources.ResourceSpec(
        key="tender-awards",
        object_type="tender_award",
        model=TenderAward,
        fields=type("AwardFields", (AwardItem,), {}),
        read="radar.read",
        manage="radar.manage",
        tag="radar",
        reference=True,
        search=("title", "winner_name", "winner_inn", "lot_number"),
        filters=("source_code", "winner_inn", "region", "we_participated", "matched"),
        ranges=("awarded_at",),
        readonly={"source_code": str, "matched": bool},
        creatable=False,
        updatable=False,
        deletable=False,
    )
)
OPPORTUNITIES = resources.register(
    resources.ResourceSpec(
        key="opportunities",
        object_type="opportunity",
        model=Opportunity,
        fields=OpportunityIn,
        read="radar.read",
        manage="radar.manage",
        tag="radar",
        reference=True,
        search=("title", "company_name", "inn"),
        filters=("kind", "status", "region"),
    )
)


async def _event_source(
    session: AsyncSession, principal: Principal, item: Event, changes: dict[str, Any], created: bool
) -> None:
    if created and item.source_id is None:
        from platform_core.models.crm import LeadSource

        source = LeadSource(
            tenant_id=item.tenant_id,
            code=f"event-{str(item.id)[-12:]}",
            name=item.name[:120],
            kind="event",
            channel="exhibition",
            market="export" if (item.country or "UZ") != "UZ" else "domestic",
        )
        session.add(source)
        await session.flush()
        item.source_id = source.id
        await session.flush()


EVENTS = resources.register(
    resources.ResourceSpec(
        key="events",
        object_type="event",
        model=Event,
        fields=EventIn,
        read="radar.read",
        manage="radar.manage",
        tag="radar",
        reference=True,
        search=("name", "city"),
        filters=("status", "country"),
        ranges=("starts_on",),
        readonly={"source_id": UUID},
        after_save=_event_source,
    )
)
COMPETITOR_PRICES = resources.register(
    resources.ResourceSpec(
        key="competitor-prices",
        object_type="competitor_price",
        model=CompetitorPrice,
        fields=CompetitorPriceIn,
        read="radar.read",
        manage="radar.manage",
        tag="radar",
        reference=True,
        search=("competitor", "product_ref"),
        filters=("competitor", "product_id", "currency"),
        ranges=("observed_on",),
    )
)

_WORD = re.compile(r"\w+", re.UNICODE)
_QTY = re.compile(r"(\d[\d\s.,]*)\s*(m2|м2|m²|м²|kv\.?\s*m|кв\.?\s*м)", re.IGNORECASE)


Lot = TenderItem | Tender | AwardItem | TenderAward


def _text(item: Lot) -> str:
    parts = (
        item.title,
        getattr(item, "description", None) or "",
        getattr(item, "quantity_text", None) or "",
    )
    return " ".join(p for p in parts if p).lower()


def match_filter(item: Lot, rule: TenderFilter) -> tuple[bool, int]:
    """Filtrga moslik va ball hissasi (kalit so'z, IKPU, hudud, summa)."""
    text = _text(item)
    if any(word.lower() in text for word in rule.exclude_keywords or []):
        return False, 0
    points = 0
    keyword_hits = sum(1 for word in rule.keywords or [] if word.lower() in text)
    ikpu_hits = len(set(item.ikpu_codes or []) & {c.strip() for c in rule.ikpu_codes or []}) or sum(
        1 for code in rule.ikpu_codes or [] for own in item.ikpu_codes or [] if own.startswith(code)
    )
    if not keyword_hits and not ikpu_hits:
        return False, 0
    points += min(keyword_hits, 3) + (3 if ikpu_hits else 0)
    if rule.regions:
        if item.region and any(r.lower() in item.region.lower() for r in rule.regions):
            points += 2
        else:
            return False, 0
    if item.amount is not None:
        if rule.min_amount is not None and item.amount < rule.min_amount:
            return False, 0
        if rule.max_amount is not None and item.amount > rule.max_amount:
            return False, 0
        points += 1
    return True, points


def parse_quantity(text: str | None) -> Decimal | None:
    if not text:
        return None
    found = _QTY.search(text)
    if not found:
        return None
    raw = found.group(1).replace(" ", "").replace(",", ".")
    try:
        return Decimal(raw)
    except InvalidOperation:
        return None


async def estimate(
    session: AsyncSession, tenant: Tenant, item: TenderItem | Tender
) -> dict[str, Any]:
    """Smeta: lotdagi mahsulot → katalog, narx, tannarx, ombor qoldig'i, taxminiy foyda."""
    words = set(_WORD.findall(_text(item)))
    products = (
        await session.scalars(
            select(Product).where(
                Product.tenant_id == tenant.id,
                Product.active.is_(True),
                Product.deleted_at.is_(None),
            )
        )
    ).all()
    best: tuple[int, Product] | None = None
    for product in products:
        name_words = set(_WORD.findall(" ".join(product.name.values()).lower())) | {
            product.sku.lower()
        }
        hits = len(words & name_words)
        if hits and (best is None or hits > best[0]):
            best = (hits, product)
    quantity = (
        parse_quantity(item.quantity_text)
        or parse_quantity(item.description)
        or parse_quantity(item.title)
    )
    if best is None:
        return {"product_id": None, "quantity": str(quantity) if quantity else None}
    product = best[1]
    price = await catalog.price_for(session, tenant.id, product.id, tenant.base_currency)
    cost = await catalog.latest_cost(
        session, tenant.id, product.id, tenant.base_currency, today=tenant_today(tenant.timezone)
    )
    stock = await session.scalar(
        select(func.coalesce(func.sum(StockBatch.quantity - StockBatch.reserved), 0)).where(
            StockBatch.tenant_id == tenant.id,
            StockBatch.product_id == product.id,
            StockBatch.deleted_at.is_(None),
        )
    )
    result: dict[str, Any] = {
        "product_id": str(product.id),
        "product": localized(product.name),
        "quantity": str(quantity) if quantity else None,
        "unit_price": str(price.amount) if price else None,
        "available_stock": str(Decimal(stock or 0)),
        "currency": tenant.base_currency,
    }
    if quantity and price:
        total = q2(quantity * price.amount)
        result["our_total"] = str(total)
        if cost is not None:
            result["profit_estimate"] = str(q2(total - quantity * cost))
        result["stock_enough"] = Decimal(stock or 0) >= quantity
    return result


def score_tender(points: int, item: TenderItem | Tender, estimate_data: dict[str, Any]) -> int:
    """Mos kelish bahosi 1–10 (AI baho 9-qadamda shu qiymatni aniqlashtiradi)."""
    score = min(points, 7)
    if estimate_data.get("product_id"):
        score += 1
    if estimate_data.get("stock_enough"):
        score += 1
    if item.deadline_at and item.deadline_at - datetime.now(UTC) > timedelta(days=3):
        score += 1
    return max(1, min(score, 10))


async def ingest(
    session: AsyncSession, tenant_id: UUID, source_code: str, items: list[TenderItem]
) -> int:
    """Yig'uvchi natijasi: yangi lotlar filtrdan o'tadi, mos kelganlar baho va smeta bilan."""
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        return 0
    rules = (
        await session.scalars(
            select(TenderFilter).where(
                TenderFilter.tenant_id == tenant_id,
                TenderFilter.active.is_(True),
                TenderFilter.deleted_at.is_(None),
            )
        )
    ).all()
    matched = 0
    now = datetime.now(UTC)
    for item in items:
        # Muddati o'tib bo'lgan lot (eski xarid rejasi, yopilgan auksion) imkoniyat emas
        if item.deadline_at is not None and item.deadline_at < now:
            continue
        exists = await session.scalar(
            select(Tender.id).where(
                Tender.tenant_id == tenant_id,
                Tender.source_code == source_code,
                Tender.external_id == item.external_id,
            )
        )
        if exists is not None:
            continue
        hits = [(rule, pts) for rule in rules for ok, pts in [match_filter(item, rule)] if ok]
        if not hits:
            continue
        points = max(pts for _, pts in hits)
        estimate_data = await estimate(session, tenant, item)
        score = score_tender(points, item, estimate_data)
        tender = Tender(
            tenant_id=tenant_id,
            source_code=source_code,
            **item.model_dump(),
            score=score,
            matched_filters=[rule.name for rule, _ in hits],
            estimate=estimate_data,
            summary={
                "need": item.title[:300],
                "volume": item.quantity_text or estimate_data.get("quantity"),
                "deadline_days": (item.deadline_at - datetime.now(UTC)).days
                if item.deadline_at
                else None,
                "profit_estimate": estimate_data.get("profit_estimate"),
                "score": score,
            },
        )
        session.add(tender)
        await session.flush()
        matched += 1
        # Xabar shu yerda emas: avval AI bahosi (worker, `tender.matched`), keyin `announce`
        # yakuniy baho chegaradan past bo'lmasa xabar beradi.
        await outbox.emit(
            session,
            tenant_id=tenant_id,
            event_type="tender.matched",
            payload={"id": str(tender.id), "score": score},
        )
    return matched


async def min_score(session: AsyncSession, tenant_id: UUID) -> int:
    """Xabar beriladigan eng past baho (`tender_min_score`, 1–10)."""
    raw = await settings.get_value(session, tenant_id, "tender_min_score")
    try:
        return max(1, min(int(raw), 10))
    except (TypeError, ValueError):
        return int(settings.DEFAULTS["tender_min_score"])


async def announce(session: AsyncSession, tender: Tender) -> bool:
    """Yangi lot haqida xabar (panel + Telegram kartochkasi) — yakuniy baho ma'lum bo'lgach.

    Baho `tender_min_score` dan past bo'lsa xabar yo'q (lot ro'yxatda qoladi). Bir marta:
    hodisa qayta ishlansa ham takror xabar ketmaydi (`summary.announced`).
    """
    if tender.status != "new" or (tender.summary or {}).get("announced") is not None:
        return False
    threshold = await min_score(session, tender.tenant_id)
    notify = tender.score >= threshold
    tender.summary = {**(tender.summary or {}), "announced": notify}
    await session.flush()
    if not notify:
        return False
    tz_name = await tenant_timezone(session, tender.tenant_id)
    recipients = await notifications.members_with_permission(
        session, tender.tenant_id, "radar.manage"
    )
    await notifications.notify(
        session,
        tenant_id=tender.tenant_id,
        membership_ids=recipients,
        kind="tender.new",
        title_key="notify.tender_new",
        params={
            "title": tender.title[:200],
            "amount": str(tender.amount or "—"),
            "currency": tender.currency,
            "score": tender.score,
            "deadline": local_date(tender.deadline_at, tz_name).isoformat()
            if tender.deadline_at
            else "—",
            "region": tender.region or "—",
        },
        link=f"/tenders/{tender.id}",
    )
    return True


async def load_tender(
    session: AsyncSession, principal: Principal, tender_id: UUID, *, manage: bool = False
) -> Tender:
    tender: Tender = await resources.load(
        session,
        principal,
        TENDERS,
        tender_id,
        permission="radar.manage" if manage else "radar.read",
        for_update=manage,
    )
    return tender


async def decide(
    session: AsyncSession,
    principal: Principal,
    tender_id: UUID,
    *,
    participate: bool,
    owner_id: UUID | None = None,
    note: str | None = None,
) -> Tender:
    """ "Qatnashamiz" → tender voronkasida bitim + hujjatlar ro'yxati; "O'tkazib yuboramiz" → yopiladi."""
    if not principal.can("radar.manage"):
        raise PermissionDenied()
    tender = await load_tender(session, principal, tender_id, manage=True)
    if tender.status != "new":
        raise Conflict("radar.already_decided")
    tender.decided_by = principal.membership_id
    tender.decided_at = datetime.now(UTC)
    if not participate:
        tender.status = "skipped"
        tender.result_reason = note
        await session.flush()
        await audit.record(
            session,
            tenant_id=principal.tenant_id,
            actor=principal,
            action="tender.skipped",
            object_type="tender",
            object_id=tender.id,
        )
        return tender
    owner = (
        owner_id
        or await assignment.pick_owner(session, principal.tenant_id)
        or principal.membership_id
    )
    checklist = list(await settings.get_value(session, principal.tenant_id, "tender_checklist"))
    contact = None
    if tender.customer_inn or tender.customer_name:
        from platform_core.models.crm import Company

        company = await session.scalar(
            select(Company).where(
                Company.tenant_id == principal.tenant_id,
                (Company.inn == tender.customer_inn)
                if tender.customer_inn
                else (Company.name == tender.customer_name),
                Company.deleted_at.is_(None),
            )
        )
        if company is None and tender.customer_name:
            company = Company(
                tenant_id=principal.tenant_id,
                name=tender.customer_name[:300],
                inn=tender.customer_inn,
                kind="customer",
            )
            session.add(company)
            await session.flush()
        if company is not None:
            contact = Contact(
                tenant_id=principal.tenant_id,
                full_name=company.name,
                company_id=company.id,
                owner_id=owner,
            )
            session.add(contact)
            await session.flush()
    source_id = await catalog_source(session, principal.tenant_id)
    deal = await deals.create_system_deal(
        session,
        tenant_id=principal.tenant_id,
        title=f"Tender: {tender.title}"[:300],
        contact=contact,
        source_id=source_id,
        owner_id=owner,
        pipeline_kind="tender",
        extra={"tender_id": tender.id},
    )
    tender.status = "participating"
    tender.deal_id = deal.id
    tender.owner_id = owner
    tender.checklist = [{"item": item, "done": False} for item in checklist]
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="tender.participating",
        object_type="tender",
        object_id=tender.id,
        new={"deal_id": str(deal.id), "owner_id": str(owner)},
    )
    await notifications.notify(
        session,
        tenant_id=principal.tenant_id,
        membership_ids=[owner],
        kind="tender.assigned",
        title_key="notify.tender_assigned",
        params={"title": tender.title[:200]},
        link=f"/tenders/{tender.id}",
    )
    return tender


async def catalog_source(session: AsyncSession, tenant_id: UUID) -> UUID | None:
    from platform_core.models.crm import LeadSource

    found: UUID | None = await session.scalar(
        select(LeadSource.id).where(
            LeadSource.tenant_id == tenant_id,
            LeadSource.code == "tender",
            LeadSource.deleted_at.is_(None),
        )
    )
    return found


async def check_item(
    session: AsyncSession, principal: Principal, tender_id: UUID, index: int, done: bool
) -> Tender:
    tender = await load_tender(session, principal, tender_id, manage=True)
    if index >= len(tender.checklist):
        raise ValidationFailed("radar.bad_checklist_item")
    items = [dict(i) for i in tender.checklist]
    items[index]["done"] = done
    tender.checklist = items
    await session.flush()
    return tender


async def record_result(
    session: AsyncSession,
    principal: Principal,
    tender_id: UUID,
    *,
    status: str,
    reason: str | None,
    our_price: Decimal | None,
) -> Tender:
    """Ariza topshirildi / yutdi / yutqazdi (+ sabab, bizning narx) — bitim bosqichi ham o'zgaradi."""
    tender = await load_tender(session, principal, tender_id, manage=True)
    if tender.status not in {"participating", "submitted"}:
        raise Conflict("radar.not_participating")
    if (
        status == "submitted"
        and tender.checklist
        and not all(i.get("done") for i in tender.checklist)
    ):
        raise Conflict("radar.checklist_incomplete")
    tender.status = status
    tender.result_reason = reason
    tender.our_price = our_price or tender.our_price
    if tender.deal_id is not None:
        deal = await deals.load_deal(session, principal, tender.deal_id)
        if our_price is not None and deal.amount == 0:
            deal.amount = deal.gross_amount = our_price
        code = {"submitted": "submitted", "won": "won", "lost": "lost"}[status]
        stage = await deals.stage_by_code(session, principal.tenant_id, deal.pipeline_id, code)
        if stage is not None and stage.id != deal.stage_id:
            lost_reason_id = None
            if stage.kind == "lost":
                from platform_core.models.crm import LostReason

                lost_reason_id = await session.scalar(
                    select(LostReason.id).where(
                        LostReason.tenant_id == principal.tenant_id, LostReason.code == "other"
                    )
                )
            await deals.move_stage(
                session,
                principal,
                deal.id,
                stage_id=stage.id,
                lost_reason_id=lost_reason_id,
                lost_note=reason,
            )
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action=f"tender.{status}",
        object_type="tender",
        object_id=tender.id,
        new={"reason": reason or "", "our_price": str(our_price or "")},
    )
    return tender


async def reminders(session: AsyncSession, tenant_id: UUID) -> int:
    """Muddatdan 3 va 1 kun oldin eslatma; muddati o'tgan yangi lotlar — "expired"."""
    days = [int(d) for d in await settings.get_value(session, tenant_id, "tender_reminder_days")]
    now = datetime.now(UTC)
    # Kunlar farqi tenant zonasidagi kalendar kunlari bo'yicha (UTC kuni emas).
    tz_name = await tenant_timezone(session, tenant_id)
    today = tenant_today(tz_name, now=now)
    sent = 0
    expired = (
        await session.scalars(
            select(Tender).where(
                Tender.tenant_id == tenant_id, Tender.status == "new", Tender.deadline_at < now
            )
        )
    ).all()
    for tender in expired:
        tender.status = "expired"
    active = (
        await session.scalars(
            select(Tender).where(
                Tender.tenant_id == tenant_id,
                Tender.status == "participating",
                Tender.deadline_at.is_not(None),
                Tender.deadline_at > now,
            )
        )
    ).all()
    for tender in active:
        assert tender.deadline_at is not None  # noqa: S101
        left = (local_date(tender.deadline_at, tz_name) - today).days
        if left not in days:
            continue
        created = await tasks.create_auto_task(
            session,
            tenant_id=tenant_id,
            title=f"Tender muddati {left} kun qoldi: {tender.title[:200]}",
            assignee_id=tender.owner_id,
            due_at=tender.deadline_at - timedelta(hours=12),
            kind="tender",
            priority="high",
            deal_id=tender.deal_id,
            related_type="tender",
            related_id=tender.id,
            dedupe_key=f"tender:{tender.id}:{left}",
        )
        sent += 1 if created else 0
    await session.flush()
    return sent


async def ingest_awards(
    session: AsyncSession, tenant_id: UUID, source_code: str, items: list[AwardItem]
) -> int:
    """G'oliblar arxivi → raqobatchilar tahlili; g'olib pudratchilar → imkoniyat (potentsial mijoz).

    Arxivga hamma natija yoziladi, lekin raqobatchilar va imkoniyatlarga faqat tenant tender
    filtrlariga mos lotlar (yoki bizning ro'yxatdagi lot) kiradi (`matched`). Aks holda nasos,
    IT, geodeziya lotlari g'oliblari "raqobatchi" bo'lib qoladi.
    """
    rules = await _active_rules(session, tenant_id)
    added = 0
    for item in items:
        ours = await session.scalar(
            select(Tender).where(
                Tender.tenant_id == tenant_id,
                Tender.source_code == source_code,
                Tender.external_id == item.tender_external_id,
            )
        )
        relevant = ours is not None or award_matches(item, rules)
        statement = (
            insert(TenderAward)
            .values(
                tenant_id=tenant_id,
                source_code=source_code,
                matched=relevant,
                **item.model_dump(),
            )
            .on_conflict_do_nothing()
            .returning(TenderAward.id)
        )
        if (await session.execute(statement)).scalar_one_or_none() is None:
            continue
        added += 1
        if ours is not None:
            await session.execute(
                update(TenderAward)
                .where(
                    TenderAward.tenant_id == tenant_id,
                    TenderAward.source_code == source_code,
                    TenderAward.tender_external_id == item.tender_external_id,
                )
                .values(
                    we_participated=ours.status in {"submitted", "won", "lost"},
                    our_price=ours.our_price,
                )
            )
        if relevant:
            await _winner_opportunity(session, tenant_id, source_code, item)
    await session.flush()
    return added


async def _active_rules(session: AsyncSession, tenant_id: UUID) -> list[TenderFilter]:
    return list(
        (
            await session.scalars(
                select(TenderFilter).where(
                    TenderFilter.tenant_id == tenant_id,
                    TenderFilter.active.is_(True),
                    TenderFilter.deleted_at.is_(None),
                )
            )
        ).all()
    )


async def search_terms(session: AsyncSession, tenant_id: UUID) -> list[str]:
    """Faol filtrlarning kalit so'zlari: ro'yxati juda katta portallarda qidirish uchun."""
    rules = await _active_rules(session, tenant_id)
    return list(dict.fromkeys(word for rule in rules for word in rule.keywords or []))


def award_matches(item: AwardItem | TenderAward, rules: list[TenderFilter]) -> bool:
    """G'olib lot tenant filtrlaridan biriga mosmi (lotlar bilan bir xil qoida)."""
    return any(match_filter(item, rule)[0] for rule in rules)


def _opportunity_ref(source_code: str, item: AwardItem | TenderAward) -> str:
    return f"{source_code}:{item.winner_inn or item.winner_name}"


async def _winner_opportunity(
    session: AsyncSession, tenant_id: UUID, source_code: str, item: AwardItem | TenderAward
) -> None:
    """G'olib pudratchi → "imkoniyat" (o'zimiz bo'lsak — yo'q)."""
    own_inn = str(await settings.get_value(session, tenant_id, "own_inn") or "")
    if own_inn and item.winner_inn == own_inn:
        return
    await session.execute(
        insert(Opportunity)
        .values(
            tenant_id=tenant_id,
            kind="tender_winner",
            title=f"G'olib: {item.winner_name}"[:300],
            company_name=item.winner_name,
            inn=item.winner_inn,
            region=item.region,
            source_ref=_opportunity_ref(source_code, item),
            payload={"last_award": item.title[:300], "amount": str(item.amount or "")},
        )
        .on_conflict_do_nothing()
    )


REMATCH_BATCH = 2000


async def rematch_awards(session: AsyncSession, tenant_id: UUID, *, reset: bool = False) -> int:
    """Hali tekshirilmagan (`matched IS NULL`) g'oliblarni filtrlarga qayta solishtiradi.

    Filtr o'zgarganda `reset=True`: hammasi qayta tekshiriladi. Bir chaqiruvda ko'pi bilan
    `REMATCH_BATCH` ta, qolgani keyingi yig'ish aylanishida. Mos kelmay qolgan g'olibning
    tegilmagan (`new`, mijoz/bitimsiz) imkoniyati o'chiriladi (soft delete), yangi moslari qo'shiladi.
    """
    if reset:
        await session.execute(
            update(TenderAward).where(TenderAward.tenant_id == tenant_id).values(matched=None)
        )
    awards = (
        await session.scalars(
            select(TenderAward)
            .where(TenderAward.tenant_id == tenant_id, TenderAward.matched.is_(None))
            .limit(REMATCH_BATCH)
        )
    ).all()
    if not awards:
        return 0
    rules = await _active_rules(session, tenant_id)
    linked = set(
        (
            await session.execute(
                select(Tender.source_code, Tender.external_id).where(
                    Tender.tenant_id == tenant_id,
                    Tender.external_id.in_({a.tender_external_id for a in awards}),
                )
            )
        ).all()
    )
    dropped: set[str] = set()
    for award in awards:
        award.matched = (
            award.source_code,
            award.tender_external_id,
        ) in linked or award_matches(award, rules)
        if award.matched:
            await _winner_opportunity(session, tenant_id, award.source_code, award)
        else:
            dropped.add(_opportunity_ref(award.source_code, award))
    await session.flush()
    if dropped:
        kept = {
            _opportunity_ref(a.source_code, a)
            for a in (
                await session.scalars(
                    select(TenderAward).where(
                        TenderAward.tenant_id == tenant_id, TenderAward.matched.is_(True)
                    )
                )
            ).all()
        }
        stale = dropped - kept
        if stale:
            await session.execute(
                update(Opportunity)
                .where(
                    Opportunity.tenant_id == tenant_id,
                    Opportunity.kind == "tender_winner",
                    Opportunity.status == "new",
                    Opportunity.contact_id.is_(None),
                    Opportunity.deal_id.is_(None),
                    Opportunity.deleted_at.is_(None),
                    Opportunity.source_ref.in_(stale),
                )
                .values(deleted_at=datetime.now(UTC))
            )
    return len(awards)


@outbox.on("tender_filter.created")
@outbox.on("tender_filter.updated")
@outbox.on("tender_filter.deleted")
async def _filters_changed(session: AsyncSession, event: OutboxEvent) -> None:
    """Filtr o'zgardi — g'oliblar arxivi (raqobatchilar, imkoniyatlar) qayta solishtiriladi."""
    await rematch_awards(session, event.tenant_id, reset=True)


async def competitors(
    session: AsyncSession, principal: Principal, *, limit: int = 20
) -> dict[str, Any]:
    """Kim qancha yutgan, o'rtacha summa; biz qatnashganlarda yutish ulushi va narx farqi."""
    if not principal.can("radar.read"):
        raise PermissionDenied()
    rows = (
        await session.execute(
            select(
                TenderAward.winner_name,
                TenderAward.winner_inn,
                func.count(),
                func.coalesce(func.sum(TenderAward.amount), 0),
                func.avg(TenderAward.amount),
            )
            .where(TenderAward.tenant_id == principal.tenant_id, TenderAward.matched.is_(True))
            .group_by(TenderAward.winner_name, TenderAward.winner_inn)
            .order_by(func.count().desc())
            .limit(limit)
        )
    ).all()
    total = sum(int(r[2]) for r in rows) or 0
    participated = (
        await session.execute(
            select(TenderAward.amount, TenderAward.our_price).where(
                TenderAward.tenant_id == principal.tenant_id, TenderAward.we_participated.is_(True)
            )
        )
    ).all()
    gaps = [
        (Decimal(our) - Decimal(won)) / Decimal(won) for won, our in participated if won and our
    ]
    own_inn = str(await settings.get_value(session, principal.tenant_id, "own_inn") or "")
    # O'z g'alabalarimiz — barcha arxivdan (faqat top ro'yxatdan emas).
    own_wins = (
        int(
            await session.scalar(
                select(func.count()).where(
                    TenderAward.tenant_id == principal.tenant_id, TenderAward.winner_inn == own_inn
                )
            )
            or 0
        )
        if own_inn
        else 0
    )
    return {
        "competitors": [
            {
                "name": name,
                "inn": inn,
                "wins": int(count),
                "total": str(q2(Decimal(amount))),
                "avg": str(q2(Decimal(avg))) if avg is not None else None,
                "share": str((Decimal(count) / Decimal(total)).quantize(Decimal("0.0001")))
                if total
                else None,
            }
            for name, inn, count, amount, avg in rows
        ],
        "our_participations": len(participated),
        "our_wins": own_wins,
        # Kompaniya INN kiritilmagan bo'lsa o'z g'alabalarimizni ajratib bo'lmaydi (panelda izoh).
        "own_inn_set": bool(own_inn),
        "avg_price_gap": str((sum(gaps, ZERO) / len(gaps)).quantize(Decimal("0.0001")))
        if gaps
        else None,
    }


SOURCE_ALERT_AFTER = 3


async def source_failed(session: AsyncSession, source: TenderSource, error: str) -> None:
    source.last_run_at = datetime.now(UTC)
    source.last_error = error[:300]
    source.error_count += 1
    # Bir ketma-ket xatolar seriyasiga bitta ogohlantirish (spam yo'q); muvaffaqiyatli
    # yig'ishdan keyin hisob 0 dan boshlanadi va keyingi seriyada yana bir marta xabar keladi.
    if source.error_count == SOURCE_ALERT_AFTER:
        owners = await notifications.members_with_permission(
            session, source.tenant_id, "radar.manage"
        )
        await notifications.notify(
            session,
            tenant_id=source.tenant_id,
            membership_ids=owners,
            kind="radar.source_failed",
            title_key="notify.tender_source_failed",
            params={"name": source.name, "count": source.error_count},
            link="/radar/sources",
        )
    await session.flush()


async def source_succeeded(session: AsyncSession, source: TenderSource) -> None:
    now = datetime.now(UTC)
    source.last_run_at = source.last_success_at = now
    source.last_error, source.error_count = None, 0
    await session.flush()


def due(source: TenderSource) -> bool:
    if not source.active:
        return False
    if source.last_run_at is None:
        return True
    return datetime.now(UTC) - source.last_run_at >= timedelta(minutes=source.min_interval_minutes)


async def event_reminders(session: AsyncSession, tenant_id: UUID) -> int:
    """Ko'rgazmalar: 90/60/30 kun oldin, ro'yxatdan o'tish va kompensatsiya muddatlari."""
    days = [int(d) for d in await settings.get_value(session, tenant_id, "event_reminder_days")]
    today = await tenant_today_for(session, tenant_id)
    events = (
        await session.scalars(
            select(Event).where(
                Event.tenant_id == tenant_id,
                Event.status.in_(("planned", "registered")),
                Event.starts_on >= today,
                Event.deleted_at.is_(None),
            )
        )
    ).all()
    owners = await notifications.members_with_permission(session, tenant_id, "radar.manage")
    created = 0
    for event in events:
        checks = [("start", event.starts_on, days)]
        if event.registration_deadline:
            checks.append(("registration", event.registration_deadline, [14, 3]))
        if event.compensation_deadline:
            checks.append(("compensation", event.compensation_deadline, [14, 3]))
        for kind, moment, offsets in checks:
            left = (moment - today).days
            if left not in offsets:
                continue
            task_id = await tasks.create_auto_task(
                session,
                tenant_id=tenant_id,
                title=f"{event.name}: {kind} — {left} kun",
                assignee_id=owners[0] if owners else None,
                due_at=datetime.now(UTC) + timedelta(days=1),
                kind="export" if (event.country or "UZ") != "UZ" else "todo",
                related_type="event",
                related_id=event.id,
                dedupe_key=f"event:{event.id}:{kind}:{left}",
            )
            if not task_id:
                continue  # shu eslatma avval yuborilgan (dedupe)
            created += 1
            # Direktor paneli (qo'ng'iroqcha) va Telegram: ko'rgazma yaqinlashdi
            await notifications.notify(
                session,
                tenant_id=tenant_id,
                membership_ids=owners,
                kind="event.reminder",
                title_key=f"notify.event_{kind}",
                params={
                    "name": event.name[:200],
                    "days": left,
                    "date": moment.isoformat(),
                    "place": ", ".join(p for p in (event.city, event.country) if p) or "—",
                },
                link="/radar/events",
            )
    return created


async def event_lead(
    session: AsyncSession, principal: Principal, event_id: UUID, data: dict[str, Any]
) -> dict[str, Any]:
    """Ko'rgazma kontakti → mijoz + bitim (+ xatlar ketma-ketligi, rozilik bo'lsa)."""
    event: Event = await resources.load(session, principal, EVENTS, event_id)
    if not principal.can("crm.manage"):
        raise PermissionDenied()
    contact, _ = await contacts.resolve_contact(
        session,
        tenant_id=principal.tenant_id,
        phone=data.get("phone"),
        email=data.get("email"),
        full_name=data["full_name"],
        source_id=event.source_id,
        owner_id=principal.membership_id,
    )
    contact.country = contact.country or data.get("country")
    contact.consent_marketing = contact.consent_marketing or bool(data.get("consent_marketing"))
    if data.get("notes"):
        contact.notes = ((contact.notes or "") + f"\n[{event.name}] {data['notes']}").strip()
    export = (data.get("country") or event.country or "UZ") != "UZ"
    deal = await deals.open_deal_of(
        session, principal.tenant_id, contact.id
    ) or await deals.create_system_deal(
        session,
        tenant_id=principal.tenant_id,
        title=f"{event.name}: {contact.full_name}"[:300],
        contact=contact,
        source_id=event.source_id,
        owner_id=principal.membership_id,
        pipeline_kind="export" if export else None,
        market="export" if export else "domestic",
    )
    enrolled = None
    if data.get("sequence_id"):
        from platform_core.services import export as export_service

        enrollment = await export_service.enroll(
            session, principal, data["sequence_id"], contact.id
        )
        enrolled = str(enrollment.id)
    return {"contact_id": str(contact.id), "deal_id": str(deal.id), "enrollment_id": enrolled}


async def sources_seed(session: AsyncSession, tenant_id: UUID, rows: list[Any]) -> int:
    """Yo'q manbalarni qo'shadi; mavjud, lekin hali sozlanmagan (`settings` bo'sh) manbaga
    shablondagi tayyor sozlamani yozadi. Tenant o'zi sozlagan manbaga tegilmaydi; faqat
    `via_proxy` (portalga qaysi tarmoqdan boriladi) yo'q bo'lsa va manzil o'sha bo'lsa qo'shiladi."""
    data = [r.model_dump() for r in rows]
    added = await template_data.insert_missing(session, TenderSource, tenant_id, data)
    configured = {r["code"]: r for r in data if r.get("settings")}
    if configured:
        existing = (
            await session.scalars(
                select(TenderSource).where(
                    TenderSource.tenant_id == tenant_id,
                    TenderSource.code.in_(configured),
                    TenderSource.deleted_at.is_(None),
                )
            )
        ).all()
        for source in existing:
            row = configured[source.code]
            if source.settings:
                if (
                    row["settings"].get("via_proxy")
                    and "via_proxy" not in source.settings
                    and source.base_url == row["base_url"]
                ):
                    source.settings = {**source.settings, "via_proxy": True}
                    added += 1
                continue
            source.base_url = row["base_url"]
            source.settings = row["settings"]
            source.active = row["active"]
            added += 1
        await session.flush()
    return added


class _SourceRow(template_data.Row):
    code: str
    name: str
    base_url: str
    active: bool = False
    settings: dict[str, Any] = {}  # noqa: RUF012
    min_interval_minutes: int = 90


class _FilterRow(template_data.Row):
    name: str
    keywords: list[str] = []  # noqa: RUF012
    exclude_keywords: list[str] = []  # noqa: RUF012
    ikpu_codes: list[str] = []  # noqa: RUF012
    regions: list[str] = []  # noqa: RUF012


@template_data.section("tender_sources", _SourceRow)
async def _seed_sources(session: AsyncSession, tenant_id: UUID, rows: list[_SourceRow]) -> int:
    return await sources_seed(session, tenant_id, rows)


@template_data.section("tender_filters", _FilterRow)
async def _seed_filters(session: AsyncSession, tenant_id: UUID, rows: list[_FilterRow]) -> int:
    return await filters_seed(session, tenant_id, rows)


async def filters_seed(session: AsyncSession, tenant_id: UUID, rows: list[_FilterRow]) -> int:
    """Yo'q filtrlarni qo'shadi; yaratilgandan beri hech kim tahrirlamagan shablon filtriga
    shablondagi yangi qiymatlarni yozadi. Tenant o'zi o'zgartirgan filtrga tegilmaydi (yangilangan
    filtr ham keyingi safar "tahrirlangan" hisoblanadi: `updated_at` o'zgaradi)."""
    data = {r.name: r.model_dump() for r in rows}
    untouched = (
        await session.scalars(
            select(TenderFilter).where(
                TenderFilter.tenant_id == tenant_id,
                TenderFilter.name.in_(data),
                TenderFilter.deleted_at.is_(None),
                TenderFilter.created_by.is_(None),
                TenderFilter.updated_at == TenderFilter.created_at,
            )
        )
    ).all()
    changed = 0
    for rule in untouched:
        row = data[rule.name]
        if all(getattr(rule, column) == value for column, value in row.items()):
            continue
        for column, value in row.items():
            setattr(rule, column, value)
        changed += 1
    added = await template_data.insert_missing(
        session, TenderFilter, tenant_id, data.values(), key="name"
    )
    if changed:
        await rematch_awards(session, tenant_id, reset=True)
    return added + changed


class _EventRow(template_data.Row):
    name: str
    city: str | None = None
    country: str | None = None
    starts_on: date
    ends_on: date | None = None
    registration_deadline: date | None = None
    compensation_deadline: date | None = None
    url: str | None = None


@template_data.section("events", _EventRow)
async def _seed_events(session: AsyncSession, tenant_id: UUID, rows: list[_EventRow]) -> int:
    """Ko'rgazmalar taqvimi. Nom bo'yicha: o'chirilgan (soft delete) ham hisobga olinadi —
    tenant olib tashlagan ko'rgazma qayta qo'llashda qaytib kelmaydi."""
    existing = set(
        (await session.scalars(select(Event.name).where(Event.tenant_id == tenant_id))).all()
    )
    added = 0
    for row in rows:
        if row.name in existing:
            continue
        session.add(Event(tenant_id=tenant_id, **row.model_dump()))
        existing.add(row.name)
        added += 1
    await session.flush()
    return added


async def _tender_callback(
    session: AsyncSession, principal: Principal, object_id: UUID, verdict: str
) -> str | None:
    """Telegram kartochkasi: "Qatnashamiz / O'tkazib yuboramiz"."""
    exists = await session.scalar(
        select(Tender.id).where(Tender.tenant_id == principal.tenant_id, Tender.id == object_id)
    )
    if exists is None:
        return None
    await decide(session, principal, object_id, participate=verdict == "y")
    return "bot.tender_participate" if verdict == "y" else "bot.tender_skipped"


staff_bot.CALLBACKS["td"] = _tender_callback
staff_bot.BUTTONS["tender.new"] = ("td", "bot.participate", "bot.skip")


def zero() -> Decimal:
    return ZERO


__all__ = ["NotFound"]
