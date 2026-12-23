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


# Turk/ozarbayjon klaviaturasida yozilgan o'zbekcha lotin matn ("Yöl bordyurı"): buyurtmachilar
# portalga shunday kiritadi. O'zbek lotin alifbosida bu harflar yo'q — mos o'zbek harflariga.
_TURKIC_TO_UZ = {
    "ö": "o'",
    "Ö": "O'",
    "ğ": "g'",
    "Ğ": "G'",
    "ı": "i",
    "İ": "I",
    "ü": "u",
    "Ü": "U",
    "ş": "sh",
    "Ş": "Sh",
    "ç": "ch",
    "Ç": "Ch",
    "ə": "a",
    "Ə": "A",
}
_TURKIC = re.compile("[" + "".join(_TURKIC_TO_UZ) + "]")


# Lotin so'z ichiga tushib qolgan kirill harflar ("TOSHKЕNT" — "Е" kirillcha): ko'zga bir xil,
# lekin qidiruv va hudud filtri topmaydi.
_LOOKALIKE = str.maketrans("АВЕКМНОРСТХаеорсх", "ABEKMHOPCTXaeopcx")
_LATIN_LOOKALIKES = set("ABEKMHOPCTXaeopcx")
_LETTERS = re.compile(r"[A-Za-zЀ-ӿ]+")


def _fix_mixed_word(match: re.Match[str]) -> str:
    word = match.group(0)
    latin = {c for c in word if c.isascii()}
    cyrillic = {c for c in word if not c.isascii()}
    # Aniq lotincha so'z bo'lsagina: boshqa yozuvda o'xshashi yo'q kamida bitta lotin harfi bor
    # va hamma kirill harflarning lotincha egizagi bor. Aks holda ("МОСT") tegilmaydi.
    if not cyrillic or not latin - _LATIN_LOOKALIKES:
        return word
    fixed = word.translate(_LOOKALIKE)
    return fixed if fixed.isascii() else word


def fix_uz_latin(text: str) -> str:
    """O'zbekcha lotin matndagi begona harflarni o'zbek lotin harflariga almashtiradi.

    "Yöl bordyurı" → "Yo'l bordyuri", "TOSHKЕNT" (kirillcha "Е") → "TOSHKENT". Butun kirill va
    boshqa yozuvga tegmaydi. Butun so'z katta harfda bo'lsa ikki harfli almashtirish ham katta:
    "ŞAHAR" → "SHAHAR".
    """
    text = _LETTERS.sub(_fix_mixed_word, text)
    if not _TURKIC.search(text):
        return text

    def replace(match: re.Match[str]) -> str:
        char = match.group(0)
        out = _TURKIC_TO_UZ[char]
        if len(out) > 1 and out[1].isalpha() and text[match.end() : match.end() + 1].isupper():
            out = out.upper()
        return out

    return _TURKIC.sub(replace, text)
