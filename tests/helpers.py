"""Test yordamchilari: kompaniya ochish, xodim qo'shish, tizimga kirish."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from urllib.parse import parse_qs, urlparse
from uuid import UUID, uuid4

import httpx
from sqlalchemy import select

from platform_core.db.session import db_context
from platform_core.models import Account, AuditLog, OutboxEvent
from platform_core.rbac import Principal, load_principal
from platform_core.security import totp
from platform_core.services import members, tenants
from platform_core.services.accounts import PASSWORD_PROVEN, AccountLookup, find_account
from platform_core.services.members import MemberView

PASSWORD = "Sinov-paroli-12345"
API = "/api/v1"


@dataclass(frozen=True)
class Company:
    tenant_id: UUID
    owner_account_id: UUID
    owner_membership_id: UUID
    owner_email: str


def unique_email(prefix: str = "user") -> str:
    return f"{prefix}-{uuid4().hex[:12]}@example.test"


async def make_company(template: str = "dealer_wholesale") -> Company:
    slug = f"t-{uuid4().hex[:14]}"
    email = unique_email("owner")
    created = await tenants.provision_tenant(
        name=f"Sinov {slug}",
        slug=slug,
        template_key=template,
        owner=AccountLookup.email(email),
        owner_name="Sinov Egasi",
        owner_password=PASSWORD,
    )
    return Company(created.tenant_id, created.owner_account_id, created.owner_membership_id, email)


async def principal_of(tenant_id: UUID, account_id: UUID, membership_id: UUID) -> Principal:
    async with db_context(tenant_id=tenant_id, account_id=account_id) as session:
        return await load_principal(
            session,
            tenant_id=tenant_id,
            account_id=account_id,
            membership_id=membership_id,
            session_id=None,
        )


async def owner_principal(company: Company) -> Principal:
    return await principal_of(
        company.tenant_id, company.owner_account_id, company.owner_membership_id
    )


async def add_staff(
    company: Company,
    roles: list[str],
    *,
    email: str | None = None,
    telegram_id: int | None = None,
    reports_to_id: UUID | None = None,
    name: str = "Sinov Xodim",
    password: str | None = PASSWORD,
) -> tuple[MemberView, str]:
    """Egasi nomidan xodim qo'shadi. (xodim, email) qaytaradi."""
    email = email or unique_email("staff")
    lookup = AccountLookup.telegram(telegram_id) if telegram_id else AccountLookup.email(email)
    owner = await owner_principal(company)
    async with db_context(
        tenant_id=company.tenant_id, account_id=company.owner_account_id
    ) as session:
        member = await members.add_member(
            session,
            owner,
            lookup=lookup,
            display_name=name,
            role_codes=roles,
            reports_to_id=reports_to_id,
            password=password,
        )
    return member, email


async def prove_identity(who: str | AccountLookup, telegram_id: int | None = None) -> int:
    """Shaxs o'zini tasdiqladi: botga raqamini yubordi, Mini App'ga Telegram orqali kirdi va
    parolini o'zi yangiladi. Endi boshqa kompaniya uni Telegram ID yoki telefon bo'yicha qo'sha oladi.
    Telegram ID qaytaradi."""
    lookup = who if isinstance(who, AccountLookup) else AccountLookup.email(who)
    async with db_context(login_lookup=lookup.key) as session:
        found = await find_account(session, lookup)
        assert found is not None
        account_id = found.id
    async with db_context(account_id=account_id) as session:
        account = await session.get(Account, account_id)
        assert account is not None
        if telegram_id is None:
            telegram_id = account.telegram_id or 900_000_000_000 + uuid4().int % 10**9
        account.telegram_id = telegram_id
        account.telegram_verified_at = datetime.now(UTC)
        if account.phone is not None:
            account.phone_verified_at = datetime.now(UTC)
        if account.password_hash is not None:
            account.password_origin = PASSWORD_PROVEN
    return telegram_id


async def login(
    client: httpx.AsyncClient,
    email: str,
    *,
    password: str = PASSWORD,
    tenant_id: UUID | None = None,
    totp_code: str | None = None,
) -> httpx.Response:
    body: dict[str, str] = {"login": email, "password": password}
    if tenant_id:
        body["tenant_id"] = str(tenant_id)
    if totp_code:
        body["totp_code"] = totp_code
    return await client.post(f"{API}/auth/login", json=body)


def bearer(response: httpx.Response) -> dict[str, str]:
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def login_staff(client: httpx.AsyncClient, email: str) -> dict[str, str]:
    """2FA talab qilinmaydigan xodim uchun: kirish va `Authorization` sarlavhasi."""
    return bearer(await login(client, email))


async def login_owner(client: httpx.AsyncClient, company: Company) -> tuple[dict[str, str], str]:
    """Egasi sifatida kiradi va 2FA'ni yoqadi. (sarlavhalar, TOTP siri) qaytaradi."""
    return await login_with_2fa(client, company.owner_email)


async def login_with_2fa(client: httpx.AsyncClient, email: str) -> tuple[dict[str, str], str]:
    """2FA majburiy rol (owner, admin, accountant): kiradi va 2FA'ni yoqadi."""
    headers = bearer(await login(client, email))
    setup = await client.post(f"{API}/auth/2fa/setup", headers=headers)
    assert setup.status_code == 200, setup.text
    secret = parse_qs(urlparse(setup.json()["otpauth_uri"]).query)["secret"][0]
    enabled = await client.post(
        f"{API}/auth/2fa/enable", headers=headers, json={"code": totp.current_code(secret)}
    )
    assert enabled.status_code == 204, enabled.text
    return headers, secret


async def audit_actions(tenant_id: UUID, action: str | None = None) -> list[AuditLog]:
    async with db_context(tenant_id=tenant_id) as session:
        query = select(AuditLog).where(AuditLog.tenant_id == tenant_id).order_by(AuditLog.id)
        if action:
            query = query.where(AuditLog.action == action)
        return list((await session.scalars(query)).all())


async def outbox_events(tenant_id: UUID, event_type: str | None = None) -> list[OutboxEvent]:
    async with db_context(tenant_id=tenant_id) as session:
        query = (
            select(OutboxEvent).where(OutboxEvent.tenant_id == tenant_id).order_by(OutboxEvent.id)
        )
        if event_type:
            query = query.where(OutboxEvent.event_type == event_type)
        return list((await session.scalars(query)).all())
