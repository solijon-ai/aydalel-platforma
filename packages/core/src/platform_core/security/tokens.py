"""Access token (qisqa muddatli JWT) va refresh token (tasodifiy, bazada faqat xeshi)."""

from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt

from platform_core.config import get_settings
from platform_core.errors import AuthError

_ALGORITHM = "HS256"


@dataclass(frozen=True, slots=True)
class AccessClaims:
    account_id: UUID
    tenant_id: UUID
    membership_id: UUID
    session_id: UUID


def create_access_token(claims: AccessClaims, *, now: datetime | None = None) -> tuple[str, int]:
    """(token, amal qilish muddati soniyalarda) qaytaradi."""
    settings = get_settings()
    issued = now or datetime.now(UTC)
    ttl = timedelta(minutes=settings.access_token_ttl_minutes)
    payload = {
        "typ": "access",
        "sub": str(claims.account_id),
        "tid": str(claims.tenant_id),
        "mid": str(claims.membership_id),
        "sid": str(claims.session_id),
        "iat": issued,
        "exp": issued + ttl,
    }
    token = jwt.encode(payload, settings.jwt_secret.get_secret_value(), algorithm=_ALGORITHM)
    return token, int(ttl.total_seconds())


def decode_access_token(token: str) -> AccessClaims:
    try:
        payload = jwt.decode(
            token,
            get_settings().jwt_secret.get_secret_value(),
            algorithms=[_ALGORITHM],
            options={"require": ["exp", "iat", "sub", "tid", "mid", "sid"]},
        )
        if payload.get("typ") != "access":
            raise AuthError("auth.unauthorized")
        return AccessClaims(
            account_id=UUID(payload["sub"]),
            tenant_id=UUID(payload["tid"]),
            membership_id=UUID(payload["mid"]),
            session_id=UUID(payload["sid"]),
        )
    except (jwt.PyJWTError, ValueError, KeyError) as exc:
        raise AuthError("auth.unauthorized") from exc


def new_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
