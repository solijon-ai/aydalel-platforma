"""Foydalanuvchiga ko'rinadigan matn uchun son va sana formati (hujjat, bildirishnoma).

Hisob-kitob emas — faqat ko'rsatish: `Decimal` → "12 345,50" (uz, ru) yoki "12,345.50" (en, zh).
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

_DOC_LANGS = ("uz", "ru", "en")
_NBSP = " "
# Kasr nuqta, minglik vergul bilan yoziladigan tillar (panel `lib/money.ts` bilan bir xil).
_DOT_LANGS = ("en", "zh")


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
    group, point = (",", ".") if lang in _DOT_LANGS else (_NBSP, ",")
    grouped = f"{int(whole):,}".replace(",", group)
    return f"{sign}{grouped}{point + frac if frac else ''}"


def fmt_amount(value: Any, lang: str) -> str:
    """Xabar matnidagi summa: «660 000» (butun bo'lsa tiyinsiz), «134 247 461,68».

    Son bo'lmasa (allaqachon formatlangan, "—") — o'zgarishsiz qaytadi.
    """
    try:
        number = Decimal(str(value).strip())
    except (InvalidOperation, ValueError):
        return str(value)
    if not number.is_finite():
        return str(value)
    places = 0 if number == number.to_integral_value() else 2
    return fmt_number(number, lang, places)


def fmt_duration(minutes: Any, lang: str) -> str:
    """Daqiqalar → «8 kun 12 soat» / «3 soat 5 daq» / «12 daq» (tanlangan tilda)."""
    from platform_core.i18n import translate

    try:
        total = max(0, int(Decimal(str(minutes))))
    except (InvalidOperation, ValueError):
        return str(minutes)
    days, rest = divmod(total, 1440)
    hours, mins = divmod(rest, 60)
    if days:
        parts = [("unit.days", days), ("unit.hours", hours)]
    elif hours:
        parts = [("unit.hours", hours), ("unit.minutes", mins)]
    else:
        parts = [("unit.minutes", mins)]
    head, *tail = parts
    shown = [head, *(p for p in tail if p[1])]
    return " ".join(translate(key, lang, {"n": n}) for key, n in shown)


def fmt_date(value: date | None) -> str:
    return f"{value:%d.%m.%Y}" if value else ""
