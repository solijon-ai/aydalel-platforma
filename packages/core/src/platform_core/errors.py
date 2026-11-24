"""Ilova xatolari. `code` — i18n kaliti (locales/*.json), matn kodga yozilmaydi."""

from __future__ import annotations

from typing import Any


class AppError(Exception):
    status_code = 400
    default_code = "error.bad_request"

    def __init__(self, code: str | None = None, *, details: dict[str, Any] | None = None) -> None:
        self.code = code or self.default_code
        self.details = details or {}
        super().__init__(self.code)


class AuthError(AppError):
    status_code = 401
    default_code = "auth.unauthorized"


class PermissionDenied(AppError):
    status_code = 403
    default_code = "auth.forbidden"


class NotFound(AppError):
    status_code = 404
    default_code = "error.not_found"


class Conflict(AppError):
    status_code = 409
    default_code = "error.conflict"


class ValidationFailed(AppError):
    status_code = 422
    default_code = "validation.invalid"


class RateLimited(AppError):
    status_code = 429
    default_code = "error.rate_limited"
