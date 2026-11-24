"""Umumiy maydon turlari."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

ContentLanguage = Literal["uz", "ru", "en", "tr", "zh"]


def _localized(value: dict[str, str]) -> dict[str, str]:
    if not value or not any(v.strip() for v in value.values()):
        raise ValueError("kamida bitta tilda matn kerak")
    return {k: v.strip() for k, v in value.items() if v.strip()}


# {"uz": "...", "ru": "...", "en": "..."} — tarjima qilinadigan nomlar (CLAUDE.md 6).
Localized = Annotated[
    dict[ContentLanguage, Annotated[str, StringConstraints(max_length=2000)]],
    AfterValidator(_localized),
]
Code = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9_.-]{0,62}$")]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]
LongText = Annotated[str, StringConstraints(max_length=20000)]
Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Tags = Annotated[list[Tag], Field(max_length=50)]
RawPhone = Annotated[str, StringConstraints(strip_whitespace=True, max_length=40)]
Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, max_length=320, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
    ),
]
CustomFields = Annotated[dict[str, Any], Field(max_length=100)]
Market = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{1,30}$")]
Country = Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")]


class In(BaseModel):
    """Kiruvchi sxema: noma'lum maydon — xato (ommaviy o'zlashtirishga qarshi)."""

    model_config = ConfigDict(extra="forbid")


class Page[T](BaseModel):
    items: list[T]
    next_cursor: str | None = None
