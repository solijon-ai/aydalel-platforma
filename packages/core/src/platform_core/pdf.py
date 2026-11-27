"""Serverda PDF yaratish (narx taklifi). HTML ko'rinish bilan bitta manbadan: `QuoteDoc`.

Shrift: kirill va lotin (o'zbek, rus, ingliz, turk) harflarini qo'llaydigan TTF kerak.
- Docker obrazida DejaVu (`fonts-dejavu-core`); Windows/macOS'da tizimdagi Arial topiladi;
- boshqa shrift `PDF_FONT` / `PDF_FONT_BOLD` sozlamalari bilan beriladi.
Shriftda yo'q belgilar ko'p bo'lsa (masalan xitoycha matn) PDF yaratilmaydi — bo'sh kvadratli
hujjat mijozga ketmasin; bunday holda brauzerdagi chop etish ko'rinishi ishlatiladi.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING

from platform_core.config import get_settings
from platform_core.errors import Conflict

if TYPE_CHECKING:
    from platform_core.services.documents import QuoteDoc

_FONT_CANDIDATES: tuple[tuple[str, str], ...] = (
    (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ),
    ("C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/arialbd.ttf"),
    (
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    ),
    ("/Library/Fonts/Arial.ttf", "/Library/Fonts/Arial Bold.ttf"),
)

# Shriftda bo'lmasa ham hujjatni buzmaydigan belgilar (bo'sh joy, satr uzilishi).
_IGNORED = frozenset(" \n\r\t\u00a0\u202f")
_MAX_MISSING_SHARE = 0.02


def font_paths() -> tuple[Path, Path]:
    """(oddiy, qalin) shrift fayllari. Topilmasa — 409 (panel HTML ko'rinishni taklif qiladi)."""
    settings = get_settings()
    candidates: list[tuple[str, str]] = []
    if settings.pdf_font:
        candidates.append((settings.pdf_font, settings.pdf_font_bold or settings.pdf_font))
    candidates.extend(_FONT_CANDIDATES)
    for regular, bold in candidates:
        if Path(regular).is_file():
            return Path(regular), Path(bold) if Path(bold).is_file() else Path(regular)
    raise Conflict("documents.pdf_font_missing")


@lru_cache(maxsize=4)
def _glyphs(path: str) -> frozenset[int]:
    from fontTools.ttLib import TTFont

    font = TTFont(path, lazy=True, fontNumber=0)
    try:
        return frozenset(font.getBestCmap() or {})
    finally:
        font.close()


def _assert_covered(text: str, font: Path) -> None:
    chars = [ch for ch in text if ch not in _IGNORED]
    if not chars:
        return
    glyphs = _glyphs(str(font))
    missing = sum(1 for ch in chars if ord(ch) not in glyphs)
    if missing / len(chars) > _MAX_MISSING_SHARE:
        raise Conflict("documents.pdf_lang_unsupported")


def _all_text(doc: QuoteDoc) -> str:
    parts: list[str] = [
        doc.number,
        doc.company,
        *doc.contacts,
        doc.client,
        *doc.client_lines,
        doc.manager,
        doc.note,
        doc.validity,
        *doc.labels.values(),
    ]
    for line in doc.lines:
        parts += [line.description, line.quantity]
    for title, text in doc.offers:
        parts += [title, text]
    return "".join(parts)


def quote_pdf(doc: QuoteDoc) -> bytes:
    from fpdf import FPDF
    from fpdf.enums import TableCellFillMode, XPos, YPos
    from fpdf.fonts import FontFace
    from fpdf.util import Padding

    regular, bold = font_paths()
    _assert_covered(_all_text(doc), regular)

    ink, muted, rule, soft = (22, 24, 29), (107, 114, 128), (229, 231, 235), (246, 247, 249)
    t = doc.labels

    pdf = FPDF(orientation="P", unit="mm", format="A4")
    pdf.set_margins(14, 14, 14)
    pdf.set_auto_page_break(auto=True, margin=16)
    pdf.add_font("doc", "", str(regular))
    pdf.add_font("doc", "B", str(bold))
    pdf.set_title(f"{doc.number} — {doc.company}")
    pdf.set_author(doc.company)
    pdf.add_page()
    width = pdf.epw

    # --- sarlavha: kompaniya (chapda), aloqa (o'ngda) ---
    top = pdf.get_y()
    pdf.set_font("doc", "B", 17)
    pdf.set_text_color(*ink)
    pdf.multi_cell(width * 0.55, 8, doc.company, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    left_bottom = pdf.get_y()
    pdf.set_xy(pdf.l_margin + width * 0.55, top)
    pdf.set_font("doc", "", 8.5)
    pdf.set_text_color(*muted)
    pdf.multi_cell(
        width * 0.45, 4.2, "\n".join(doc.contacts), align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT
    )
    pdf.set_y(max(left_bottom, pdf.get_y()) + 3)
    pdf.set_draw_color(*ink)
    pdf.set_line_width(0.7)
    pdf.line(pdf.l_margin, pdf.get_y(), pdf.l_margin + width, pdf.get_y())
    pdf.ln(6)

    # --- nom va raqam ---
    pdf.set_text_color(*ink)
    pdf.set_font("doc", "B", 14)
    title = f"{t['quote']}  "
    pdf.cell(pdf.get_string_width(title), 8, title)
    pdf.set_font("doc", "", 14)
    pdf.set_text_color(*muted)
    pdf.cell(0, 8, f"№ {doc.number}", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(2)

    # --- mijoz / menejer / sana / amal qilish muddati (2 x 2) ---
    def meta(label: str, value: str, extra: list[str], x: float, y: float) -> float:
        pdf.set_xy(x, y)
        pdf.set_font("doc", "", 7.5)
        pdf.set_text_color(*muted)
        pdf.cell(width / 2 - 4, 4, label.upper(), new_x=XPos.LEFT, new_y=YPos.NEXT)
        pdf.set_x(x)
        pdf.set_font("doc", "B", 10)
        pdf.set_text_color(*ink)
        pdf.multi_cell(width / 2 - 4, 5, value or "—", new_x=XPos.LEFT, new_y=YPos.NEXT)
        if extra:
            pdf.set_x(x)
            pdf.set_font("doc", "", 9)
            pdf.set_text_color(75, 85, 99)
            pdf.multi_cell(width / 2 - 4, 4.4, "\n".join(extra), new_x=XPos.LEFT, new_y=YPos.NEXT)
        return pdf.get_y()

    y0 = pdf.get_y()
    right = pdf.l_margin + width / 2 + 4
    y1 = max(
        meta(t["client"], doc.client, doc.client_lines, pdf.l_margin, y0),
        meta(t["manager"], doc.manager, [], right, y0),
    )
    y2 = max(
        meta(t["date"], doc.date, [], pdf.l_margin, y1 + 3),
        meta(t["valid_until"], doc.valid_until, [], right, y1 + 3),
    )
    pdf.set_y(y2 + 5)

    # --- pozitsiyalar ---
    pdf.set_font("doc", "", 9.5)
    pdf.set_text_color(*ink)
    pdf.set_draw_color(*rule)
    pdf.set_line_width(0.2)
    heading = FontFace(emphasis="", color=muted, size_pt=7.5)
    with pdf.table(
        col_widths=(7, 71, 26, 26, 22, 30),
        text_align=("LEFT", "LEFT", "RIGHT", "RIGHT", "RIGHT", "RIGHT"),
        borders_layout="HORIZONTAL_LINES",
        headings_style=heading,
        line_height=5.4,
        padding=(1.6, 1.5, 1.6, 1.5),
        cell_fill_mode=TableCellFillMode.NONE,
        first_row_as_headings=True,
    ) as table:
        table.row(
            (
                "#",
                t["item"].upper(),
                t["quantity"].upper(),
                f"{t['price']}, {doc.currency}".upper(),
                t["discount"].upper(),
                f"{t['total']}, {doc.currency}".upper(),
            )
        )
        for line in doc.lines:
            table.row(
                (
                    str(line.n),
                    line.description,
                    line.quantity,
                    line.price,
                    line.discount,
                    line.total,
                )
            )

    # --- yakunlar (o'ngda) ---
    pdf.ln(3)
    box = 78.0
    x = pdf.l_margin + width - box

    def total_row(label: str, value: str, *, grand: bool = False) -> None:
        pdf.set_x(x)
        pdf.set_font("doc", "B" if grand else "", 12 if grand else 9.5)
        pdf.set_text_color(*(ink if grand else (75, 85, 99)))
        height = 8 if grand else 5.5
        pdf.cell(box * 0.45, height, label)
        pdf.cell(box * 0.55, height, value, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    total_row(t["subtotal"], f"{doc.subtotal} {doc.currency}")
    if doc.discount:
        total_row(t["discount"], f"−{doc.discount} {doc.currency}")
    pdf.ln(1)
    pdf.set_draw_color(*ink)
    pdf.set_line_width(0.5)
    pdf.line(x, pdf.get_y(), x + box, pdf.get_y())
    pdf.ln(1)
    total_row(t["grand_total"], f"{doc.total} {doc.currency}", grand=True)

    def section(label: str) -> None:
        pdf.ln(6)
        pdf.set_font("doc", "", 8)
        pdf.set_text_color(*muted)
        pdf.cell(0, 5, label.upper(), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        pdf.ln(1)

    # --- taklif shartlari (kafolat, bepul xizmat, to'plam) ---
    if doc.offers:
        section(t["offers"])
        for offer_title, offer_text in doc.offers:
            pdf.set_fill_color(*soft)
            pdf.set_text_color(*ink)
            pdf.set_font("doc", "B", 9.5)
            pdf.multi_cell(
                width,
                5.4,
                offer_title,
                fill=True,
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
                padding=Padding(1.5, 3, 0.5, 3),
            )
            if offer_text:
                pdf.set_font("doc", "", 9.5)
                pdf.multi_cell(
                    width,
                    5,
                    offer_text,
                    fill=True,
                    new_x=XPos.LMARGIN,
                    new_y=YPos.NEXT,
                    padding=Padding(0, 3, 1.5, 3),
                )
            pdf.ln(1.5)

    if doc.note:
        section(t["note"])
        pdf.set_font("doc", "", 9.5)
        pdf.set_text_color(*ink)
        pdf.multi_cell(width, 5, doc.note, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    # --- pastki satr ---
    pdf.ln(8)
    pdf.set_draw_color(*rule)
    pdf.set_line_width(0.2)
    pdf.line(pdf.l_margin, pdf.get_y(), pdf.l_margin + width, pdf.get_y())
    pdf.ln(2)
    pdf.set_font("doc", "", 8.5)
    pdf.set_text_color(*muted)
    pdf.cell(width / 2, 5, doc.company)
    pdf.cell(width / 2, 5, doc.validity, align="R")

    return bytes(pdf.output())
