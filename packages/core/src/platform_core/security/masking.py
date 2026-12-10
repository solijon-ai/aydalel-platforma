"""Log va audit uchun maskalash: sirlar butunlay, shaxsiy ma'lumot qisman yashiriladi."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

MASK = "***"

_SECRET_PARTS = ("password", "secret", "token", "totp", "api_key", "authorization", "init_data")
# Maxfiy moliyaviy maydonlar (tannarx, marja, foyda) — yagona ro'yxat (CLAUDE.md 4.2, 4.4).
# API serializer (`resources.SENSITIVE_FIELDS`) shu to'plamni ishlatadi; audit, log va hodisa
# yozuvlarida qiymati ko'rinmaydi (audit.read egasida `finance.view_margin` bo'lmasligi mumkin).
SENSITIVE_FINANCE_FIELDS = frozenset(
    {
        "cost_price",
        "cost_amount",
        "cost_base",
        "unit_cost",
        "margin",
        "margin_pct",
        "profit",
        "profit_amount",
        "profit_base",
        "min_price",
        "lifetime_profit_base",
        "profit_estimate",
    }
)
_SENSITIVE_KEYS = SENSITIVE_FINANCE_FIELDS
_PHONE_KEYS = frozenset({"phone", "phone_number", "tel"})
_EMAIL_KEYS = frozenset({"email"})
# Shaxsiy ma'lumot — auditda qiymati ko'rinmaydi (faqat o'zgargani)
_PERSONAL_KEYS = frozenset({"birth_date"})


def mask_phone(value: str) -> str:
    digits = value.strip()
    if len(digits) <= 6:
        return MASK
    return f"{digits[:4]}{'*' * (len(digits) - 6)}{digits[-2:]}"


def mask_email(value: str) -> str:
    local, sep, domain = value.partition("@")
    if not sep:
        return MASK
    return f"{local[:1]}{MASK}@{domain}"


def _mask_value(key: str, value: Any) -> Any:
    lowered = key.lower()
    if value is None:
        return None
    if (
        lowered in _SENSITIVE_KEYS
        or lowered in _PERSONAL_KEYS
        or any(part in lowered for part in _SECRET_PARTS)
    ):
        return MASK
    if isinstance(value, Mapping):
        return mask_mapping(value)
    if isinstance(value, list | tuple):
        return [_mask_value(key, item) for item in value]
    if isinstance(value, str):
        if lowered in _PHONE_KEYS:
            return mask_phone(value)
        if lowered in _EMAIL_KEYS:
            return mask_email(value)
    return value


def mask_mapping(data: Mapping[str, Any]) -> dict[str, Any]:
    return {key: _mask_value(key, value) for key, value in data.items()}
