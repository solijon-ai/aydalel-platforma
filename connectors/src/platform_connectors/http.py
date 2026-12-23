"""Umumiy HTTP qatlami: vaqt chegarasi, qayta urinish (exponential backoff), sirsiz xatolar."""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import random
import socket
from collections.abc import Mapping
from typing import Any
from urllib.parse import urlsplit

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


def _is_public_ip(value: str) -> bool:
    try:
        return ipaddress.ip_address(value).is_global
    except ValueError:
        return False


async def assert_public_url(provider: str, url: str) -> None:
    """Kompaniya o'zi kiritgan manzil (tender manbasi va h.k.) faqat internetdagi https sayt bo'lsin.

    SSRF himoyasi: `http://storage:8888`, `http://api:8000`, `169.254.169.254`, `localhost`,
    xususiy tarmoq (10.x, 192.168.x) va shunga o'xshash ichki manzillarga so'rov yuborilmaydi.
    Domen nomi IP'ga aylantirilib tekshiriladi (ichki IP'ga ko'rsatgan domen ham rad etiladi).
    Testlarda (soxta transport) DNS so'ralmaydi — faqat sxema va IP-literal tekshiriladi.
    """
    parts = urlsplit(url)
    host = (parts.hostname or "").rstrip(".").lower()
    if parts.scheme != "https" or not host or parts.username or parts.password:
        raise ConnectorError(provider, "unsafe_url")
    try:
        ipaddress.ip_address(host)
    except ValueError:
        literal = False
    else:
        literal = True
    if literal:
        if not _is_public_ip(host):
            raise ConnectorError(provider, "unsafe_url")
        return
    if "." not in host or host.endswith((".local", ".internal", ".localhost")):
        raise ConnectorError(provider, "unsafe_url")
    if _transport is not None:
        return
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(
            host, parts.port or 443, type=socket.SOCK_STREAM
        )
    except OSError as exc:
        raise ConnectorError(provider, "network", detail=type(exc).__name__) from exc
    if not infos or not all(_is_public_ip(str(info[4][0])) for info in infos):
        raise ConnectorError(provider, "unsafe_url")


def _proxy(provider: str, url: str | None) -> httpx.Proxy | None:
    """Oraliq server manzili. Xato yozilgan bo'lsa — `bad_proxy` (manzil matnga chiqmaydi: parol bor)."""
    if not url:
        return None
    try:
        proxy = httpx.Proxy(url)
    except (ValueError, httpx.InvalidURL):
        raise ConnectorError(provider, "bad_proxy") from None
    if proxy.url.scheme not in ("http", "https") or not proxy.url.host:
        raise ConnectorError(provider, "bad_proxy")
    return proxy


def client(timeout: float = 20.0, proxy: httpx.Proxy | None = None) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=_transport,
        # Testdagi soxta transport ustun: aks holda httpx haqiqiy proksiga ulanardi
        proxy=proxy if _transport is None else None,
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
    proxy: str | None = None,
) -> httpx.Response:
    via = _proxy(provider, proxy)
    last_status: int | None = None
    last_error: str | None = None
    for attempt in range(1, attempts + 1):
        try:
            async with client(timeout, via) as http:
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
