"""Testlar haqiqiy PostgreSQL'da (`platform_test` bazasi) ishlaydi: RLS'ni soxta baza bilan
tekshirib bo'lmaydi. Baza va Redis: `make infra`.

Har sessiya boshida migratsiya pastga va yuqoriga yurgiziladi — `downgrade` ham sinaladi.
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from pathlib import Path

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]
_file_env = {**dotenv_values(ROOT / ".env.example"), **dotenv_values(ROOT / ".env")}


def _setting(name: str) -> str:
    value = os.environ.get(name) or _file_env.get(name)
    if not value:
        raise RuntimeError(f"{name} topilmadi: .env.example dan .env yarating")
    return value


def _test_database(url: str) -> str:
    # TEST_DB_NAME — parallel ishlash uchun alohida test bazasi (standart: platform_test)
    return url.rsplit("/", 1)[0] + "/" + os.environ.get("TEST_DB_NAME", "platform_test")


# Sozlamalar import qilinishidan OLDIN o'rnatiladi.
os.environ.update(
    {
        "ENV": "test",
        "DATABASE_URL": _test_database(_setting("DATABASE_URL")),
        "DATABASE_OWNER_URL": _test_database(_setting("DATABASE_OWNER_URL")),
        "DATABASE_WORKER_URL": _test_database(_setting("DATABASE_WORKER_URL")),
        "JWT_SECRET": _setting("JWT_SECRET"),
        "MASTER_KEY": _setting("MASTER_KEY"),
        "STAFF_BOT_TOKEN": "1234567890:TEST-ONLY-NOT-A-REAL-BOT-TOKEN",
        "CORS_ORIGINS": '["http://testserver"]',
        "COOKIE_SECURE": "false",
        "TRUSTED_PROXY_COUNT": "0",
        "AUTH_RATE_LIMIT_PER_MINUTE": "100000",
        "REFRESH_RATE_LIMIT_PER_MINUTE": "100000",
        "SEED_DEMO_PASSWORD": "seed-demo-password-for-tests",
    }
)

import httpx  # noqa: E402
import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncEngine  # noqa: E402

import platform_workers.handlers  # noqa: E402, F401 - tashqi tizim obunachilari
from platform_core.config import get_settings  # noqa: E402
from platform_core.db.session import create_engine  # noqa: E402

ClientFactory = Callable[[], AbstractAsyncContextManager[httpx.AsyncClient]]


@pytest.fixture(scope="session", autouse=True)
def _database() -> None:
    config = Config(str(ROOT / "alembic.ini"))
    config.set_main_option("script_location", str(ROOT / "packages" / "core" / "migrations"))
    # Yangi (bo'sh) bazada ham downgrade haqiqatan yurishi uchun: avval head, keyin base, yana head.
    command.upgrade(config, "head")
    command.downgrade(config, "base")
    command.upgrade(config, "head")


@pytest.fixture(scope="session")
async def owner_engine() -> AsyncIterator[AsyncEngine]:
    """`app_owner` roli: tizim kataloglarini o'qish uchun. Ma'lumotga RLS unga ham amal qiladi."""
    engine = create_engine(get_settings().database_owner_url, pooled=False)
    yield engine
    await engine.dispose()


@pytest.fixture(scope="session")
async def worker_engine() -> AsyncIterator[AsyncEngine]:
    engine = create_engine(get_settings().database_worker_url, pooled=False)
    yield engine
    await engine.dispose()


@pytest.fixture
def client_factory() -> ClientFactory:
    """Har bir foydalanuvchi uchun alohida mijoz (o'z cookie'lari bilan)."""
    from platform_api.main import app

    app.state.rate_limiter.reset()

    @asynccontextmanager
    async def factory() -> AsyncIterator[httpx.AsyncClient]:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            yield client

    return factory


@pytest.fixture
async def client(client_factory: ClientFactory) -> AsyncIterator[httpx.AsyncClient]:
    async with client_factory() as c:
        yield c


class FakeHttp:
    """Tashqi tizimlar o'rniga: so'rovlarni yozib oladi, oldindan berilgan javobni qaytaradi."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.routes: list[tuple[str, Callable[[httpx.Request], httpx.Response]]] = []

    def on(
        self,
        fragment: str,
        response: Callable[[httpx.Request], httpx.Response] | dict[str, object] | list[object],
    ) -> None:
        if callable(response):
            self.routes.append((fragment, response))
        else:
            body = response
            self.routes.append((fragment, lambda _req: httpx.Response(200, json=body)))

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        for fragment, handler in reversed(self.routes):
            if fragment in str(request.url):
                return handler(request)
        return httpx.Response(404, json={"error": "no fake route"})

    def sent(self, fragment: str) -> list[httpx.Request]:
        return [r for r in self.requests if fragment in str(r.url)]


@pytest.fixture
def fake_http() -> Iterator[FakeHttp]:
    from platform_connectors import http as connector_http

    fake = FakeHttp()
    fake.on(
        "api.telegram.org",
        {"ok": True, "result": {"message_id": 777, "id": 42, "username": "test_bot"}},
    )
    connector_http.set_transport(httpx.MockTransport(fake))
    yield fake
    connector_http.set_transport(None)
