"""Xodimning profil rasmi: faqat rasm va kichik hajm, faqat o'ziniki, kompaniyalar ajratilgan,
almashtirilganda eskisi o'chiriladi, har amal auditda."""

from __future__ import annotations

import httpx
from sqlalchemy import select

from platform_core.db.session import db_context
from platform_core.models import Membership
from platform_core.models.ai import StoredFile
from platform_core.services import profile
from tests.helpers import API, add_staff, audit_actions, login_staff, make_company
from tests.test_auth_api import error_code

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


async def _upload(
    client: httpx.AsyncClient, headers: dict[str, str], content: bytes, name: str = "men.png"
) -> httpx.Response:
    return await client.post(
        f"{API}/me/avatar", headers=headers, files={"file": (name, content, "image/png")}
    )


async def test_manager_sets_replaces_and_removes_own_avatar(client: httpx.AsyncClient) -> None:
    company = await make_company()
    member, email = await add_staff(company, ["manager"])
    headers = await login_staff(client, email)

    assert (await client.get(f"{API}/me", headers=headers)).json()["avatar_url"] is None

    first = await _upload(client, headers, PNG)
    assert first.status_code == 200, first.text
    url = first.json()["avatar_url"]
    assert url.startswith("/api/v1/files-download?")  # domensiz: ilova o'z domeni orqali oladi
    me = (await client.get(f"{API}/me", headers=headers)).json()
    assert me["avatar_url"]
    # Havola vaqtli imzolangan: rasmning o'zi qaytadi
    image = await client.get(f"{API}{url.split('/api/v1', 1)[1]}")
    assert image.status_code == 200 and image.content == PNG

    second = await _upload(client, headers, JPEG, "yangi.jpg")
    assert second.status_code == 200, second.text
    async with db_context(tenant_id=company.tenant_id) as session:
        membership = await session.scalar(select(Membership).where(Membership.id == member.id))
        assert membership is not None and membership.avatar_file_id is not None
        avatars = (
            await session.scalars(
                select(StoredFile).where(
                    StoredFile.tenant_id == company.tenant_id, StoredFile.purpose == "avatar"
                )
            )
        ).all()
    assert len(avatars) == 2
    live = [f for f in avatars if f.deleted_at is None]
    assert [f.id for f in live] == [membership.avatar_file_id]  # eskisi o'chirildi
    assert live[0].key.startswith(f"tenants/{company.tenant_id}/avatar/")

    removed = await client.delete(f"{API}/me/avatar", headers=headers)
    assert removed.status_code == 204
    assert (await client.get(f"{API}/me", headers=headers)).json()["avatar_url"] is None

    actions = {a.action for a in await audit_actions(company.tenant_id)}
    assert {"member.avatar_changed", "member.avatar_removed"} <= actions


async def test_only_small_images_are_accepted(client: httpx.AsyncClient) -> None:
    company = await make_company()
    _, email = await add_staff(company, ["manager"])
    headers = await login_staff(client, email)

    pdf = await _upload(client, headers, b"%PDF-1.4 not a photo", "hujjat.png")
    assert pdf.status_code == 422
    assert error_code(pdf) == "files.unsupported_type"

    huge = await _upload(client, headers, PNG + b"\x00" * profile.AVATAR_MAX_BYTES)
    assert huge.status_code == 422
    assert error_code(huge) == "files.too_large"


async def test_avatar_belongs_to_one_company(client: httpx.AsyncClient) -> None:
    """A kompaniya xodimining rasmi B kompaniyada ko'rinmaydi va B xodimi unga tega olmaydi."""
    company_a = await make_company()
    company_b = await make_company()
    _, email_a = await add_staff(company_a, ["manager"])
    _, email_b = await add_staff(company_b, ["manager"])
    headers_a = await login_staff(client, email_a)
    headers_b = await login_staff(client, email_b)

    assert (await _upload(client, headers_a, PNG)).status_code == 200
    assert (await client.get(f"{API}/me", headers=headers_b)).json()["avatar_url"] is None
    # B o'z rasmini o'chirsa — A ning rasmi joyida qoladi
    assert (await client.delete(f"{API}/me/avatar", headers=headers_b)).status_code == 204
    assert (await client.get(f"{API}/me", headers=headers_a)).json()["avatar_url"]

    async with db_context(tenant_id=company_b.tenant_id) as session:
        seen = (await session.scalars(select(StoredFile))).all()
    assert all(f.tenant_id == company_b.tenant_id for f in seen)
