"""Envelope encryption (CLAUDE.md 4.3).

Har bir qiymat o'zining tasodifiy kaliti (DEK) bilan AES-256-GCM da shifrlanadi; DEK esa
master kalit (muhit o'zgaruvchisi yoki KMS) bilan o'raladi. Master kalit almashtirilganda
faqat DEK'lar qayta o'raladi.

Format (base64): versiya(1) | dek_nonce(12) | o'ralgan_dek(48) | nonce(12) | shifrmatn
"""

from __future__ import annotations

import base64
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from platform_core.config import get_settings

_VERSION = b"\x01"
_NONCE = 12
_WRAPPED_DEK = 32 + 16


class DecryptionError(Exception):
    pass


def encrypt(plaintext: str, *, context: str = "") -> str:
    """`context` — qiymat kimga tegishli (masalan "totp:<account_id>"); boshqa joyda ochilmaydi."""
    master = AESGCM(get_settings().master_key_bytes())
    dek = AESGCM.generate_key(bit_length=256)
    dek_nonce, nonce = os.urandom(_NONCE), os.urandom(_NONCE)
    aad = context.encode()
    wrapped = master.encrypt(dek_nonce, dek, aad)
    ciphertext = AESGCM(dek).encrypt(nonce, plaintext.encode(), aad)
    return base64.b64encode(_VERSION + dek_nonce + wrapped + nonce + ciphertext).decode()


def decrypt(token: str, *, context: str = "") -> str:
    try:
        raw = base64.b64decode(token, validate=True)
        if raw[:1] != _VERSION:
            raise DecryptionError("noma'lum format")
        body = raw[1:]
        dek_nonce = body[:_NONCE]
        wrapped = body[_NONCE : _NONCE + _WRAPPED_DEK]
        nonce = body[_NONCE + _WRAPPED_DEK : 2 * _NONCE + _WRAPPED_DEK]
        ciphertext = body[2 * _NONCE + _WRAPPED_DEK :]
        aad = context.encode()
        dek = AESGCM(get_settings().master_key_bytes()).decrypt(dek_nonce, wrapped, aad)
        return AESGCM(dek).decrypt(nonce, ciphertext, aad).decode()
    except (InvalidTag, ValueError) as exc:
        raise DecryptionError("shifrni ochib bo'lmadi") from exc
