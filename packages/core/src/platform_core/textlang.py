"""Matn tilini taxminiy aniqlash (tarjima kerakmi — shuni bilish uchun).

Aniq aniqlash LLM bilan (tarjima paytida). Bu yerda arzon evristika: yozuv tizimi va
xarakterli harflar. Natija: uz | ru | en | tr | zh | None.
"""

from __future__ import annotations

import re

_CJK = re.compile(r"[一-鿿]")
_CYRILLIC = re.compile(r"[Ѐ-ӿ]")
_UZ_CYRILLIC = re.compile(r"[ўқғҳЎҚҒҲ]")
_TURKISH = re.compile(r"[çğışöüÇĞİŞÖÜ]")
_UZ_LATIN = re.compile(r"(o['ʻ‘’`]|g['ʻ‘’`]|\bsh|\bch|\bmen\b|\bsiz\b|\bva\b|\bbor\b|\bnarx)", re.I)
_EN_WORDS = re.compile(r"\b(the|and|price|please|hello|how|what|is|are|you)\b", re.I)


def detect_language(text: str) -> str | None:
    sample = text[:1000]
    if not sample.strip():
        return None
    if _CJK.search(sample):
        return "zh"
    if _CYRILLIC.search(sample):
        return "uz" if _UZ_CYRILLIC.search(sample) else "ru"
    if _TURKISH.search(sample) and not _UZ_LATIN.search(sample):
        return "tr"
    if _UZ_LATIN.search(sample):
        return "uz"
    if _EN_WORDS.search(sample):
        return "en"
    return None
