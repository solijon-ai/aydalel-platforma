"""Qo'riqchi test: har bir endpoint ruxsatni backendda tekshiradi (CLAUDE.md 4.2, 13).

Endpointlar ro'yxati OpenAPI'dan olinadi, shuning uchun yangi endpoint avtomatik shu testga
tushadi. U ruxsat tekshirmasa — test yiqiladi. Ruxsat talab qilmaydigan endpoint faqat shu
fayldagi ro'yxatga ongli ravishda qo'shilgandan keyin o'tadi.
"""

from __future__ import annotations

import re
from uuid import uuid4

import httpx
import pytest

from platform_api.main import app
from tests.helpers import add_staff, login_staff, make_company

# Kirishsiz ishlaydigan endpointlar.
PUBLIC = {
    ("POST", "/api/v1/auth/telegram"),
    ("POST", "/api/v1/auth/login"),
    ("POST", "/api/v1/auth/refresh"),
    ("POST", "/api/v1/auth/logout"),
    # Webhooklar: kirish o'rniga imzo / maxfiy token tekshiriladi (test_inbox.py).
    ("POST", "/api/v1/webhooks/telegram/{tenant_id}/{channel_id}"),
    ("POST", "/api/v1/webhooks/staff-bot"),
    ("GET", "/api/v1/webhooks/meta/{tenant_id}/{integration_id}"),
    ("POST", "/api/v1/webhooks/meta/{tenant_id}/{integration_id}"),
    # Sayt: faqat ommaviy ma'lumot, IP limit (test_ads.py).
    ("GET", "/api/v1/public/{slug}"),
    ("GET", "/api/v1/public/{slug}/catalog"),
    ("GET", "/api/v1/public/{slug}/catalog/{sku}"),
    ("POST", "/api/v1/public/{slug}/leads"),
    ("POST", "/api/v1/public/{slug}/visits"),
    ("POST", "/api/v1/public/{slug}/calculate"),
    # "Mening mebelim": shablonlar, hisob, oldindan buyurtma (test_furniture.py).
    ("GET", "/api/v1/public/{slug}/furniture"),
    ("POST", "/api/v1/public/{slug}/furniture/calculate"),
    ("POST", "/api/v1/public/{slug}/furniture/preorders"),
    ("GET", "/api/v1/public/{slug}/furniture/rooms"),
    ("GET", "/api/v1/public/{slug}/furniture/categories"),
    ("GET", "/api/v1/public/{slug}/furniture/nodes/{code}"),
    ("GET", "/api/v1/public/{slug}/furniture/collections"),
    ("GET", "/api/v1/public/{slug}/furniture/collections/{code}"),
    ("POST", "/api/v1/public/{slug}/furniture/collections/{code}/quote"),
    ("POST", "/api/v1/public/{slug}/furniture/collections/{code}/order"),
    # Modulli uylar: katalog, kalkulyator, so'rov — modul yoqilgan bo'lsa (test_lego.py).
    ("GET", "/api/v1/public/{slug}/houses"),
    ("POST", "/api/v1/public/{slug}/houses/calculate"),
    ("POST", "/api/v1/public/{slug}/houses/request"),
    # «Mening hovlim»: zonalar, smeta, loyiha yuborish — stone_tools moduli (test_yard.py).
    ("GET", "/api/v1/public/{slug}/yard"),
    ("POST", "/api/v1/public/{slug}/yard/estimate"),
    ("POST", "/api/v1/public/{slug}/yard/submit"),
    # To'lov tizimlari: Payme — Basic auth, Click — md5 imzo (test_finance.py).
    ("POST", "/api/v1/webhooks/payme/{tenant_id}"),
    ("POST", "/api/v1/webhooks/click/{tenant_id}/{action}"),
    # Telefoniya provayderi: HMAC imzo (test_sales.py).
    ("POST", "/api/v1/webhooks/telephony/{tenant_id}/{integration_id}"),
    # Hamkorlar boti: Telegram maxfiy tokeni (test_marketing.py).
    ("POST", "/api/v1/webhooks/partner-bot/{tenant_id}/{integration_id}"),
    # Xatdagi obunadan chiqish: token xeshi bo'yicha bitta yozuv (test_radar.py).
    ("GET", "/api/v1/public/unsubscribe/{token}"),
    # Vaqtli imzolangan fayl havolasi (test_ai.py).
    ("GET", "/api/v1/files-download"),
}
# Kirgan har qanday foydalanuvchiga ochiq (faqat o'ziga tegishli ma'lumot).
AUTHENTICATED = {
    ("GET", "/api/v1/me"),
    ("PUT", "/api/v1/me/password"),
    ("POST", "/api/v1/me/avatar"),
    ("DELETE", "/api/v1/me/avatar"),
    ("POST", "/api/v1/me/telegram-link"),
    ("POST", "/api/v1/auth/2fa/setup"),
    ("POST", "/api/v1/auth/2fa/enable"),
    ("POST", "/api/v1/auth/2fa/disable"),
    ("GET", "/api/v1/notifications"),
    ("GET", "/api/v1/notifications/unread-count"),
    ("POST", "/api/v1/notifications/read"),
    ("PATCH", "/api/v1/me"),
    # Fayllar: ruxsat fayl maqsadiga qarab servisda tekshiriladi.
    ("POST", "/api/v1/files"),
    ("GET", "/api/v1/files-by-key"),
    ("GET", "/api/v1/files/{file_id}"),
    ("GET", "/api/v1/plans"),
}
_METHODS = {"get", "post", "put", "patch", "delete"}


def _operations() -> list[tuple[str, str, dict[str, object]]]:
    return [
        (method.upper(), path, operation)
        for path, item in app.openapi()["paths"].items()
        if path.startswith("/api/")
        for method, operation in item.items()
        if method in _METHODS
    ]


def _protected() -> list[tuple[str, str]]:
    return sorted(
        (method, path)
        for method, path, _ in _operations()
        if (method, path) not in PUBLIC | AUTHENTICATED
    )


def _url(path: str) -> str:
    return re.sub(r"\{[^}]+\}", str(uuid4()), path)


def test_api_is_versioned_and_access_marks_match_this_file() -> None:
    operations = _operations()
    assert len(operations) >= 15
    assert all(path.startswith("/api/v1/") for _, path, _ in operations)
    marked_public = {(m, p) for m, p, op in operations if op.get("x-access") == "public"}
    marked_authenticated = {
        (m, p) for m, p, op in operations if op.get("x-access") == "authenticated"
    }
    assert marked_public == PUBLIC
    assert marked_authenticated == AUTHENTICATED


def test_there_are_protected_endpoints() -> None:
    assert len(_protected()) >= 10


@pytest.mark.parametrize(("method", "path"), _protected() + sorted(AUTHENTICATED))
async def test_endpoint_requires_authentication(
    client: httpx.AsyncClient, method: str, path: str
) -> None:
    response = await client.request(method, _url(path), json={})
    assert response.status_code == 401, f"{method} {path} kirishsiz ochiq"


async def test_every_protected_endpoint_denies_user_without_permissions(
    client: httpx.AsyncClient,
) -> None:
    """`client` rolida birorta ham ruxsat yo'q: barcha himoyalangan endpointlar 403 qaytaradi."""
    company = await make_company()
    _, email = await add_staff(company, ["client"])
    headers = await login_staff(client, email)

    open_endpoints = []
    for method, path in _protected():
        response = await client.request(method, _url(path), headers=headers, json={})
        if response.status_code != 403:
            open_endpoints.append((method, path, response.status_code))
    assert open_endpoints == [], f"ruxsat tekshirilmayapti: {open_endpoints}"


async def test_docs_do_not_leak_in_error_responses(client: httpx.AsyncClient) -> None:
    missing = await client.get("/api/v1/no-such-endpoint")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "error.route_not_found"
    wrong_method = await client.delete("/api/v1/me")
    assert wrong_method.status_code == 405
    assert "error" in wrong_method.json()
