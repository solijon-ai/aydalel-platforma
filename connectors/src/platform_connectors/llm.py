"""LLM ulagichi (Claude, rasmiy Anthropic SDK orqali).

- Model: `claude-opus-5-5` (o'zgartirish — tenant ulanish sozlamasida `model`).
- Fikrlash adaptiv (Opus 5.5 da standart), chuqurlik `effort` bilan boshqariladi.
- Javob formati — JSON sxema (`output_config.format`): natija doim tekshiriladi.
- Xavfsizlik klassifikatori rad etsa (`stop_reason: refusal`) — server tomonida boshqa modelga
  avtomatik o'tish yoqilgan (`fallbacks: "default"`); baribir rad bo'lsa `refused=True`.
- Kalit argument sifatida keladi va logga, xato matniga chiqmaydi. Ma'lumot o'qitishga
  ishlatilmaydigan shartlar — Anthropic tijorat shartlari (CLAUDE.md 2).
"""

from __future__ import annotations

import json
import time
from collections.abc import Awaitable, Callable
from typing import Any

import anthropic

from platform_connectors.http import ConnectorError
from platform_core.schemas.ai import LlmResult

PROVIDER = "llm"
DEFAULT_MODEL = "claude-opus-5-5"
_FALLBACK_BETA = "server-side-fallback-2026-07-01"

Backend = Callable[..., Awaitable[LlmResult]]
_backend: Backend | None = None


def set_backend(backend: Backend | None) -> None:
    """Testlar uchun: haqiqiy API o'rniga soxta javob beruvchi."""
    global _backend
    _backend = backend


async def complete(
    api_key: str,
    *,
    system: str,
    user: str,
    schema: dict[str, Any] | None = None,
    effort: str = "medium",
    max_tokens: int = 4000,
    model: str | None = None,
) -> LlmResult:
    if _backend is not None:
        return await _backend(system=system, user=user, schema=schema, effort=effort)
    if not api_key:
        raise ConnectorError(PROVIDER, "not_configured")
    client = anthropic.AsyncAnthropic(api_key=api_key, max_retries=2, timeout=90.0)
    output_config: dict[str, Any] = {"effort": effort}
    if schema is not None:
        output_config["format"] = {"type": "json_schema", "schema": schema}
    started = time.monotonic()
    try:
        response = await client.beta.messages.create(  # type: ignore[call-overload]
            model=model or DEFAULT_MODEL,
            max_tokens=max_tokens,
            system=system,
            messages=[{"role": "user", "content": user}],
            output_config=output_config,
            betas=[_FALLBACK_BETA],
            fallbacks="default",
        )
    except anthropic.RateLimitError as exc:
        raise ConnectorError(PROVIDER, "rate_limited", 429) from exc
    except anthropic.APIStatusError as exc:
        raise ConnectorError(PROVIDER, "rejected", exc.status_code) from exc
    except anthropic.APIConnectionError as exc:
        raise ConnectorError(PROVIDER, "unavailable") from exc
    finally:
        await client.close()
    latency = int((time.monotonic() - started) * 1000)
    usage = response.usage
    if response.stop_reason == "refusal":
        return LlmResult(
            text="",
            data=None,
            refused=True,
            stop_reason="refusal",
            model=response.model,
            input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens,
            latency_ms=latency,
        )
    text = next((block.text for block in response.content if block.type == "text"), "")
    data = None
    if schema is not None and text:
        try:
            data = json.loads(text)
        except ValueError as exc:
            raise ConnectorError(PROVIDER, "bad_json") from exc
    return LlmResult(
        text=text,
        data=data,
        refused=False,
        stop_reason=str(response.stop_reason),
        model=response.model,
        input_tokens=usage.input_tokens,
        output_tokens=usage.output_tokens,
        latency_ms=latency,
    )
