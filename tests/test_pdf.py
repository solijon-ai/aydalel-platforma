"""PDF yaratish: shrift topilishi, yozuv qamrovi, hujjat tarkibi (bazasiz birlik testlari)."""

from __future__ import annotations

from typing import Any

import pytest

from platform_core import pdf
from platform_core.config import get_settings
from platform_core.errors import Conflict
from platform_core.services.documents import QuoteDoc, QuoteLine

_LABELS = (
    "quote",
    "print",
    "date",
    "valid_until",
    "client",
    "item",
    "quantity",
    "price",
    "discount",
    "total",
    "grand_total",
    "offers",
    "manager",
    "subtotal",
    "note",
)


def _doc(**over: Any) -> QuoteDoc:
    base: dict[str, Any] = {
        "lang": "uz",
        "number": "QT-2026-00042",
        "company": "Sinov MChJ",
        "contacts": ["+998 90 123 45 67", "Navoiy, Karmana"],
        "client": "Dilnoza Karimova",
        "client_lines": ["Poytaxt Build", "+998901110102"],
        "manager": "Sardor",
        "date": "27.11.2026",
        "valid_until": "11.12.2026",
        "currency": "USD",
        "lines": [
            QuoteLine(n, "Koʻk saroy granit, 3 sm — шлиф.", "180 m²", "28,00", "0,00", "5 040,00")
            for n in range(1, 4)
        ],
        "subtotal": "15 120,00",
        "discount": "120,00",
        "total": "15 000,00",
        "offers": [("Rang kafolati", "Rang namunaga mos kelmasa almashtiramiz.")],
        "note": "Yetkazish Navoiy shahri ichida bepul.",
        "validity": "Taklif 11.12.2026 gacha amal qiladi",
        "labels": {key: key.capitalize() for key in _LABELS},
    }
    base.update(over)
    return QuoteDoc(**base)


def _require_font() -> None:
    try:
        pdf.font_paths()
    except Conflict:
        pytest.skip("tizimda PDF shrifti yo'q (DejaVu yoki Arial)")


def test_quote_pdf_is_a_real_document_and_long_tables_continue_on_next_page() -> None:
    _require_font()
    one = pdf.quote_pdf(_doc())
    assert one.startswith(b"%PDF-") and one.rstrip().endswith(b"%%EOF")
    # 80 qatorli taklif bir sahifaga sig'maydi — jadval keyingi sahifaga o'tadi, xato bermaydi
    many = _doc(
        lines=[
            QuoteLine(n, f"Granit plitka {n}, 3 sm", "10 m²", "28,00", "0,00", "280,00")
            for n in range(1, 81)
        ]
    )
    assert len(pdf.quote_pdf(many)) > len(one)
    # Chegirmasiz, taklifsiz va izohsiz hujjat ham yaratiladi
    assert pdf.quote_pdf(_doc(discount=None, offers=[], note="", contacts=[])).startswith(b"%PDF-")


def test_missing_font_is_a_clear_conflict(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pdf, "_FONT_CANDIDATES", ())
    monkeypatch.setattr(get_settings(), "pdf_font", "")
    with pytest.raises(Conflict) as exc:
        pdf.quote_pdf(_doc())
    assert exc.value.code == "documents.pdf_font_missing"


def test_script_not_covered_by_font_is_refused_instead_of_printing_boxes() -> None:
    _require_font()
    regular, _ = pdf.font_paths()
    # O'zbek (lotin), rus va turk yozuvi — qamrovda
    pdf._assert_covered("Koʻk saroy — Коммерческое предложение, Türkçe şğı", regular)
    with pytest.raises(Conflict) as exc:
        pdf.quote_pdf(_doc(note="花岗岩板材报价单" * 20))
    assert exc.value.code == "documents.pdf_lang_unsupported"
