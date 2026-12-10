"""Hujjatlardagi raqam va sana formati (mijozga ko'rinadigan matn)."""

from datetime import date
from decimal import Decimal

from platform_core.formatting import doc_lang, fmt_amount, fmt_date, fmt_duration, fmt_number

NBSP = " "


def test_money_uses_locale_separators() -> None:
    assert fmt_number(Decimal("5040"), "uz") == f"5{NBSP}040,00"
    assert fmt_number("1234567.5", "ru") == f"1{NBSP}234{NBSP}567,50"
    assert fmt_number("1234567.5", "en") == "1,234,567.50"
    assert fmt_number("-0.5", "uz") == "-0,50"


def test_quantity_drops_trailing_zeros() -> None:
    assert fmt_number("180.000", "uz", None) == "180"
    assert fmt_number("10.500", "uz", None) == "10,5"
    assert fmt_number("1800", "en", None) == "1,800"


def test_bad_number_is_shown_as_is() -> None:
    assert fmt_number("n/a", "uz") == "n/a"


def test_date_and_language_fallback() -> None:
    assert fmt_date(date(2026, 11, 26)) == "26.11.2026"
    assert fmt_date(None) == ""
    # Tarjimasi yo'q til (tr, zh) — inglizcha: chet ellik xaridor o'zbekchani tushunmaydi.
    assert [doc_lang(x) for x in ("uz", "ru", "en", "tr", "zh")] == ["uz", "ru", "en", "en", "en"]


def test_amount_in_messages_drops_zero_cents() -> None:
    assert fmt_amount("660000.0", "uz") == f"660{NBSP}000"
    assert fmt_amount("134247461.68", "ru") == f"134{NBSP}247{NBSP}461,68"
    assert fmt_amount("134247461.68", "zh") == "134,247,461.68"
    # Son emas yoki allaqachon formatlangan — o'zgarishsiz.
    assert fmt_amount("—", "uz") == "—"
    assert fmt_amount(f"5{NBSP}040,00", "uz") == f"5{NBSP}040,00"


def test_duration_reads_like_speech() -> None:
    assert fmt_duration(12, "uz") == "12 daq"
    assert fmt_duration(185, "uz") == "3 soat 5 daq"
    assert fmt_duration(120, "uz") == "2 soat"
    assert fmt_duration(12254, "uz") == "8 kun 12 soat"
    assert fmt_duration(12254, "ru") == "8 дн 12 ч"
    assert fmt_duration(2880, "en") == "2 d"
    assert fmt_duration("x", "uz") == "x"
