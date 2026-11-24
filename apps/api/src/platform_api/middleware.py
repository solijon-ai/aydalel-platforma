"""So'rov konteksti (ID, IP, qurilma) va xavfsizlik sarlavhalari."""

from __future__ import annotations

import re
from uuid import uuid4

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from platform_core.context import RequestContext, set_request_context

_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp, *, trusted_proxy_count: int = 0, hsts: bool = True) -> None:
        self.app = app
        self.trusted_proxy_count = trusted_proxy_count
        self.hsts = hsts

    def _client_ip(self, scope: Scope, headers: Headers) -> str | None:
        # X-Forwarded-For ni mijoz o'zi yoza oladi: faqat ishonchli proksilar qo'shgan
        # o'ngdan N-chi qiymat olinadi.
        if self.trusted_proxy_count > 0:
            forwarded = [p.strip() for p in headers.get("x-forwarded-for", "").split(",") if p]
            if len(forwarded) >= self.trusted_proxy_count:
                return forwarded[-self.trusted_proxy_count]
        client = scope.get("client")
        return client[0] if client else None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        incoming_id = headers.get("x-request-id", "")
        request_id = incoming_id if _REQUEST_ID.match(incoming_id) else uuid4().hex
        user_agent = headers.get("user-agent")
        set_request_context(
            RequestContext(
                request_id=request_id,
                ip=self._client_ip(scope, headers),
                user_agent=user_agent[:300] if user_agent else None,
            )
        )

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                response_headers = MutableHeaders(scope=message)
                response_headers["X-Request-ID"] = request_id
                response_headers["X-Content-Type-Options"] = "nosniff"
                response_headers["X-Frame-Options"] = "DENY"
                response_headers["Referrer-Policy"] = "no-referrer"
                response_headers.setdefault("Cache-Control", "no-store")
                if self.hsts:
                    response_headers["Strict-Transport-Security"] = (
                        "max-age=31536000; includeSubDomains"
                    )
            await send(message)

        await self.app(scope, receive, send_with_headers)
