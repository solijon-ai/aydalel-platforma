"""Backend matnlari (xato xabarlari, xabarnomalar). Kalitlar locales/{uz,ru,en,zh}.json da."""

from __future__ import annotations

import json
from collections.abc import Mapping
from functools import lru_cache
from pathlib import Path

SUPPORTED = ("uz", "ru", "en", "zh")
DEFAULT = "uz"
_LOCALES_DIR = Path(__file__).parent / "locales"


@lru_cache
def _catalog(lang: str) -> dict[str, str]:
    with (_LOCALES_DIR / f"{lang}.json").open(encoding="utf-8") as fh:
        data: dict[str, str] = json.load(fh)
    return data


def catalog_keys(lang: str) -> set[str]:
    return set(_catalog(lang))


def pick_language(accept_language: str | None, fallback: str = DEFAULT) -> str:
    """`Accept-Language` sarlavhasidan qo'llab-quvvatlanadigan birinchi tilni tanlaydi."""
    for part in (accept_language or "").split(","):
        code = part.split(";")[0].strip().lower()[:2]
        if code in SUPPORTED:
            return code
    return fallback if fallback in SUPPORTED else DEFAULT


class _SafeParams(dict[str, object]):
    def __missing__(self, key: str) -> str:
        return "{" + key + "}"


def translate(key: str, lang: str = DEFAULT, params: Mapping[str, object] | None = None) -> str:
    lang = lang if lang in SUPPORTED else DEFAULT
    text = _catalog(lang).get(key) or _catalog(DEFAULT).get(key) or key
    if params:
        text = text.format_map(_SafeParams(params))
    return text


def localized(value: Mapping[str, str] | None, lang: str = DEFAULT) -> str:
    """Tarjima qilinadigan nom ({"uz": ..., "ru": ...}) dan kerakli tildagisi."""
    if not value:
        return ""
    # Xorijiy tillarda (en, tr, zh) tarjima bo'lmasa — avval inglizcha: chet ellik xaridorga
    # o'zbekchadan ko'ra tushunarli. O'zbek va rus tillarida — asosiy til.
    chain = (lang, "en", DEFAULT) if lang not in (DEFAULT, "ru") else (lang, DEFAULT)
    for code in chain:
        if value.get(code):
            return value[code]
    return next(iter(value.values()), "")
