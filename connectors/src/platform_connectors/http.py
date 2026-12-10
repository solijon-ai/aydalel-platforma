"""Umumiy HTTP qatlami: vaqt chegarasi, qayta urinish (exponential backoff), sirsiz xatolar."""

from __future__ import annotations

import asyncio
import logging
import random
from collections.abc import Mapping
from typing import Any

import httpx

logger = logging.getLogger(__name__)

_transport: httpx.AsyncBaseTransport | None = None
RETRY_STATUSES = {408, 425, 429, 500, 502, 503, 504}


class ConnectorError(Exception):
    """Ulagich xatosi. Matnda token, parol yoki URL so'rov parametrlari bo'lmaydi."""

    def __init__(
        self, provider: str, code: str, status: int | None = None, detail: str | None = None
    ) -> None:
        self.provider = provider
        self.code = code
        self.status = status
        # Tashxis uchun: tarmoq xatosining turi (`ConnectTimeout`, `ConnectError`...) — sirsiz.
        self.detail = detail
        super().__init__(
            f"{provider}: {code}"
            + (f" (HTTP {status})" if status else "")
            + (f" [{detail}]" if detail else "")
        )


def set_transport(transport: httpx.AsyncBaseTransport | None) -> None:
    """Testlar uchun: barcha ulagichlar shu transport orqali "tashqariga" chiqadi."""
    global _transport
    _transport = transport


def client(timeout: float = 20.0) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=_transport,
        timeout=httpx.Timeout(timeout, connect=10.0),
        headers={"User-Agent": "business-platform/0.1"},
        follow_redirects=False,
    )


async def request(
    provider: str,
    method: str,
    url: str,
    *,
    attempts: int = 3,
    base_delay: float = 0.5,
    params: Mapping[str, Any] | None = None,
    json: Any = None,
    data: Any = None,
    files: Any = None,
    headers: Mapping[str, str] | None = None,
    timeout: float = 20.0,  # noqa: ASYNC109 - httpx vaqt chegarasi
) -> httpx.Response:
    last_status: int | None = None
    last_error: str | None = None
    for attempt in range(1, attempts + 1):
        try:
            async with client(timeout) as http:
                response = await http.request(
                    method,
                    url,
                    params=params,
                    json=json,
                    data=data,
                    files=files,
                    headers=headers,
                )
        except httpx.TransportError as exc:
            last_status = None
            last_error = type(exc).__name__
            logger.warning(
                "ulagich tarmoq xatosi", extra={"provider": provider, "error": type(exc).__name__}
            )
        else:
            if response.status_code not in RETRY_STATUSES:
                return response
            last_status = response.status_code
            last_error = None
        if attempt < attempts:
            delay = base_delay * (2 ** (attempt - 1)) * (1 + random.random() / 2)  # noqa: S311
            await asyncio.sleep(delay)
    raise ConnectorError(provider, "unavailable", last_status, last_error)


def ensure_ok(provider: str, response: httpx.Response) -> Any:
    if response.status_code >= 400:
        raise ConnectorError(provider, "rejected", response.status_code)
    try:
        return response.json()
    except ValueError as exc:
        raise ConnectorError(provider, "bad_response", response.status_code) from exc
