"""Foydalanuvchiga ko'rinadigan matn uchun son va sana formati (hujjat, bildirishnoma).

Hisob-kitob emas — faqat ko'rsatish: `Decimal` → "12 345,50" (uz, ru) yoki "12,345.50" (en).
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

_DOC_LANGS = ("uz", "ru", "en")
_NBSP = "\u00a0"


def doc_lang(lang: str) -> str:
    """Hujjat matnlari tili: tarjimasi yo'q til (tr, zh) uchun inglizcha — chet ellik xaridorga."""
    return lang if lang in _DOC_LANGS else "en"


def fmt_number(value: Any, lang: str, places: int | None = 2) -> str:
    """`12345.5` → «12 345,50» (uz, ru) yoki «12,345.50» (en). `places=None` — ortiqcha nollarsiz."""
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return str(value)
    if places is None:
        text = format(number.normalize(), "f")
    else:
        text = format(number.quantize(Decimal(1).scaleb(-places)), "f")
    sign = "-" if text.startswith("-") else ""
    whole, _, frac = text.lstrip("-").partition(".")
    group, point = (",", ".") if lang == "en" else (_NBSP, ",")
    grouped = f"{int(whole):,}".replace(",", group)
    return f"{sign}{grouped}{point + frac if frac else ''}"


def fmt_date(value: date | None) -> str:
    return f"{value:%d.%m.%Y}" if value else ""
