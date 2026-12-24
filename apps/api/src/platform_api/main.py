"""API ilovasi. Bu yerda biznes mantiq yo'q: endpointlar `platform_core.services` ni chaqiradi."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from redis.asyncio import Redis

from platform_api.crud import all_resource_routers
from platform_api.errors import register_error_handlers
from platform_api.middleware import RequestContextMiddleware
from platform_api.routers import (
    audit,
    auth,
    crm,
    finance,
    furniture,
    health,
    houses,
    inbox,
    marketing,
    me,
    members,
    panel,
    platform,
    platform_admin,
    public,
    radar,
    reports,
    roles,
    sales,
    search,
    tenant,
    webhooks,
    yard,
)
from platform_core.config import get_settings
from platform_core.db.session import default_engine
from platform_core.logging import configure_logging
from platform_core.observability import init_sentry
from platform_core.security.ratelimit import MemoryRateLimiter, RedisRateLimiter


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging()
    init_sentry("api")  # SENTRY_DSN + sentry_sdk bo'lsa; aks holda no-op

    redis: Redis | None = None if settings.env == "test" else Redis.from_url(settings.redis_url)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        if redis is not None:
            await redis.aclose()
        await default_engine().dispose()

    docs = settings.env != "prod"
    app = FastAPI(
        title="Biznes boshqaruv platformasi API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if docs else None,
    )
    app.state.rate_limiter = RedisRateLimiter(redis) if redis is not None else MemoryRateLimiter()

    # Tartib: oxirgi qo'shilgan middleware birinchi ishlaydi.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "Accept-Language", "X-Request-ID"],
    )
    app.add_middleware(
        RequestContextMiddleware,
        trusted_proxy_count=settings.trusted_proxy_count,
        hsts=settings.cookie_secure,
    )
    register_error_handlers(app)

    v1 = APIRouter(prefix="/api/v1")
    # Maxsus endpointlar umumiy CRUD'dan OLDIN: `/deals/kanban` `/deals/{id}` ga tushmasin.
    for module in (
        auth,
        me,
        tenant,
        members,
        roles,
        audit,
        crm,
        inbox,
        webhooks,
        public,
        finance,
        furniture,
        yard,
        sales,
        marketing,
        radar,
        panel,
        search,
        houses,
        reports,
        platform,
        platform_admin,
    ):
        v1.include_router(module.router)
    for resource_router in all_resource_routers():
        v1.include_router(resource_router)
    app.include_router(health.router)
    app.include_router(v1)
    return app


app = create_app()
