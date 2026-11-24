"""Backend matnlari (xato xabarlari). Kalitlar locales/{uz,ru,en}.json fayllarida."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

SUPPORTED = ("uz", "ru", "en")
DEFAULT = "uz"
_LOCALES_DIR = Path(__file__).parent / "locales"


@lru_cache
def _catalog(lang: str) -> dict[str, str]:
    with (_LOCALES_DIR / f"{lang}.json").open(encoding="utf-8") as fh:
        data: dict[str, str] = json.load(fh)
    return data


def pick_language(accept_language: str | None, fallback: str = DEFAULT) -> str:
    """`Accept-Language` sarlavhasidan qo'llab-quvvatlanadigan birinchi tilni tanlaydi."""
    for part in (accept_language or "").split(","):
        code = part.split(";")[0].strip().lower()[:2]
        if code in SUPPORTED:
            return code
    return fallback if fallback in SUPPORTED else DEFAULT


def translate(key: str, lang: str = DEFAULT) -> str:
    lang = lang if lang in SUPPORTED else DEFAULT
    return _catalog(lang).get(key) or _catalog(DEFAULT).get(key) or key
