"""So'rov konteksti: audit va loglar kim qayerdan murojaat qilganini shu yerdan oladi."""

from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class RequestContext:
    request_id: str | None = None
    ip: str | None = None
    user_agent: str | None = None


_EMPTY = RequestContext()  # o'zgarmas (frozen), shuning uchun umumiy standart qiymat xavfsiz
_current: ContextVar[RequestContext] = ContextVar("request_context", default=_EMPTY)


def get_request_context() -> RequestContext:
    return _current.get()


def set_request_context(ctx: RequestContext) -> None:
    _current.set(ctx)
