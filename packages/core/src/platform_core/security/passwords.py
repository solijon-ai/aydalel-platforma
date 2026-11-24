"""Parollar: argon2id (CLAUDE.md 4.2)."""

from __future__ import annotations

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from platform_core.errors import ValidationFailed

MIN_LENGTH = 10
_hasher = PasswordHasher()
# Mavjud bo'lmagan login uchun ham bir xil vaqt sarflansin (login bor-yo'qligi bilinmasin).
_DUMMY_HASH = _hasher.hash("timing-equalizer-not-a-real-password")


def hash_password(password: str) -> str:
    if len(password) < MIN_LENGTH:
        raise ValidationFailed("validation.password_weak")
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)
