"""Rollarni moslashtirish, tenant sozlamalari va audit jurnali."""

from __future__ import annotations

import httpx

from platform_core.modules import all_permissions
from tests.conftest import ClientFactory
from tests.helpers import (
    API,
    add_staff,
    audit_actions,
    login_owner,
    login_staff,
    login_with_2fa,
    make_company,
)
from tests.test_auth_api import error_code

NAME = {"uz": "Nazoratchi", "ru": "Контролёр", "en": "Supervisor"}


# --- Rollar ---


async def test_roles_come_from_template(client: httpx.AsyncClient) -> None:
    dealer, services = await make_company("dealer_wholesale"), await make_company("services")
    dealer_headers, _ = await login_owner(client, dealer)
    roles = (await client.get(f"{API}/roles", headers=dealer_headers)).json()
    by_code = {r["code"]: r for r in roles}
    assert {"owner", "sales_head", "manager", "warehouse", "partner"} <= set(by_code)
    assert by_code["owner"]["grants"] == [{"permission": "*", "scope": "all"}]
    assert by_code["owner"]["requires_2fa"] and by_code["accountant"]["requires_2fa"]
    assert by_code["manager"]["name"] == {"uz": "Menejer", "ru": "Менеджер", "en": "Sales manager"}
    assert {"permission": "members.read", "scope": "own"} in by_code["manager"]["grants"]
    assert all(r["is_system"] for r in roles)

    # Boshqa soha — boshqa rollar; yadro kodi bir xil.
    async with httpx.AsyncClient(
        transport=client._transport, base_url="http://testserver"
    ) as other:
        services_headers, _ = await login_owner(other, services)
        codes = {
            r["code"] for r in (await other.get(f"{API}/roles", headers=services_headers)).json()
        }
    assert {"receptionist", "specialist"} <= codes
    assert not {"warehouse", "sales_head", "partner"} & codes


async def test_permission_catalog_lists_every_permission(client: httpx.AsyncClient) -> None:
    company = await make_company()
    headers, _ = await login_owner(client, company)
    catalog = (await client.get(f"{API}/roles/permissions", headers=headers)).json()
    assert {p["code"] for p in catalog} == set(all_permissions())
    assert all(p["module_enabled"] for p in catalog)


async def test_custom_role_lifecycle(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    company = await make_company()
    headers, _ = await login_owner(client, company)

    created = await client.post(
        f"{API}/roles",
        headers=headers,
        json={
            "code": "supervisor",
            "name": NAME,
            "grants": [{"permission": "members.read"}, {"permission": "audit.read"}],
        },
    )
    assert created.status_code == 201, created.text
    role = created.json()
    assert role["is_system"] is False
    assert {g["permission"] for g in role["grants"]} == {"members.read", "audit.read"}

    taken = await client.post(
        f"{API}/roles", headers=headers, json={"code": "supervisor", "name": NAME}
    )
    assert (taken.status_code, error_code(taken)) == (409, "roles.code_taken")

    # Rol xodimga beriladi; ruxsat o'zgarishi keyingi so'rovdayoq kuchga kiradi.
    member, email = await add_staff(company, ["supervisor"])
    async with client_factory() as staff:
        staff_headers = await login_staff(staff, email)
        assert (await staff.get(f"{API}/audit", headers=staff_headers)).status_code == 200

        narrowed = await client.patch(
            f"{API}/roles/{role['id']}",
            headers=headers,
            json={"grants": [{"permission": "members.read", "scope": "own"}]},
        )
        assert narrowed.json()["grants"] == [{"permission": "members.read", "scope": "own"}]
        assert (await staff.get(f"{API}/audit", headers=staff_headers)).status_code == 403
        own = (await staff.get(f"{API}/members", headers=staff_headers)).json()["items"]
        assert [m["id"] for m in own] == [str(member.id)]

    change = (await audit_actions(company.tenant_id, "role.updated"))[-1]
    assert change.old_values == {"grants": {"audit.read": "all", "members.read": "all"}}
    assert change.new_values == {"grants": {"members.read": "own"}}

    in_use = await client.delete(f"{API}/roles/{role['id']}", headers=headers)
    assert (in_use.status_code, error_code(in_use)) == (409, "roles.in_use")
    await client.patch(f"{API}/members/{member.id}", headers=headers, json={"roles": ["manager"]})
    assert (await client.delete(f"{API}/roles/{role['id']}", headers=headers)).status_code == 204
    codes = {r["code"] for r in (await client.get(f"{API}/roles", headers=headers)).json()}
    assert "supervisor" not in codes

    # O'chirilgan rol kodi qayta ishlatilishi mumkin.
    again = await client.post(
        f"{API}/roles", headers=headers, json={"code": "supervisor", "name": NAME}
    )
    assert again.status_code == 201


async def test_role_rules(client: httpx.AsyncClient) -> None:
    company = await make_company()
    headers, _ = await login_owner(client, company)
    roles = {r["code"]: r for r in (await client.get(f"{API}/roles", headers=headers)).json()}

    unknown = await client.post(
        f"{API}/roles",
        headers=headers,
        json={"code": "x_role", "name": NAME, "grants": [{"permission": "deals.fly"}]},
    )
    assert (unknown.status_code, error_code(unknown)) == (422, "validation.unknown_permission")
    wildcard = await client.post(
        f"{API}/roles",
        headers=headers,
        json={"code": "x_role", "name": NAME, "grants": [{"permission": "*"}]},
    )
    assert (wildcard.status_code, error_code(wildcard)) == (422, "validation.unknown_permission")
    bad_code = await client.post(
        f"{API}/roles", headers=headers, json={"code": "Bad Code", "name": NAME}
    )
    assert bad_code.status_code == 422

    frozen = await client.patch(
        f"{API}/roles/{roles['owner']['id']}", headers=headers, json={"grants": []}
    )
    assert (frozen.status_code, error_code(frozen)) == (409, "roles.owner_immutable")
    system = await client.delete(f"{API}/roles/{roles['manager']['id']}", headers=headers)
    assert (system.status_code, error_code(system)) == (409, "roles.system_role")

    # Tizim rolining ruxsatlarini esa tenant o'ziga moslashtira oladi.
    tuned = await client.patch(
        f"{API}/roles/{roles['manager']['id']}",
        headers=headers,
        json={"grants": [{"permission": "tenant.read"}, {"permission": "members.read"}]},
    )
    assert tuned.status_code == 200


async def test_admin_cannot_grant_permissions_they_lack(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    company = await make_company()
    _, admin_email = await add_staff(company, ["admin"])
    owner_headers, _ = await login_owner(client, company)
    # Tizim rolida 2FA majburiyligini egasi ham olib tashlay olmaydi (CLAUDE.md 4.2).
    roles = {r["code"]: r for r in (await client.get(f"{API}/roles", headers=owner_headers)).json()}
    relaxed = await client.patch(
        f"{API}/roles/{roles['admin']['id']}", headers=owner_headers, json={"requires_2fa": False}
    )
    assert (relaxed.status_code, error_code(relaxed)) == (409, "roles.mfa_locked")

    async with client_factory() as admin:
        headers, _ = await login_with_2fa(admin, admin_email)
        denied = await admin.post(
            f"{API}/roles",
            headers=headers,
            json={"code": "exporter", "name": NAME, "grants": [{"permission": "data.bulk_export"}]},
        )
        assert (denied.status_code, error_code(denied)) == (403, "roles.cannot_grant")
        # O'z roliga qo'shib ham ololmaydi.
        self_grant = await admin.patch(
            f"{API}/roles/{roles['admin']['id']}",
            headers=headers,
            json={"grants": [*roles["admin"]["grants"], {"permission": "data.bulk_export"}]},
        )
        assert (self_grant.status_code, error_code(self_grant)) == (403, "roles.cannot_grant")
        allowed = await admin.post(
            f"{API}/roles",
            headers=headers,
            json={"code": "viewer", "name": NAME, "grants": [{"permission": "audit.read"}]},
        )
        assert allowed.status_code == 201


# --- Tenant sozlamalari ---


async def test_tenant_settings_and_modules(client: httpx.AsyncClient) -> None:
    company = await make_company("services")
    headers, _ = await login_owner(client, company)

    tenant = (await client.get(f"{API}/tenant", headers=headers)).json()
    assert tenant["template_key"] == "services"
    assert tenant["base_currency"] == "UZS"
    assert tenant["timezone"] == "Asia/Tashkent"
    assert "warehouse" not in tenant["enabled_modules"]

    modules = {
        m["key"]: m for m in (await client.get(f"{API}/tenant/modules", headers=headers)).json()
    }
    assert modules["crm"] == {"key": "crm", "core": True, "enabled": True, "depends_on": []}
    assert modules["warehouse"]["enabled"] is False
    assert "platform" not in modules

    renamed = await client.patch(
        f"{API}/tenant",
        headers=headers,
        json={
            "name": "Yangi nom",
            "enabled_modules": [*tenant["enabled_modules"], "warehouse"],
            "timezone": "Asia/Samarkand",
        },
    )
    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["name"] == "Yangi nom"
    assert "warehouse" in renamed.json()["enabled_modules"]

    entry = (await audit_actions(company.tenant_id, "tenant.updated"))[-1]
    assert entry.old_values is not None and entry.new_values is not None
    assert entry.old_values["name"] != entry.new_values["name"] == "Yangi nom"
    assert set(entry.new_values) == {"name", "enabled_modules", "timezone"}

    # O'zgarmagan qiymat yuborilsa, jurnalga ortiqcha yozuv tushmaydi.
    await client.patch(f"{API}/tenant", headers=headers, json={"name": "Yangi nom"})
    assert len(await audit_actions(company.tenant_id, "tenant.updated")) == 1


async def test_tenant_settings_validation(client: httpx.AsyncClient) -> None:
    company = await make_company()
    headers, _ = await login_owner(client, company)
    enabled = (await client.get(f"{API}/tenant", headers=headers)).json()["enabled_modules"]
    cases: list[tuple[dict[str, object], str]] = [
        ({"enabled_modules": [m for m in enabled if m != "crm"]}, "tenant.core_module_required"),
        ({"enabled_modules": [*enabled, "no_such"]}, "validation.unknown_module"),
        (
            {"enabled_modules": [m for m in enabled if m != "warehouse"]},
            "tenant.module_dependency",  # stone_tools omborga bog'liq
        ),
        ({"timezone": "Mars/Olympus"}, "validation.timezone"),
        ({"languages": ["uz", "xx"]}, "validation.language"),
        ({"languages": ["ru"]}, "validation.language"),  # standart til (uz) ro'yxatda qolishi kerak
    ]
    for body, code in cases:
        response = await client.patch(f"{API}/tenant", headers=headers, json=body)
        assert (response.status_code, error_code(response)) == (422, code), body
    assert await audit_actions(company.tenant_id, "tenant.updated") == []


async def test_manager_cannot_change_tenant(client: httpx.AsyncClient) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    headers = await login_staff(client, email)
    assert (await client.get(f"{API}/tenant", headers=headers)).status_code == 200
    denied = await client.patch(f"{API}/tenant", headers=headers, json={"name": "Buzildi"})
    assert denied.status_code == 403


# --- Audit jurnali ---


async def test_audit_log_api(client: httpx.AsyncClient) -> None:
    company, other = await make_company(), await make_company()
    await add_staff(other, ["manager"])
    headers, _ = await login_owner(client, company)
    for _ in range(3):
        await add_staff(company, ["manager"])

    first = (await client.get(f"{API}/audit", headers=headers, params={"limit": 2})).json()
    assert len(first["items"]) == 2 and first["next_cursor"]
    ids = [e["id"] for e in first["items"]]
    assert ids == sorted(ids, reverse=True)
    second = (
        await client.get(
            f"{API}/audit", headers=headers, params={"limit": 2, "cursor": first["next_cursor"]}
        )
    ).json()
    assert not set(ids) & {e["id"] for e in second["items"]}

    added = (
        await client.get(f"{API}/audit", headers=headers, params={"action": "member.added"})
    ).json()["items"]
    assert len(added) == 3
    assert all(e["action"] == "member.added" and e["object_type"] == "membership" for e in added)

    # Boshqa kompaniya jurnali ko'rinmaydi.
    everything = (await client.get(f"{API}/audit", headers=headers, params={"limit": 200})).json()
    foreign = {a.id for a in await audit_actions(other.tenant_id)}
    assert foreign and not foreign & {e["id"] for e in everything["items"]}
    # Jurnalda sirlar yo'q.
    assert "argon2" not in str(everything) and "password" not in str(everything).lower()
