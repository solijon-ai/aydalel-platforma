"""Xatolarni yagona ko'rinishga keltirish: {"error": {"code", "message", "details"}}.

`code` — barqaror kalit (frontend shunga tayanadi), `message` — foydalanuvchi tilidagi matn.
Ichki tafsilotlar va sirlar javobga chiqmaydi.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from platform_core.errors import AppError
from platform_core.i18n import pick_language, translate

logger = logging.getLogger(__name__)

_HTTP_CODES = {401: "auth.unauthorized", 403: "auth.forbidden", 404: "error.route_not_found"}


def _response(
    request: Request, status: int, code: str, details: dict[str, Any] | None = None
) -> JSONResponse:
    lang = pick_language(request.headers.get("accept-language"))
    body = {"error": {"code": code, "message": translate(code, lang), "details": details or {}}}
    return JSONResponse(body, status_code=status)


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(request: Request, exc: AppError) -> JSONResponse:
        return _response(request, exc.status_code, exc.code, exc.details)

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError) -> JSONResponse:
        # Kiritilgan qiymat qaytarilmaydi (parol yoki token bo'lishi mumkin).
        fields = [
            {"field": ".".join(str(p) for p in err["loc"][1:]), "type": err["type"]}
            for err in exc.errors()
        ]
        return _response(request, 422, "validation.invalid", {"fields": fields})

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = _HTTP_CODES.get(exc.status_code, "error.bad_request")
        return _response(request, exc.status_code, code)

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("kutilmagan xato", extra={"path": request.url.path})
        return _response(request, 500, "error.internal")
