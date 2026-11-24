"""Ikki bosqichli tasdiqlash (TOTP, RFC 6238)."""

from __future__ import annotations

import pyotp


def new_secret() -> str:
    return str(pyotp.random_base32())


def provisioning_uri(secret: str, *, account_label: str, issuer: str) -> str:
    return str(pyotp.TOTP(secret).provisioning_uri(name=account_label, issuer_name=issuer))


def verify(secret: str, code: str) -> bool:
    cleaned = code.replace(" ", "")
    if not (cleaned.isdigit() and len(cleaned) == 6):
        return False
    # valid_window=1: soat ±30 soniya farq qilsa ham qabul qilinadi.
    return bool(pyotp.TOTP(secret).verify(cleaned, valid_window=1))


def current_code(secret: str) -> str:
    return str(pyotp.TOTP(secret).now())
