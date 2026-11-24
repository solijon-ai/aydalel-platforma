"""AI, fayllar va obuna sxemalari."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, Field

from platform_core.money import Currency, PositiveMoney
from platform_core.schemas.common import Code, In, Localized


@dataclass(frozen=True, slots=True)
class LlmResult:
    """LLM javobi (ulagichdan): matn, JSON (sxema bo'lsa), rad etildimi, tokenlar."""

    text: str
    data: dict[str, Any] | None
    refused: bool
    stop_reason: str
    model: str
    input_tokens: int
    output_tokens: int
    latency_ms: int = 0


# Mijozlar boti (7.3) javob sxemasi — model faqat shu ko'rinishda javob beradi.
ASSISTANT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "reply": {"type": "string"},
        "handoff": {"type": "boolean"},
        "handoff_reason": {
            "type": "string",
            "enum": [
                "none",
                "design_help",
                "return_request",
                "human_requested",
                "low_confidence",
                "complaint",
                "other",
            ],
        },
        "confidence": {"type": "number"},
        "language": {"type": "string"},
        "collected": {
            "type": "object",
            "properties": {
                "phone": {"type": "string"},
                "area_m2": {"type": "string"},
                "thickness_cm": {"type": "string"},
                "address": {"type": "string"},
                "product_sku": {"type": "string"},
            },
            "required": ["phone", "area_m2", "thickness_cm", "address", "product_sku"],
            "additionalProperties": False,
        },
        "summary": {"type": "string"},
    },
    "required": [
        "reply",
        "handoff",
        "handoff_reason",
        "confidence",
        "language",
        "collected",
        "summary",
    ],
    "additionalProperties": False,
}

WEEKLY_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "result": {"type": "string"},
        "problems": {"type": "array", "items": {"type": "string"}},
        "recommendations": {"type": "array", "items": {"type": "string"}},
        "ads": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "source": {"type": "string"},
                    "action": {"type": "string", "enum": ["scale", "keep", "fix", "stop"]},
                    "why": {"type": "string"},
                },
                "required": ["source", "action", "why"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["result", "problems", "recommendations", "ads"],
    "additionalProperties": False,
}

CALL_SCORE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "score": {"type": "integer"},
        "steps": {
            "type": "object",
            "properties": {
                k: {"type": "boolean"}
                for k in (
                    "clarify",
                    "label",
                    "overview",
                    "sell_vacation",
                    "explain_concerns",
                    "reinforce",
                )
            },
            "required": [
                "clarify",
                "label",
                "overview",
                "sell_vacation",
                "explain_concerns",
                "reinforce",
            ],
            "additionalProperties": False,
        },
        "advice": {"type": "string"},
        "summary": {"type": "string"},
    },
    "required": ["score", "steps", "advice", "summary"],
    "additionalProperties": False,
}

TENDER_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "need": {"type": "string"},
        "volume": {"type": "string"},
        "deadline": {"type": "string"},
        "profit_estimate": {"type": "string"},
        "score": {"type": "integer"},
        "reasons": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["need", "volume", "deadline", "profit_estimate", "score", "reasons"],
    "additionalProperties": False,
}

TRANSLATE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {"language": {"type": "string"}, "translation": {"type": "string"}},
    "required": ["language", "translation"],
    "additionalProperties": False,
}


class PlanIn(In):
    code: Code
    name: Localized
    price_monthly: PositiveMoney
    currency: Currency = "USD"
    limits: dict[str, Any] = Field(default_factory=dict)
    active: bool = True


class SubscriptionIn(In):
    plan_code: Code
    status: Literal["trial", "active", "past_due", "canceled"] = "trial"
    seats: int | None = Field(default=None, ge=1, le=10000)


class AskIn(In):
    question: str = Field(min_length=3, max_length=2000)


class AskOut(BaseModel):
    answer: str
    sources: list[str] = Field(default_factory=list)
