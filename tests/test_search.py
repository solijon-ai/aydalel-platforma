"""Paneldagi umumiy qidiruv (Ctrl+K): ruxsat, doira (own/all), telefon, tenant izolyatsiyasi."""

from __future__ import annotations

from typing import Any

import httpx

from platform_core.services.search import phone_query
from tests.helpers import API, add_staff, login_owner, login_staff, make_company


async def _search(
    client: httpx.AsyncClient, headers: dict[str, str], q: str, status: int = 200
) -> dict[str, Any]:
    response = await client.get(f"{API}/search", headers=headers, params={"q": q})
    assert response.status_code == status, response.text
    data: dict[str, Any] = response.json()
    return data


def _titles(data: dict[str, Any], group: str) -> set[str]:
    return {hit["title"] for hit in data[group]}


def test_phone_query_normalizes_phone_like_text_only() -> None:
    assert phone_query("90 123-45-67") == "998901234567"
    assert phone_query("+998 (90) 123-45-67") == "998901234567"
    assert phone_query("444 55") == "44455"
    assert phone_query("Anvar") is None
    assert phone_query("12") is None


async def test_global_search_respects_permissions_scope_and_tenant(client_factory: Any) -> None:
    company = await make_company()
    manager, manager_email = await add_staff(company, ["manager"], name="Menejer")
    _, marketer_email = await add_staff(company, ["marketer"], name="Marketolog")
    _, client_email = await add_staff(company, ["client"], name="Mijoz")
    other = await make_company()

    async with client_factory() as owner_client:
        owner, _ = await login_owner(owner_client, company)
        for body in (
            {"full_name": "Qidiruvbek Egasiniki", "phone": "+998901112233"},
            {"title": "Qidiruvbek plitka", "currency": "USD"},
            {"external_id": "S-1", "title": "Qidiruvbek bruschatka tenderi"},
        ):
            path = (
                "contacts"
                if "full_name" in body
                else "tenders"
                if "external_id" in body
                else "deals"
            )
            created = await owner_client.post(f"{API}/{path}", headers=owner, json=body)
            assert created.status_code == 201, created.text

        async with client_factory() as manager_client:
            manager_headers = await login_staff(manager_client, manager_email)
            created = await manager_client.post(
                f"{API}/contacts",
                headers=manager_headers,
                json={"full_name": "Qidiruvbek Menejerniki", "phone": "90 444 55 66"},
            )
            assert created.status_code == 201, created.text

            # Menejer (own): faqat o'z mijozi; egasining bitimi ko'rinmaydi; tender — hammaga
            mine = await _search(manager_client, manager_headers, "qidiruvbek")
            assert _titles(mine, "contacts") == {"Qidiruvbek Menejerniki"}
            assert mine["deals"] == []
            assert _titles(mine, "tenders") == {"Qidiruvbek bruschatka tenderi"}

        # Ega (all): hammasi; bitim summasi va valyutasi bilan
        everything = await _search(owner_client, owner, "QIDIRUVBEK")
        assert _titles(everything, "contacts") == {
            "Qidiruvbek Egasiniki",
            "Qidiruvbek Menejerniki",
        }
        assert everything["deals"][0]["amount"] == "0.00"
        assert everything["deals"][0]["currency"] == "USD"
        assert len(everything["tenders"]) == 1

        # Telefon istalgan ko'rinishda: to'liq va qismi
        by_phone = await _search(owner_client, owner, "90 444-55-66")
        assert _titles(by_phone, "contacts") == {"Qidiruvbek Menejerniki"}
        assert by_phone["contacts"][0]["subtitle"] == "+998904445566"
        assert _titles(await _search(owner_client, owner, "111 22"), "contacts") == {
            "Qidiruvbek Egasiniki"
        }

        # Juda qisqa so'rov — 422; natijalar soni cheklangan
        await _search(owner_client, owner, "q", status=422)
        limited = await owner_client.get(
            f"{API}/search", headers=owner, params={"q": "qidiruvbek", "limit": 1}
        )
        assert len(limited.json()["contacts"]) == 1
        too_many = await owner_client.get(
            f"{API}/search", headers=owner, params={"q": "qidiruvbek", "limit": 500}
        )
        assert too_many.status_code == 422

    # Marketolog: mijozlar bor, bitim va tender ruxsati yo'q — bo'sh
    async with client_factory() as marketer_client:
        marketer = await login_staff(marketer_client, marketer_email)
        seen = await _search(marketer_client, marketer, "qidiruvbek")
        assert len(seen["contacts"]) == 2
        assert seen["deals"] == [] and seen["tenders"] == []

    # Ruxsatsiz rol — 403
    async with client_factory() as client_client:
        no_access = await login_staff(client_client, client_email)
        await _search(client_client, no_access, "qidiruvbek", status=403)

    # Boshqa kompaniya — hech narsa ko'rinmaydi
    async with client_factory() as other_client:
        other_owner, _ = await login_owner(other_client, other)
        foreign = await _search(other_client, other_owner, "qidiruvbek")
        assert foreign == {"contacts": [], "deals": [], "tenders": []}
