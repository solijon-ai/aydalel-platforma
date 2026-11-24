"""Telefon raqamlarini E.164 ko'rinishiga keltirish (dublikatlarni topish shunga tayanadi).

Kutubxonasiz, sodda qoida: raqamlardan boshqa belgilar olib tashlanadi; mamlakat kodi
bo'lmasa tenantning standart kodi qo'shiladi (Aydalel: 998). To'liq tekshiruv
(operator kodlari) kerak bo'lsa `phonenumbers` ga o'tiladi.
"""

from __future__ import annotations

import re

from platform_core.errors import ValidationFailed

_DIGITS = re.compile(r"\D+")
E164 = re.compile(r"^\+[1-9][0-9]{6,14}$")

# Mahalliy raqam uzunligi (mamlakat kodisiz) — qisqa raqamga kod qo'shish uchun.
_NATIONAL_LENGTH = {"998": 9, "7": 10, "90": 10, "86": 11, "1": 10, "44": 10, "49": 11}


def normalize_phone(raw: str | None, default_country_code: str = "998") -> str | None:
    """'+998 (90) 123-45-67', '90 123 45 67', '998901234567' → '+998901234567'.

    Bo'sh qiymat → None. Tanib bo'lmaydigan raqam → ValidationFailed("validation.phone").
    """
    if raw is None:
        return None
    text = raw.strip()
    if not text:
        return None
    has_plus = text.startswith("+")
    digits = _DIGITS.sub("", text)
    if text.startswith("00"):
        digits, has_plus = digits[2:], True
    if not has_plus:
        national = _NATIONAL_LENGTH.get(default_country_code)
        if national is not None and len(digits) == national:
            digits = default_country_code + digits
        elif national is not None and len(digits) == national + 1 and digits.startswith("8"):
            digits = default_country_code + digits[1:]
    candidate = "+" + digits
    if not E164.match(candidate):
        raise ValidationFailed("validation.phone")
    return candidate


def try_normalize_phone(raw: str | None, default_country_code: str = "998") -> str | None:
    try:
        return normalize_phone(raw, default_country_code)
    except ValidationFailed:
        return None


def mask_phone(phone: str) -> str:
    return phone[:4] + "*" * max(len(phone) - 6, 0) + phone[-2:] if len(phone) > 6 else "***"
