"""Kompaniya logotipi: `settings.site.logo_key` → panel (`/me`) va sayt (`/public/{slug}`)."""

from __future__ import annotations

import httpx

from platform_core.db.session import db_context
from tests.helpers import API, Company, login_owner, make_company


async def _slug(company: Company) -> str:
    async with db_context(tenant_id=company.tenant_id) as session:
        from platform_core.models import Tenant

        tenant = await session.get(Tenant, company.tenant_id)
        assert tenant is not None
        return tenant.slug


async def test_logo_is_own_public_file_and_reaches_panel_and_site(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    other = await make_company()
    owner, _ = await login_owner(client, company)
    me = (await client.get(f"{API}/me", headers=owner)).json()
    assert me["tenant"]["logo_url"] is None

    # Boshqa kompaniyaning fayli va tashqi manzil — rad etiladi
    for bad in (
        f"tenants/{other.tenant_id}/public/logo.png",
        "https://evil.example/logo.png",
        f"tenants/{company.tenant_id}/document/logo.png",
        f"tenants/{company.tenant_id}/public/../document/x.png",
    ):
        response = await client.patch(
            f"{API}/tenant/settings", headers=owner, json={"site": {"logo_key": bad}}
        )
        assert response.status_code == 422, (bad, response.text)
        assert response.json()["error"]["code"] == "settings.bad_logo"

    key = f"tenants/{company.tenant_id}/public/abc123.png"
    saved = await client.patch(
        f"{API}/tenant/settings",
        headers=owner,
        json={"site": {"logo_key": key, "phones": ["+998901234567"]}},
    )
    assert saved.status_code == 200, saved.text
    me = (await client.get(f"{API}/me", headers=owner)).json()
    assert me["tenant"]["logo_url"] and me["tenant"]["logo_url"].endswith(key)

    profile = (await client.get(f"{API}/public/{await _slug(company)}")).json()
    assert profile["site"]["logo_url"].endswith(key)
    assert "logo_key" not in profile["site"]

    # Olib tashlash — standart belgiga qaytadi
    removed = await client.patch(
        f"{API}/tenant/settings", headers=owner, json={"site": {"logo_key": None}}
    )
    assert removed.status_code == 200, removed.text
    me = (await client.get(f"{API}/me", headers=owner)).json()
    assert me["tenant"]["logo_url"] is None
