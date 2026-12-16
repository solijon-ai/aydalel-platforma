"""Xodimlar va ruxsatlar: backend tekshiruvi, audit, imtiyozni oshirishga qarshi himoya."""

from __future__ import annotations

from typing import Any
from uuid import uuid4

import httpx
import pytest

from platform_core.services.accounts import AccountLookup
from tests.conftest import ClientFactory
from tests.helpers import (
    API,
    add_staff,
    audit_actions,
    login,
    login_owner,
    login_staff,
    login_with_2fa,
    make_company,
    outbox_events,
    principal_of,
    prove_identity,
    unique_email,
)
from tests.test_auth_api import error_code


async def test_owner_adds_member_with_audit_and_event(client: httpx.AsyncClient) -> None:
    company = await make_company()
    headers, _ = await login_owner(client, company)
    email = unique_email("yangi")

    created = await client.post(
        f"{API}/members",
        headers=headers,
        json={"display_name": "  Yangi Menejer ", "email": email.upper(), "roles": ["manager"]},
    )
    assert created.status_code == 201, created.text
    member = created.json()
    assert member["display_name"] == "Yangi Menejer"
    assert member["email"] == email  # kichik harfga keltirilgan
    assert member["roles"] == ["manager"]
    assert member["status"] == "active"

    entry = (await audit_actions(company.tenant_id, "member.added"))[-1]
    assert entry.object_id == member["id"]
    assert entry.actor_account_id == company.owner_account_id
    assert entry.new_values == {
        "display_name": "Yangi Menejer",
        "roles": ["manager"],
        "lookup": "email",
    }
    assert entry.ip == "127.0.0.1"
    events = await outbox_events(company.tenant_id, "member.added")
    assert events[-1].payload["membership_id"] == member["id"]

    duplicate = await client.post(
        f"{API}/members",
        headers=headers,
        json={"display_name": "Yana", "email": email, "roles": ["manager"]},
    )
    assert (duplicate.status_code, error_code(duplicate)) == (409, "members.already_exists")


async def test_invited_member_logs_in_with_initial_password(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    """Email bilan qo'shilgan xodim vaqtinchalik parol bilan kiradi; mavjud shaxs paroli o'zgarmaydi."""
    company = await make_company()
    headers, _ = await login_owner(client, company)
    email = unique_email("parolli")
    temporary = "Vaqtinchalik-parol-1"

    short = await client.post(
        f"{API}/members",
        headers=headers,
        json={"display_name": "Qisqa", "email": email, "roles": ["manager"], "password": "qisqa"},
    )
    assert short.status_code == 422

    created = await client.post(
        f"{API}/members",
        headers=headers,
        json={
            "display_name": "Parolli Menejer",
            "email": email,
            "roles": ["manager"],
            "password": temporary,
        },
    )
    assert created.status_code == 201, created.text
    assert temporary not in created.text
    assert created.json()["password_set"] is True
    # Parol auditga ham, hodisaga ham tushmaydi
    entry = (await audit_actions(company.tenant_id, "member.added"))[-1]
    assert temporary not in str(entry.new_values)
    assert temporary not in str(
        (await outbox_events(company.tenant_id, "member.added"))[-1].payload
    )

    async with client_factory() as member_client:
        ok = await login(member_client, email, password=temporary)
        assert ok.status_code == 200, ok.text
    async with client_factory() as member_client:
        assert (await login(member_client, email, password="Boshqa-parol-12345")).status_code == 401

    # Shaxs boshqa kompaniyada allaqachon bor: yangi kompaniya admini uning parolini almashtira olmaydi
    other = await make_company()
    telegram_id = await prove_identity(email)
    async with client_factory() as other_client:
        other_headers, _ = await login_owner(other_client, other)
        linked = await other_client.post(
            f"{API}/members",
            headers=other_headers,
            json={
                "display_name": "O'sha odam",
                "email": email,
                "telegram_id": telegram_id,
                "roles": ["manager"],
                "password": "Egallab-olish-urinishi-1",
            },
        )
        assert linked.status_code == 201, linked.text
        # Panel shunga qarab "parol o'rnatilmadi" deydi — ishlamaydigan parolni ko'rsatmaydi
        assert linked.json()["password_set"] is False
    async with client_factory() as member_client:
        hijack = await login(member_client, email, password="Egallab-olish-urinishi-1")
        assert hijack.status_code == 401
    async with client_factory() as member_client:
        still = await login(member_client, email, password=temporary, tenant_id=company.tenant_id)
        assert still.status_code == 200, still.text


async def test_admin_resets_forgotten_password_within_own_company_only(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    """Parolni tiklash: sessiyalar yopiladi, audit yoziladi; boshqa kompaniyadagi kirishga tegmaydi."""
    company = await make_company()
    headers, _ = await login_owner(client, company)
    member, email = await add_staff(company, ["manager"])
    fresh = "Yangi-vaqtinchalik-1"
    url = f"{API}/members/{member.id}/password"

    async with client_factory() as staff:
        staff_headers = await login_staff(staff, email)
        # Menejerda bu ruxsat yo'q
        denied = await staff.post(url, headers=staff_headers, json={"password": fresh})
        assert denied.status_code == 403

        short = await client.post(url, headers=headers, json={"password": "qisqa"})
        assert short.status_code == 422
        done = await client.post(url, headers=headers, json={"password": fresh})
        assert done.status_code == 204, done.text
        # Ochiq sessiyasi darhol yopiladi
        assert (await staff.get(f"{API}/me", headers=staff_headers)).status_code == 401

    async with client_factory() as staff:
        assert (await login(staff, email)).status_code == 401  # eski parol
    async with client_factory() as staff:
        assert (await login(staff, email, password=fresh)).status_code == 200
    entry = (await audit_actions(company.tenant_id, "member.password_reset"))[-1]
    assert entry.object_id == str(member.id)
    assert entry.actor_account_id == company.owner_account_id
    assert fresh not in str(entry.new_values)

    # O'zinikini bu yerdan emas
    own = await client.post(
        f"{API}/members/{company.owner_membership_id}/password",
        headers=headers,
        json={"password": fresh},
    )
    assert (own.status_code, error_code(own)) == (409, "members.password_self")

    # Faqat Telegram orqali kiradigan xodimga parol kerak emas
    tg_member, _ = await add_staff(company, ["manager"], telegram_id=uuid4().int % 10**12 + 10**6)
    tg = await client.post(
        f"{API}/members/{tg_member.id}/password", headers=headers, json={"password": fresh}
    )
    assert (tg.status_code, error_code(tg)) == (409, "members.password_no_login")

    # Administrator egasining parolini almashtira olmaydi (o'zidan kengroq ruxsat)
    _, admin_email = await add_staff(company, ["admin"])
    async with client_factory() as admin:
        admin_headers, _ = await login_with_2fa(admin, admin_email)
        higher = await admin.post(
            f"{API}/members/{company.owner_membership_id}/password",
            headers=admin_headers,
            json={"password": fresh},
        )
        assert (higher.status_code, error_code(higher)) == (403, "members.cannot_manage_higher")

    # Shaxs boshqa kompaniyada ham ishlaydi: bu yerdan parolini almashtirib bo'lmaydi
    other = await make_company()
    await add_staff(other, ["manager"], telegram_id=await prove_identity(email))
    shared = await client.post(url, headers=headers, json={"password": "Egallab-olish-2"})
    assert (shared.status_code, error_code(shared)) == (409, "members.password_shared")
    async with client_factory() as staff:
        still = await login(staff, email, password=fresh, tenant_id=company.tenant_id)
        assert still.status_code == 200, still.text

    # Boshqa kompaniya xodimiga umuman yetib bo'lmaydi
    stranger, _ = await add_staff(other, ["manager"])
    foreign = await client.post(
        f"{API}/members/{stranger.id}/password", headers=headers, json={"password": fresh}
    )
    assert foreign.status_code == 404


async def test_member_input_is_validated(client: httpx.AsyncClient) -> None:
    company = await make_company()
    headers, _ = await login_owner(client, company)
    cases: list[tuple[dict[str, object], str]] = [
        ({"display_name": "A", "roles": ["manager"]}, "validation.invalid"),
        ({"display_name": "A", "email": "a@b.uz", "roles": []}, "validation.invalid"),
        ({"display_name": "A", "email": "email-emas", "roles": ["manager"]}, "validation.email"),
        ({"display_name": "A", "phone": "901234567", "roles": ["manager"]}, "validation.phone"),
        ({"display_name": "A", "email": "a@b.uz", "roles": ["no_such"]}, "validation.unknown_role"),
        (
            {
                "display_name": "A",
                "email": "a@b.uz",
                "roles": ["manager"],
                "reports_to_id": str(uuid4()),
            },
            "validation.reports_to",
        ),
    ]
    for body, code in cases:
        response = await client.post(f"{API}/members", headers=headers, json=body)
        assert (response.status_code, error_code(response)) == (422, code), body


async def test_manager_cannot_manage_members_and_attempt_is_audited(
    client: httpx.AsyncClient,
) -> None:
    company = await make_company()
    member, email = await add_staff(company, ["manager"])
    headers = await login_staff(client, email)

    denied = await client.post(
        f"{API}/members",
        headers=headers,
        json={"display_name": "X", "email": unique_email(), "roles": ["manager"]},
    )
    assert (denied.status_code, error_code(denied)) == (403, "auth.forbidden")
    assert (await client.get(f"{API}/audit", headers=headers)).status_code == 403
    assert (
        await client.post(
            f"{API}/members/{company.owner_membership_id}/deactivate", headers=headers
        )
    ).status_code == 403

    # Shubhali harakat: ruxsatsiz urinishlar jurnalda (CLAUDE.md 4.4).
    attempts = await audit_actions(company.tenant_id, "access.denied")
    assert [(a.object_id, a.actor_membership_id) for a in attempts] == [
        ("members.manage", member.id),
        ("audit.read", member.id),
        ("members.manage", member.id),
    ]
    assert attempts[0].new_values == {"path": "/api/v1/members"}


async def test_read_scope_limits_member_list(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    """own → faqat o'zi, team → o'zi va bo'ysunuvchilari, all → hamma."""
    company = await make_company()
    head, head_email = await add_staff(company, ["sales_head"])
    manager, manager_email = await add_staff(company, ["manager"], reports_to_id=head.id)
    await add_staff(company, ["manager"])

    # own
    own = await client.get(f"{API}/members", headers=await login_staff(client, manager_email))
    assert [m["id"] for m in own.json()["items"]] == [str(manager.id)]

    # all
    async with client_factory() as head_client:
        head_headers = await login_staff(head_client, head_email)
        everyone = await head_client.get(f"{API}/members", headers=head_headers)
        assert len(everyone.json()["items"]) == 4

    # team: egasi yangi rol yaratib, savdo rahbariga beradi
    async with client_factory() as owner_client:
        owner_headers, _ = await login_owner(owner_client, company)
        role = await owner_client.post(
            f"{API}/roles",
            headers=owner_headers,
            json={
                "code": "team_lead",
                "name": {"uz": "Guruh rahbari", "ru": "Тимлид", "en": "Team lead"},
                "grants": [{"permission": "members.read", "scope": "team"}],
            },
        )
        assert role.status_code == 201, role.text
        assert (
            await owner_client.patch(
                f"{API}/members/{head.id}", headers=owner_headers, json={"roles": ["team_lead"]}
            )
        ).status_code == 200

    async with client_factory() as head_client:
        team = await head_client.get(
            f"{API}/members", headers=await login_staff(head_client, head_email)
        )
        assert {m["id"] for m in team.json()["items"]} == {str(head.id), str(manager.id)}


async def test_member_list_is_paginated_by_cursor(client: httpx.AsyncClient) -> None:
    company = await make_company()
    for _ in range(4):
        await add_staff(company, ["manager"])
    headers, _ = await login_owner(client, company)

    seen: list[str] = []
    cursor: str | None = None
    for _ in range(5):
        params = {"limit": "2"} | ({"cursor": cursor} if cursor else {})
        page = (await client.get(f"{API}/members", headers=headers, params=params)).json()
        seen += [m["id"] for m in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert len(seen) == len(set(seen)) == 5
    assert seen == sorted(seen, reverse=True)  # yangidan eskiga
    assert (await client.get(f"{API}/members?limit=0", headers=headers)).status_code == 422
    assert (await client.get(f"{API}/members?limit=500", headers=headers)).status_code == 422


async def test_admin_cannot_escalate_or_touch_owner(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    company = await make_company()
    admin, admin_email = await add_staff(company, ["admin"])
    victim, _ = await add_staff(company, ["manager"])

    # admin roli 2FA talab qiladi
    first = await login(client, admin_email)
    assert first.json()["mfa_setup_required"] is True
    async with client_factory() as owner_client:
        await login_owner(owner_client, company)  # egasi ham tizimda

    from urllib.parse import parse_qs, urlparse

    from platform_core.security import totp

    headers = {"Authorization": f"Bearer {first.json()['access_token']}"}
    setup = await client.post(f"{API}/auth/2fa/setup", headers=headers)
    secret = parse_qs(urlparse(setup.json()["otpauth_uri"]).query)["secret"][0]
    await client.post(
        f"{API}/auth/2fa/enable", headers=headers, json={"code": totp.current_code(secret)}
    )

    # O'zida yo'q ruxsatli rolni ('*') hech kimga, jumladan o'ziga bera olmaydi.
    for target in (victim.id, admin.id):
        escalate = await client.patch(
            f"{API}/members/{target}", headers=headers, json={"roles": ["owner"]}
        )
        assert (escalate.status_code, error_code(escalate)) == (403, "roles.cannot_grant")
    new_owner = await client.post(
        f"{API}/members",
        headers=headers,
        json={"display_name": "X", "email": unique_email(), "roles": ["owner"]},
    )
    assert (new_owner.status_code, error_code(new_owner)) == (403, "roles.cannot_grant")

    # Egani o'zgartira ham, o'chira ham olmaydi.
    for request in (
        client.patch(
            f"{API}/members/{company.owner_membership_id}",
            headers=headers,
            json={"roles": ["manager"]},
        ),
        client.post(f"{API}/members/{company.owner_membership_id}/deactivate", headers=headers),
    ):
        response = await request
        assert (response.status_code, error_code(response)) == (
            403,
            "members.cannot_manage_higher",
        )

    # O'z vakolati doirasidagi ishni qila oladi.
    ok = await client.patch(
        f"{API}/members/{victim.id}", headers=headers, json={"roles": ["sales_head"]}
    )
    assert ok.status_code == 200
    assert ok.json()["roles"] == ["sales_head"]


async def test_role_with_disabled_module_permissions_can_be_granted(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    """Menejer rolida o'chirilgan modul (mebel) ruxsati bor: egasi va admin baribir bera oladi."""
    company = await make_company()
    headers, _ = await login_owner(client, company)
    tenant = (await client.get(f"{API}/tenant", headers=headers)).json()
    enabled = [m for m in tenant["enabled_modules"] if m != "furniture"]
    off = await client.patch(f"{API}/tenant", headers=headers, json={"enabled_modules": enabled})
    assert off.status_code == 200, off.text
    assert "furniture" not in off.json()["enabled_modules"]

    staff, _ = await add_staff(company, ["marketer"])
    granted = await client.patch(
        f"{API}/members/{staff.id}", headers=headers, json={"roles": ["manager"]}
    )
    assert granted.status_code == 200, granted.text
    assert granted.json()["roles"] == ["manager"]

    invited = await client.post(
        f"{API}/members",
        headers=headers,
        json={"display_name": "Yangi menejer", "email": unique_email(), "roles": ["manager"]},
    )
    assert invited.status_code == 201, invited.text

    # Admin rolida ham shu ruxsat bor: u ham beradi, lekin egalikni hamon bera olmaydi
    _, admin_email = await add_staff(company, ["admin"])
    async with client_factory() as admin:
        admin_headers, _ = await login_with_2fa(admin, admin_email)
        other, _ = await add_staff(company, ["marketer"])
        ok = await admin.patch(
            f"{API}/members/{other.id}", headers=admin_headers, json={"roles": ["manager"]}
        )
        assert ok.status_code == 200, ok.text
        owner = await admin.patch(
            f"{API}/members/{other.id}", headers=admin_headers, json={"roles": ["owner"]}
        )
        assert (owner.status_code, error_code(owner)) == (403, "roles.cannot_grant")

    # Rolda tursa ham ruxsat ishlamaydi: modul o'chiq
    manager = await principal_of(company.tenant_id, staff.account_id, staff.id)
    assert manager.holds("furniture.read") and not manager.can("furniture.read")


async def test_company_always_keeps_an_owner(client: httpx.AsyncClient) -> None:
    company = await make_company()
    headers, _ = await login_owner(client, company)
    own_id = company.owner_membership_id

    demote = await client.patch(
        f"{API}/members/{own_id}", headers=headers, json={"roles": ["manager"]}
    )
    assert (demote.status_code, error_code(demote)) == (409, "members.last_owner")
    suicide = await client.post(f"{API}/members/{own_id}/deactivate", headers=headers)
    assert (suicide.status_code, error_code(suicide)) == (409, "members.cannot_deactivate_self")

    # Xato so'rov hech narsani o'zgartirmagan (tranzaksiya bekor bo'lgan).
    me = (await client.get(f"{API}/me", headers=headers)).json()
    assert me["roles"] == ["owner"]
    assert await audit_actions(company.tenant_id, "member.updated") == []


async def test_deactivation_cuts_access_immediately(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    """Xodim ishdan ketdi: bir amal bilan kirish yopiladi (CLAUDE.md 4.8)."""
    company = await make_company()
    manager, email = await add_staff(company, ["manager"])

    async with client_factory() as staff_client:
        staff_headers = await login_staff(staff_client, email)
        assert (await staff_client.get(f"{API}/me", headers=staff_headers)).status_code == 200

        headers, _ = await login_owner(client, company)
        done = await client.post(f"{API}/members/{manager.id}/deactivate", headers=headers)
        assert done.status_code == 200
        assert done.json()["status"] == "deactivated"

        # Amaldagi access token ham, refresh ham, qayta kirish ham ishlamaydi.
        assert (await staff_client.get(f"{API}/me", headers=staff_headers)).status_code == 401
        refresh = await staff_client.post(
            f"{API}/auth/refresh", headers={"Origin": "http://testserver"}
        )
        assert refresh.status_code == 401
        relogin = await login(staff_client, email)
        assert (relogin.status_code, error_code(relogin)) == (403, "auth.no_membership")

    entry = (await audit_actions(company.tenant_id, "member.deactivated"))[-1]
    assert entry.old_values == {"status": "active"}
    assert entry.new_values == {"status": "deactivated", "sessions_revoked": 1}
    event = (await outbox_events(company.tenant_id, "member.deactivated"))[-1]
    assert event.payload["membership_id"] == str(manager.id)  # CRM shu hodisaga obuna bo'ladi

    # Takroriy chaqiruv xavfsiz; qayta qo'shish mumkin.
    again = await client.post(f"{API}/members/{manager.id}/deactivate", headers=headers)
    assert again.status_code == 200
    assert len(await audit_actions(company.tenant_id, "member.deactivated")) == 1
    back = await client.post(
        f"{API}/members",
        headers=headers,
        json={"display_name": "Qaytgan Xodim", "email": email, "roles": ["manager"]},
    )
    assert back.status_code == 201
    assert back.json()["id"] == str(manager.id)
    assert (await login(client, email)).status_code == 200


async def test_members_of_other_company_are_unreachable(client: httpx.AsyncClient) -> None:
    mine, theirs = await make_company(), await make_company()
    foreign, _ = await add_staff(theirs, ["manager"])
    headers, _ = await login_owner(client, mine)

    patch = await client.patch(
        f"{API}/members/{foreign.id}", headers=headers, json={"display_name": "Egallandi"}
    )
    deactivate = await client.post(f"{API}/members/{foreign.id}/deactivate", headers=headers)
    assert patch.status_code == deactivate.status_code == 404
    listed = (await client.get(f"{API}/members", headers=headers)).json()["items"]
    assert str(foreign.id) not in {m["id"] for m in listed}

    # Boshqa kompaniya xodimini rahbar qilib ko'rsatib bo'lmaydi.
    reports = await client.patch(
        f"{API}/members/{mine.owner_membership_id}",
        headers=headers,
        json={"reports_to_id": str(foreign.id)},
    )
    assert (reports.status_code, error_code(reports)) == (422, "validation.reports_to")


async def test_reports_to_can_be_set_and_cleared(client: httpx.AsyncClient) -> None:
    company = await make_company()
    head, _ = await add_staff(company, ["sales_head"])
    manager, _ = await add_staff(company, ["manager"])
    headers, _ = await login_owner(client, company)
    url = f"{API}/members/{manager.id}"

    assigned = await client.patch(url, headers=headers, json={"reports_to_id": str(head.id)})
    assert assigned.json()["reports_to_id"] == str(head.id)
    untouched = await client.patch(url, headers=headers, json={"display_name": "Yangi Ism"})
    assert untouched.json()["reports_to_id"] == str(head.id)
    cleared = await client.patch(url, headers=headers, json={"reports_to_id": None})
    assert cleared.json()["reports_to_id"] is None
    itself = await client.patch(url, headers=headers, json={"reports_to_id": str(manager.id)})
    assert error_code(itself) == "validation.reports_to"

    changes = [a.new_values for a in await audit_actions(company.tenant_id, "member.updated")]
    assert changes == [
        {"reports_to_id": str(head.id)},
        {"display_name": "Yangi Ism"},
        {"reports_to_id": None},
    ]


async def test_deactivation_transfers_work_to_another_member(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    """Xodim ketganda mijozlari va ochiq bitimlari boshqa menejerga o'tadi (CLAUDE.md 4.8)."""
    company = await make_company()
    leaving, email = await add_staff(company, ["manager"])
    successor, _ = await add_staff(company, ["manager"])

    async with client_factory() as staff_client:
        staff_headers = await login_staff(staff_client, email)
        contact = await staff_client.post(
            f"{API}/contacts",
            headers=staff_headers,
            json={"full_name": "O'tkaziladigan mijoz", "phone": "+998901112233"},
        )
        assert contact.status_code == 201, contact.text
        deal = await staff_client.post(
            f"{API}/deals",
            headers=staff_headers,
            json={"title": "Ochiq bitim", "contact_id": contact.json()["id"]},
        )
        assert deal.status_code == 201, deal.text
        assert contact.json()["owner_id"] == str(leaving.id)

    headers, _ = await login_owner(client, company)
    # O'ziga yoki mavjud bo'lmagan xodimga o'tkazib bo'lmaydi — hech narsa o'zgarmaydi.
    for target in (str(leaving.id), str(uuid4())):
        bad = await client.post(
            f"{API}/members/{leaving.id}/deactivate",
            headers=headers,
            json={"transfer_to_id": target},
        )
        assert (bad.status_code, error_code(bad)) == (422, "members.transfer_invalid")
    assert await audit_actions(company.tenant_id, "member.deactivated") == []

    done = await client.post(
        f"{API}/members/{leaving.id}/deactivate",
        headers=headers,
        json={"transfer_to_id": str(successor.id)},
    )
    assert done.status_code == 200 and done.json()["status"] == "deactivated"
    moved_contact = await client.get(f"{API}/contacts/{contact.json()['id']}", headers=headers)
    moved_deal = await client.get(f"{API}/deals/{deal.json()['id']}", headers=headers)
    assert moved_contact.json()["owner_id"] == str(successor.id)
    assert moved_deal.json()["owner_id"] == str(successor.id)
    entry = (await audit_actions(company.tenant_id, "member.work_transferred"))[-1]
    assert entry.new_values["to"] == str(successor.id)
    assert entry.new_values["contacts"] == 1 and entry.new_values["deals"] == 1


async def test_removed_member_leaves_list_but_keeps_history(
    client: httpx.AsyncClient, client_factory: ClientFactory
) -> None:
    """O'chirilgan xodim ro'yxatdan olib tashlanadi: tarix qoladi, qayta qo'shsa tiklanadi."""
    company, other = await make_company(), await make_company()
    leaving, email = await add_staff(company, ["manager"])
    successor, successor_email = await add_staff(company, ["manager"])
    async with client_factory() as staff_client:
        staff_headers = await login_staff(staff_client, email)
        contact = await staff_client.post(
            f"{API}/contacts",
            headers=staff_headers,
            json={"full_name": "Egasiz qolmaydigan mijoz", "phone": _phone()},
        )
        assert contact.status_code == 201, contact.text

    headers, _ = await login_owner(client, company)
    url = f"{API}/members/{leaving.id}"

    async def listed(**params: str) -> set[str]:
        page = await client.get(f"{API}/members", headers=headers, params=params)
        assert page.status_code == 200, page.text
        return {m["id"] for m in page.json()["items"]}

    # Faol xodim olib tashlanmaydi — avval kirishi o'chiriladi
    active = await client.delete(url, headers=headers)
    assert (active.status_code, error_code(active)) == (409, "members.remove_active")
    assert (await client.post(f"{url}/deactivate", headers=headers)).status_code == 200

    # Ishi o'tkazilmagan xodim ham: mijozlari egasiz qolmasin
    busy = await client.delete(url, headers=headers)
    assert (busy.status_code, error_code(busy)) == (409, "members.remove_has_work")
    moved = await client.post(
        f"{url}/deactivate", headers=headers, json={"transfer_to_id": str(successor.id)}
    )
    assert moved.status_code == 200, moved.text

    # Ruxsatsiz xodim va boshqa kompaniya egasi olib tashlay olmaydi
    async with client_factory() as staff_client:
        staff_headers = await login_staff(staff_client, successor_email)
        assert (await staff_client.delete(url, headers=staff_headers)).status_code == 403
    async with client_factory() as foreign_client:
        foreign_headers, _ = await login_owner(foreign_client, other)
        assert (await foreign_client.delete(url, headers=foreign_headers)).status_code == 404
    assert str(leaving.id) in await listed()

    assert (await client.delete(url, headers=headers)).status_code == 204
    assert str(leaving.id) not in await listed()
    assert str(leaving.id) in await listed(include_removed="true")  # tarixdagi ism uchun
    assert (await client.delete(url, headers=headers)).status_code == 404
    entries = await audit_actions(company.tenant_id, "member.removed")
    assert [e.object_id for e in entries] == [str(leaving.id)]

    back = await client.post(
        f"{API}/members",
        headers=headers,
        json={"display_name": "Qaytgan Xodim", "email": email, "roles": ["manager"]},
    )
    assert (back.status_code, back.json()["id"]) == (201, str(leaving.id))
    assert str(leaving.id) in await listed()


def _phone() -> str:
    return f"+998{uuid4().int % 10**9:09d}"


def _telegram_id() -> int:
    return uuid4().int % 10**12 + 10**6


async def test_member_added_with_email_phone_and_telegram_together(
    client: httpx.AsyncClient,
) -> None:
    """Yangi shaxs uchala kalit bilan yaratiladi; audit qaysi kalitlar berilganini yozadi."""
    company = await make_company()
    headers, _ = await login_owner(client, company)
    email, phone, telegram_id = unique_email("uchala"), _phone(), _telegram_id()

    created = await client.post(
        f"{API}/members",
        headers=headers,
        json={
            "display_name": "Uchala kalit",
            "email": email,
            "phone": phone,
            "telegram_id": telegram_id,
            "roles": ["manager"],
            "password": "Vaqtinchalik-parol-1",
        },
    )
    assert created.status_code == 201, created.text
    member = created.json()
    assert (member["email"], member["phone"], member["telegram_id"]) == (email, phone, telegram_id)
    assert member["password_set"] is True
    entry = (await audit_actions(company.tenant_id, "member.added"))[-1]
    assert entry.new_values["lookup"] == "tg+email+phone"

    # Xuddi shu shaxs boshqa kompaniyaga: hamma kalit unga tegishli va Telegram'ni o'zi tasdiqlagan —
    # bog'lanadi, paroli o'zgarmaydi
    await prove_identity(email, telegram_id)
    other = await make_company()
    other_headers, _ = await login_owner(client, other)
    linked = await client.post(
        f"{API}/members",
        headers=other_headers,
        json={
            "display_name": "Uchala kalit",
            "email": email,
            "telegram_id": telegram_id,
            "roles": ["manager"],
            "password": "Boshqa-parol-12345",
        },
    )
    assert linked.status_code == 201, linked.text
    assert linked.json()["id"] != member["id"]
    assert linked.json()["password_set"] is False


async def test_member_identifiers_must_belong_to_one_person(client: httpx.AsyncClient) -> None:
    """Mavjud shaxsga yangi kalit qo'shilmaydi; turli shaxslarning kalitlari aralashmaydi."""
    company = await make_company()
    headers, _ = await login_owner(client, company)
    first = unique_email("birinchi")
    second_tg = _telegram_id()
    for body in (
        {"display_name": "Birinchi", "email": first, "password": "Vaqtinchalik-parol-1"},
        {"display_name": "Ikkinchi", "telegram_id": second_tg},
    ):
        response = await client.post(
            f"{API}/members", headers=headers, json={**body, "roles": ["manager"]}
        )
        assert response.status_code == 201, response.text

    other = await make_company()
    other_headers, _ = await login_owner(client, other)
    cases: list[tuple[dict[str, object], str]] = [
        # Ikki xil odamning email va Telegram ID si
        ({"email": first, "telegram_id": second_tg}, "members.identity_conflict"),
        # Mavjud odam + unda yo'q telefon — boshqa kompaniya admini unga kalit qo'sha olmaydi
        ({"email": first, "phone": _phone()}, "members.identity_mismatch"),
        ({"telegram_id": second_tg, "email": unique_email("yot")}, "members.identity_mismatch"),
    ]
    for body, code in cases:
        response = await client.post(
            f"{API}/members",
            headers=other_headers,
            json={"display_name": "Aralash", "roles": ["manager"], **body},
        )
        assert (response.status_code, error_code(response)) == (409, code), body


async def test_member_profile_saved_per_company_and_masked_in_audit(
    client: httpx.AsyncClient,
) -> None:
    """Familiya, otasining ismi, tug'ilgan sana, lavozim va ishga qabul sanasi — shu kompaniyada."""
    company = await make_company()
    headers, _ = await login_owner(client, company)
    email = unique_email("karta")
    profile = {
        "last_name": " Zaripov ",
        "middle_name": "Namazovich",
        "birth_date": "1995-03-14",
        "position": "Marketolog",
        "hired_on": "2026-09-04",
    }
    created = await client.post(
        f"{API}/members",
        headers=headers,
        json={
            "display_name": "Alisher",
            "email": email,
            "roles": ["marketer"],
            "password": "Vaqtinchalik-parol-1",
            **profile,
        },
    )
    assert created.status_code == 201, created.text
    member = created.json()
    assert {key: member[key] for key in profile} == {**profile, "last_name": "Zaripov"}

    added = (await audit_actions(company.tenant_id, "member.added"))[-1]
    assert added.new_values["birth_date"] == "***"  # shaxsiy ma'lumot auditda ko'rinmaydi
    assert added.new_values["position"] == "Marketolog"

    # Tahrir: faqat yuborilgan maydon o'zgaradi, `null` — tozalaydi, bo'sh satr ham
    patched = await client.patch(
        f"{API}/members/{member['id']}",
        headers=headers,
        json={"position": "Bosh marketolog", "middle_name": None, "last_name": "  "},
    )
    assert patched.status_code == 200, patched.text
    body = patched.json()
    assert (body["position"], body["middle_name"], body["last_name"]) == (
        "Bosh marketolog",
        None,
        None,
    )
    assert body["birth_date"] == "1995-03-14"
    updated = (await audit_actions(company.tenant_id, "member.updated"))[-1]
    assert updated.old_values["position"] == "Marketolog"
    assert updated.new_values["position"] == "Bosh marketolog"

    # Xuddi shu shaxs boshqa kompaniyada — karta bo'sh (ma'lumot kompaniyalar orasida ulashilmaydi)
    other = await make_company()
    other_headers, _ = await login_owner(client, other)
    linked = await client.post(
        f"{API}/members",
        headers=other_headers,
        json={
            "display_name": "Alisher",
            "email": email,
            "telegram_id": await prove_identity(email),
            "roles": ["manager"],
        },
    )
    assert linked.status_code == 201, linked.text
    assert all(linked.json()[key] is None for key in profile)

    for bad in (
        {"birth_date": "1850-01-01"},
        {"birth_date": "2999-01-01"},
        {"hired_on": "1900-01-01"},
        {"last_name": "x" * 101},
    ):
        response = await client.patch(f"{API}/members/{member['id']}", headers=headers, json=bad)
        assert response.status_code == 422, bad


async def test_member_contacts_can_be_corrected(client: httpx.AsyncClient) -> None:
    """Taklifda xato yozilgan telefonni egasi to'g'rilaydi; band qiymat va begona shaxs — rad."""
    company = await make_company()
    headers, _ = await login_owner(client, company)
    email = unique_email("tuzat")
    created = await client.post(
        f"{API}/members",
        headers=headers,
        json={
            "display_name": "Tuzatiladi",
            "email": email,
            "roles": ["marketer"],
            "password": "Vaqtinchalik-parol-1",
        },
    )
    assert created.status_code == 201, created.text
    member_id = created.json()["id"]
    url = f"{API}/members/{member_id}/contacts"

    # +998 dan keyin aniq 9 raqam: ortiqcha raqamli telefon qabul qilinmaydi
    bad = await client.put(url, headers=headers, json={"phone": "+9989000000001"})
    assert (bad.status_code, error_code(bad)) == (422, "validation.phone")

    phone = _phone()
    spaced = f"{phone[:6]} {phone[6:9]} {phone[9:11]} {phone[11:]}"
    fixed = await client.put(url, headers=headers, json={"phone": spaced})
    assert fixed.status_code == 200, fixed.text
    assert (fixed.json()["phone"], fixed.json()["email"]) == (phone, email)
    entry = (await audit_actions(company.tenant_id, "member.contacts_changed"))[-1]
    assert entry.new_values["phone"] != phone  # auditda maskalangan

    # Yangi telefon bilan kira oladi
    login = await client.post(
        f"{API}/auth/login", json={"login": phone, "password": "Vaqtinchalik-parol-1"}
    )
    assert login.status_code == 200, login.text

    # Emailni o'chirish mumkin (telefon qoldi); ikkalasini ham — Telegram yo'q bo'lsa, yo'q
    cleared = await client.put(url, headers=headers, json={"email": None})
    assert (cleared.status_code, cleared.json()["email"]) == (200, None)
    empty = await client.put(url, headers=headers, json={"phone": ""})
    assert (empty.status_code, error_code(empty)) == (422, "members.contact_required")

    # Boshqa odamning telefoni — band
    other_phone = _phone()
    other = await client.post(
        f"{API}/members",
        headers=headers,
        json={"display_name": "Boshqa", "phone": other_phone, "roles": ["manager"]},
    )
    assert other.status_code == 201, other.text
    taken = await client.put(url, headers=headers, json={"phone": other_phone})
    assert (taken.status_code, error_code(taken)) == (409, "members.contact_taken")

    # Boshqa kompaniyada ham ishlaydigan shaxs — bu yerdan o'zgartirilmaydi
    second = await make_company()
    second_headers, _ = await login_owner(client, second)
    await prove_identity(AccountLookup.phone(phone))
    linked = await client.post(
        f"{API}/members",
        headers=second_headers,
        json={"display_name": "Ikki joyda", "phone": phone, "roles": ["manager"]},
    )
    assert linked.status_code == 201, linked.text
    shared = await client.put(url, headers=headers, json={"phone": _phone()})
    assert (shared.status_code, error_code(shared)) == (409, "members.contact_shared")

    own = await client.put(
        f"{API}/members/{company.owner_membership_id}/contacts",
        headers=headers,
        json={"phone": _phone()},
    )
    assert (own.status_code, error_code(own)) == (409, "members.contact_self")


async def test_existing_person_joins_another_company_only_by_verified_key(
    client: httpx.AsyncClient,
) -> None:
    """Bir kompaniya admini birovning raqami bilan oldindan hisob ochib qo'ysa ham, shu odamni
    keyin qo'shgan boshqa kompaniyaga o'zi bergan parol bilan kira olmaydi."""
    from platform_core.db.session import db_context
    from platform_core.errors import Conflict
    from platform_core.services import members, staff_bot
    from tests.helpers import PASSWORD, make_company, owner_principal, unique_email

    first, second = await make_company(), await make_company()
    phone = f"+99890{uuid4().int % 10**7:07d}"
    attacker_email = unique_email("attacker")
    telegram_id = 700_000_000 + uuid4().int % 10**8

    async def add(company: Any, lookups: list[AccountLookup], password: str | None = None) -> Any:
        owner = await owner_principal(company)
        async with db_context(
            tenant_id=company.tenant_id, account_id=company.owner_account_id
        ) as session:
            return await members.add_member(
                session,
                owner,
                lookup=lookups,
                display_name="Sinov",
                role_codes=["manager"],
                password=password,
            )

    # 1-kompaniya admini: begona raqam + o'z emaili + o'zi bilgan parol
    await add(first, [AccountLookup.phone(phone), AccountLookup.email(attacker_email)], PASSWORD)
    # Raqam egasi hali tasdiqlamagan — 2-kompaniya bu hisobni biriktira olmaydi
    with pytest.raises(Conflict) as err:
        await add(second, [AccountLookup.phone(phone)])
    assert err.value.code == "members.identity_unverified"
    # Email hech qachon tasdiqlanmaydi — faqat email bilan ham biriktirilmaydi
    with pytest.raises(Conflict):
        await add(second, [AccountLookup.email(attacker_email)])

    # Raqam egasi botda "Raqamni yuborish" bosdi: Telegram raqam unikiligini kafolatlaydi
    sender = {"id": telegram_id, "language_code": "uz"}
    contact = {"user_id": telegram_id, "phone_number": phone.lstrip("+")}
    await staff_bot._link_by_phone(1, contact, sender, None, None)
    await add(second, [AccountLookup.phone(phone)])

    # Admin bergan parol faqat o'sha kompaniyaga kiritadi
    foreign = await login(client, attacker_email, tenant_id=second.tenant_id)
    assert (foreign.status_code, error_code(foreign)) == (403, "auth.password_not_for_tenant")
    own = await login(client, attacker_email)
    assert own.status_code == 200, own.text
    assert own.json()["tenant_id"] == str(first.tenant_id)
