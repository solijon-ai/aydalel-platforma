"""Pul hisoblari: faqat Decimal (CLAUDE.md 6, 12). Float ishlatilmaydi."""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Annotated

from pydantic import Field, PlainSerializer

CENT = Decimal("0.01")
ZERO = Decimal("0")

# API'da pul summasi: satr ko'rinishida qaytariladi (JS number aniqligini yo'qotmaslik uchun).
Money = Annotated[
    Decimal,
    Field(max_digits=18, decimal_places=2, ge=Decimal("-9999999999999999.99")),
    PlainSerializer(lambda v: format(v, "f"), return_type=str, when_used="json"),
]
PositiveMoney = Annotated[
    Decimal,
    Field(max_digits=18, decimal_places=2, ge=0),
    PlainSerializer(lambda v: format(v, "f"), return_type=str, when_used="json"),
]
Quantity = Annotated[
    Decimal,
    Field(max_digits=18, decimal_places=3, ge=0),
    PlainSerializer(lambda v: format(v, "f"), return_type=str, when_used="json"),
]
Rate = Annotated[
    Decimal,
    Field(max_digits=18, decimal_places=6, gt=0),
    PlainSerializer(lambda v: format(v, "f"), return_type=str, when_used="json"),
]
Percent = Annotated[
    Decimal,
    Field(max_digits=7, decimal_places=3, ge=0, le=100),
    PlainSerializer(lambda v: format(v, "f"), return_type=str, when_used="json"),
]
Currency = Annotated[str, Field(pattern=r"^[A-Z]{3}$")]


def to_decimal(value: object, default: Decimal = ZERO) -> Decimal:
    if value is None or value == "":
        return default
    if isinstance(value, Decimal):
        return value
    if isinstance(value, float):
        # Excel'dan kelgan son: matn orqali o'tib, ikkilik xatoni olib tashlaymiz.
        value = repr(value)
    try:
        return Decimal(str(value).replace(" ", "").replace(",", "."))
    except InvalidOperation as exc:
        raise ValueError(f"son emas: {value!r}") from exc


def q2(value: Decimal) -> Decimal:
    """2 xonagacha yaxlitlash (bank usuli emas, oddiy: 0.005 → 0.01)."""
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def convert(amount: Decimal, rate_from: Decimal, rate_to: Decimal) -> Decimal:
    """Summani bir valyutadan boshqasiga: kurslar bir xil asosga (UZS) nisbatan berilgan."""
    if rate_to == 0:
        raise ValueError("kurs nol bo'lishi mumkin emas")
    return q2(amount * rate_from / rate_to)


def ratio(numerator: Decimal | int, denominator: Decimal | int) -> Decimal | None:
    """Ulush (0..1, 4 xona). Maxraj nol bo'lsa None — "ma'lumot yo'q" bilan nolni farqlash uchun."""
    if not denominator:
        return None
    return (Decimal(numerator) / Decimal(denominator)).quantize(Decimal("0.0001"))
