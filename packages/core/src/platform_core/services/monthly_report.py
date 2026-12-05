"""Oylik PDF hisobot (CLAUDE.md 7.6): o'tgan oy — nima bo'ldi → nega → nima qilish kerak.

Tarkibi: direktor ko'rsatkichlari (so'rovlar, konversiya, tushum; foyda/marja/sof foyda — faqat
`finance.view_margin` egasi uchun versiyada), kanallar va reklama (ROAS — faqat marjali
versiyada), menejerlar, qarzdorlik (muddat guruhlari), ombor qoldig'i, tender va eksport
(modul yoqilgan bo'lsa), tavsiyalar (`dashboard.recommendations` — o'zgartirilmasdan).

Fayl `tenants/{id}/reports/...` kalitida saqlanadi, yuklab olish — vaqtli imzolangan havola.
Rejali versiya (oyning 1-kuni, tenant vaqtida) egaga — marjali; Telegram orqali yuborish
worker'da (`platform_workers.reports`), chunki ulagichlar yadrodan chaqirilmaydi.
"""

from __future__ import annotations

import hashlib
import secrets as pysecrets
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.analytics import metrics
from platform_core.errors import NotFound, PermissionDenied, ValidationFailed
from platform_core.formatting import doc_lang, fmt_date, fmt_number
from platform_core.i18n import localized, translate
from platform_core.models import Membership, Tenant
from platform_core.models.ai import StoredFile
from platform_core.models.crm import Product
from platform_core.models.finance import StockBatch
from platform_core.models.radar import ExportShipment, Tender
from platform_core.models.reports import MonthlyReport
from platform_core.money import ZERO, q2
from platform_core.rbac import Principal
from platform_core.services import audit, dashboard, files, finance, settings

PURPOSE = "monthly_report"
# ROAS / foyda asosidagi tavsiyalar marjasiz versiyaga kirmaydi (foyda oshkor bo'lmasin).
_MARGIN_TIPS = {"ads_low_roas", "ads_scale_up"}


def parse_month(value: str) -> date:
    """'2026-11' → 2026-11-01. Noto'g'ri qiymat — 422."""
    try:
        year, month = (int(p) for p in value.split("-"))
        return date(year, month, 1)
    except (ValueError, TypeError) as exc:
        raise ValidationFailed("reports.bad_month") from exc


def month_bounds(first: date) -> tuple[date, date]:
    """Oyning birinchi va oxirgi kuni."""
    next_first = (first.replace(day=28) + timedelta(days=4)).replace(day=1)
    return first, next_first - timedelta(days=1)


def previous_month(today: date) -> date:
    return (today.replace(day=1) - timedelta(days=1)).replace(day=1)


@dataclass
class ReportData:
    """PDF uchun tayyor (formatlangan, tarjima qilingan) ma'lumot."""

    lang: str
    company: str
    title: str
    subtitle: str
    kpis: list[tuple[str, str]]
    sections: list[tuple[str, list[str], list[list[str]]]] = field(default_factory=list)
    tips: list[tuple[str, str, str]] = field(default_factory=list)
    footer: str = ""


def _pct(value: Decimal | str | None, lang: str) -> str:
    if value is None or value == "":
        return "—"
    return fmt_number(Decimal(str(value)) * 100, lang, 1) + "%"


def _tip_params(params: dict[str, Any], lang: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for key, value in params.items():
        if key in {"now", "prev"}:
            out[key] = _pct(value, lang)
        elif key in {"amount", "spend"}:
            out[key] = fmt_number(value, lang)
        else:
            out[key] = str(value)
    return out


async def build_data(
    session: AsyncSession, tenant: Tenant, first: date, *, show_margin: bool
) -> ReportData:
    lang = doc_lang(tenant.default_language)
    start, end = month_bounds(first)
    period = metrics.custom_period(start, end, tenant.timezone)
    prev_start, prev_end = month_bounds(previous_month(start))
    previous_period = metrics.custom_period(prev_start, prev_end, tenant.timezone)
    report = await metrics.build(session, tenant.id, period)
    previous = await metrics.build(session, tenant.id, previous_period)
    sources = await metrics.source_names(session, tenant.id)
    cur = report.currency

    def money(value: Decimal) -> str:
        return f"{fmt_number(value, lang)} {cur}"

    def t(key: str, params: dict[str, Any] | None = None) -> str:
        return translate(f"monthly.{key}", lang, params)

    totals = report.totals
    kpis = [
        (t("leads"), str(totals.leads)),
        (t("won"), str(totals.won)),
        (t("conversion"), _pct(totals.conversion, lang)),
        (t("revenue"), money(totals.revenue)),
        (t("avg_deal"), money(q2(totals.revenue / totals.won)) if totals.won else "—"),
        (t("cash_in"), money(report.cash_in)),
        (t("expenses"), money(q2(report.expenses))),
        (t("ad_spend"), money(q2(report.ad_spend))),
        (t("new_customers"), str(report.new_customers)),
    ]
    if show_margin:
        margin = totals.out(show_margin=True)["margin"]
        kpis += [
            (t("profit"), money(q2(totals.profit))),
            (t("margin"), _pct(margin, lang)),
            (t("net_profit"), money(report.net_profit)),
        ]
    if previous.totals.revenue:
        change = (totals.revenue - previous.totals.revenue) / previous.totals.revenue
        kpis.append((t("revenue_vs_prev"), _pct(change.quantize(Decimal("0.0001")), lang)))

    data = ReportData(
        lang=lang,
        company=tenant.name,
        title=t("title"),
        subtitle=f"{fmt_date(start)} — {fmt_date(end)}",
        kpis=kpis,
    )

    # --- kanallar va reklama ---
    head = [t("source"), t("leads"), t("won"), t("revenue"), t("ad_spend")]
    if show_margin:
        head.append("ROAS")
    rows = []
    for source_id, bucket in sorted(report.by_source.items(), key=lambda kv: -kv[1].revenue):
        name = (sources.get(source_id) or {}).get("name", "—") if source_id else "—"
        row = [
            name,
            str(bucket.leads),
            str(bucket.won),
            fmt_number(bucket.revenue, lang),
            fmt_number(bucket.spend, lang),
        ]
        if show_margin:
            row.append(fmt_number(bucket.profit / bucket.spend, lang) if bucket.spend else "—")
        rows.append(row)
    data.sections.append((t("channels"), head, rows[:15]))

    # --- menejerlar ---
    names = dict(
        (
            await session.execute(
                select(Membership.id, Membership.display_name).where(
                    Membership.tenant_id == tenant.id
                )
            )
        ).all()
    )
    rows = [
        [
            names.get(owner_id, "—") if owner_id else "—",
            str(bucket.leads),
            str(bucket.won),
            _pct(bucket.conversion, lang),
            fmt_number(bucket.revenue, lang),
        ]
        for owner_id, bucket in sorted(report.by_owner.items(), key=lambda kv: -kv[1].revenue)
    ]
    data.sections.append(
        (t("managers"), [t("manager"), t("leads"), t("won"), t("conversion"), t("revenue")], rows)
    )

    # --- qarzdorlik (oy oxiridagi holat bo'yicha muddatlar) ---
    debt_rows = await finance.debtors(session, tenant.id, today=end)
    aging = finance.aging(debt_rows)
    overdue = q2(sum((r.overdue_base for r in debt_rows), ZERO))
    rows = [[t(f"aging_{k}"), fmt_number(v, lang)] for k, v in aging.items()]
    rows += [
        [r.contact_name, f"{fmt_number(r.overdue_base, lang)} / {r.max_days_overdue}"]
        for r in debt_rows[:5]
        if r.overdue_base > 0
    ]
    data.sections.append((t("debts"), [t("bucket"), f"{t('amount')}, {cur}"], rows))

    enabled = set(tenant.enabled_modules or [])
    if "warehouse" in enabled:
        stock = (
            await session.execute(
                select(
                    Product.name,
                    StockBatch.unit_code,
                    func.sum(StockBatch.quantity),
                    func.sum(StockBatch.reserved),
                )
                .join(Product, Product.id == StockBatch.product_id)
                .where(StockBatch.tenant_id == tenant.id, StockBatch.deleted_at.is_(None))
                .group_by(Product.id, Product.name, StockBatch.unit_code)
                .order_by(func.sum(StockBatch.quantity).desc())
                .limit(12)
            )
        ).all()
        rows = [
            [
                localized(name, lang),
                f"{fmt_number(qty or 0, lang, None)} {unit}",
                fmt_number(reserved or 0, lang, None),
            ]
            for name, unit, qty, reserved in stock
        ]
        data.sections.append((t("stock"), [t("product"), t("quantity"), t("reserved")], rows))

    lo, hi = period.start, period.end
    if "radar" in enabled:
        counts = (
            await session.execute(
                select(Tender.status, func.count())
                .where(
                    Tender.tenant_id == tenant.id,
                    Tender.deleted_at.is_(None),
                    Tender.created_at >= lo,
                    Tender.created_at < hi,
                )
                .group_by(Tender.status)
            )
        ).all()
        rows = [[t(f"tender_{status}") if status else "—", str(n)] for status, n in counts]
        data.sections.append((t("tenders"), [t("status"), t("count")], rows))
    if "export" in enabled:
        shipments = await session.scalar(
            select(func.count()).where(
                ExportShipment.tenant_id == tenant.id,
                ExportShipment.deleted_at.is_(None),
                ExportShipment.created_at >= lo,
                ExportShipment.created_at < hi,
            )
        )
        export_bucket = report.by_market.get("export")
        rows = [
            [t("export_leads"), str(export_bucket.leads if export_bucket else 0)],
            [t("export_won"), str(export_bucket.won if export_bucket else 0)],
            [t("export_revenue"), money(export_bucket.revenue if export_bucket else ZERO)],
            [t("export_shipments"), str(shipments or 0)],
        ]
        data.sections.append((t("export"), [t("metric"), t("value")], rows))

    # --- tavsiyalar: nima bo'ldi → nega → nima qilish ---
    config = await settings.get_settings_for(session, tenant.id)
    tips = dashboard.recommendations(
        report,
        previous,
        sla_minutes=int(config["sla_minutes"]),
        overdue_base=overdue,
        sources=sources,
    )
    for tip in tips:
        if not show_margin and tip["code"] in _MARGIN_TIPS:
            continue
        params = _tip_params(tip["params"], lang)
        data.tips.append(
            tuple(  # type: ignore[arg-type]
                translate(f"monthly.rec.{tip['code']}.{part}", lang, params)
                for part in ("what", "why", "action")
            )
        )
    if not data.tips:
        data.tips.append((t("no_issues"), "", ""))
    data.footer = t("footer", {"date": fmt_date(datetime.now(ZoneInfo(tenant.timezone)).date())})
    return data


def render_pdf(data: ReportData) -> bytes:
    """A4 PDF (fpdf2, `platform_core.pdf` shrifti bilan)."""
    from fpdf import FPDF
    from fpdf.enums import TableCellFillMode, XPos, YPos
    from fpdf.fonts import FontFace

    from platform_core import pdf as pdf_fonts

    regular, bold = pdf_fonts.font_paths()
    ink, muted, rule = (22, 24, 29), (107, 114, 128), (229, 231, 235)

    doc = FPDF(orientation="P", unit="mm", format="A4")
    doc.set_margins(14, 14, 14)
    doc.set_auto_page_break(auto=True, margin=16)
    doc.add_font("doc", "", str(regular))
    doc.add_font("doc", "B", str(bold))
    doc.set_title(f"{data.title} — {data.company}")
    doc.set_author(data.company)
    doc.add_page()
    width = doc.epw

    doc.set_font("doc", "B", 17)
    doc.set_text_color(*ink)
    doc.multi_cell(width, 8, data.company, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    doc.set_font("doc", "", 12)
    doc.set_text_color(*muted)
    doc.multi_cell(width, 6, f"{data.title}: {data.subtitle}", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    doc.set_draw_color(*ink)
    doc.set_line_width(0.6)
    doc.line(doc.l_margin, doc.get_y() + 2, doc.l_margin + width, doc.get_y() + 2)
    doc.ln(6)

    def heading(text: str) -> None:
        doc.ln(3)
        doc.set_font("doc", "B", 11)
        doc.set_text_color(*ink)
        doc.cell(0, 7, text, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    def table(head: list[str], rows: list[list[str]]) -> None:
        doc.set_font("doc", "", 9)
        doc.set_text_color(*ink)
        doc.set_draw_color(*rule)
        doc.set_line_width(0.2)
        if not rows:
            doc.set_text_color(*muted)
            doc.cell(0, 6, "—", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            return
        first = 2 if len(head) > 2 else 1
        widths = (first, *([1] * (len(head) - 1)))
        align = ("LEFT", *(["RIGHT"] * (len(head) - 1)))
        with doc.table(
            col_widths=widths,
            text_align=align,
            borders_layout="HORIZONTAL_LINES",
            headings_style=FontFace(emphasis="", color=muted, size_pt=7.5),
            line_height=5.2,
            padding=(1.4, 1.5, 1.4, 1.5),
            cell_fill_mode=TableCellFillMode.NONE,
            first_row_as_headings=True,
        ) as grid:
            grid.row([h.upper() for h in head])
            for row in rows:
                grid.row(row)

    heading(translate("monthly.kpis", data.lang))
    table(
        [translate("monthly.metric", data.lang), translate("monthly.value", data.lang)],
        [[k, v] for k, v in data.kpis],
    )
    for title, head, rows in data.sections:
        heading(title)
        table(head, rows)

    heading(translate("monthly.recommendations", data.lang))
    for what, why, action in data.tips:
        doc.set_font("doc", "B", 9.5)
        doc.set_text_color(*ink)
        doc.multi_cell(width, 5, f"• {what}", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        doc.set_font("doc", "", 9)
        doc.set_text_color(75, 85, 99)
        if why:
            doc.multi_cell(
                width,
                4.6,
                f"   {translate('monthly.why', data.lang)}: {why}",
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
        if action:
            doc.multi_cell(
                width,
                4.6,
                f"   {translate('monthly.action', data.lang)}: {action}",
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
        doc.ln(1.5)

    doc.ln(4)
    doc.set_font("doc", "", 8)
    doc.set_text_color(*muted)
    doc.cell(0, 5, data.footer, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    return bytes(doc.output())


async def generate(
    session: AsyncSession,
    tenant_id: UUID,
    month: date,
    *,
    include_margin: bool,
    trigger: str,
    actor: Principal | None = None,
) -> tuple[MonthlyReport, bytes]:
    """PDF yaratadi va saqlaydi. Shu oy va auditoriya uchun oldingisi almashtiriladi."""
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        raise NotFound()
    first = month.replace(day=1)
    today = datetime.now(ZoneInfo(tenant.timezone)).date()
    if first > today.replace(day=1):
        raise ValidationFailed("reports.future_month")
    data = await build_data(session, tenant, first, show_margin=include_margin)
    content = render_pdf(data)
    label = f"{first:%Y-%m}"
    key = f"tenants/{tenant_id}/reports/{label}-{pysecrets.token_hex(12)}.pdf"
    await files.storage().put(key, content, "application/pdf")
    stored = StoredFile(
        tenant_id=tenant_id,
        key=key,
        filename=f"report-{label}.pdf",
        mime="application/pdf",
        size=len(content),
        sha256=hashlib.sha256(content).hexdigest(),
        purpose=PURPOSE,
        public=False,
        created_by=actor.membership_id if actor else None,
    )
    session.add(stored)
    await session.flush()
    previous = (
        await session.scalars(
            select(MonthlyReport).where(
                MonthlyReport.tenant_id == tenant_id,
                MonthlyReport.month == label,
                MonthlyReport.includes_margin.is_(include_margin),
                MonthlyReport.deleted_at.is_(None),
            )
        )
    ).all()
    now = datetime.now(UTC)
    for old in previous:
        old.deleted_at = now
    await session.flush()
    _, last = month_bounds(first)
    item = MonthlyReport(
        tenant_id=tenant_id,
        month=label,
        period_start=first,
        period_end=last,
        file_id=stored.id,
        includes_margin=include_margin,
        trigger=trigger,
        lang=data.lang,
        created_by=actor.membership_id if actor else None,
    )
    session.add(item)
    await session.flush()
    await audit.record(
        session,
        tenant_id=tenant_id,
        actor=actor,
        action="report.monthly_generated",
        object_type="monthly_report",
        object_id=item.id,
        new={"month": label, "includes_margin": include_margin, "trigger": trigger},
    )
    return item, content


async def generate_for(session: AsyncSession, principal: Principal, month: str) -> MonthlyReport:
    """Panel: tanlangan oy uchun. Marja — faqat so'rovchida `finance.view_margin` bo'lsa."""
    item, _ = await generate(
        session,
        principal.tenant_id,
        parse_month(month),
        include_margin=resources.can_view_margin(principal),
        trigger="manual",
        actor=principal,
    )
    return item


def _visible(principal: Principal) -> list[bool]:
    return [False, True] if resources.can_view_margin(principal) else [False]


def report_out(item: MonthlyReport, stored: StoredFile | None) -> dict[str, Any]:
    return {
        "id": item.id,
        "month": item.month,
        "period_start": item.period_start,
        "period_end": item.period_end,
        "includes_margin": item.includes_margin,
        "trigger": item.trigger,
        "lang": item.lang,
        "size": stored.size if stored else 0,
        "sent_at": item.sent_at,
        "created_at": item.created_at,
    }


async def list_reports(session: AsyncSession, principal: Principal) -> list[dict[str, Any]]:
    rows = (
        await session.execute(
            select(MonthlyReport, StoredFile)
            .join(StoredFile, StoredFile.id == MonthlyReport.file_id, isouter=True)
            .where(
                MonthlyReport.tenant_id == principal.tenant_id,
                MonthlyReport.deleted_at.is_(None),
                MonthlyReport.includes_margin.in_(_visible(principal)),
            )
            .order_by(MonthlyReport.month.desc(), MonthlyReport.includes_margin.desc())
            .limit(60)
        )
    ).all()
    return [report_out(item, stored) for item, stored in rows]


async def download_link(session: AsyncSession, principal: Principal, report_id: UUID) -> str:
    """Vaqtli imzolangan havola (10 daqiqa). Marjali hisobot — faqat marja ruxsati bilan."""
    item = await session.scalar(
        select(MonthlyReport).where(
            MonthlyReport.tenant_id == principal.tenant_id,
            MonthlyReport.id == report_id,
            MonthlyReport.deleted_at.is_(None),
        )
    )
    if item is None:
        raise NotFound()
    if item.includes_margin and not resources.can_view_margin(principal):
        raise PermissionDenied("finance.margin_forbidden")
    stored = await session.get(StoredFile, item.file_id)
    if stored is None or stored.tenant_id != principal.tenant_id:
        raise NotFound()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="report.monthly_downloaded",
        object_type="monthly_report",
        object_id=item.id,
        new={"month": item.month, "includes_margin": item.includes_margin},
    )
    return files.signed_url(stored)


async def due_month(
    session: AsyncSession, tenant_id: UUID, *, now: datetime | None = None
) -> date | None:
    """Rejali hisobot kerakmi: oyning 1–3-kuni (kechikkan worker ham yetib oladi), sozlamadagi
    soatdan keyin, o'tgan oy uchun egasining (marjali) rejali hisoboti hali yo'q bo'lsa."""
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None or tenant.status != "active":
        return None
    now = (now or datetime.now(UTC)).astimezone(ZoneInfo(tenant.timezone))
    config = await settings.get_settings_for(session, tenant_id)
    hour = int(config.get("monthly_report_hour", 9))
    if now.day > 3 or (now.day == 1 and now.hour < hour):
        return None
    month = previous_month(now.date())
    exists = await session.scalar(
        select(MonthlyReport.id).where(
            MonthlyReport.tenant_id == tenant_id,
            MonthlyReport.month == f"{month:%Y-%m}",
            MonthlyReport.includes_margin.is_(True),
            MonthlyReport.trigger == "schedule",
            # O'chirilgani ham hisobga olinadi: qo'lda qayta yaratilgan bo'lsa qayta yuborilmaydi.
        )
    )
    return None if exists is not None else month
