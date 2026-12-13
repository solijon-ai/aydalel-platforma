"""Demo ma'lumot: ikkita, bir-biridan butunlay farqli sohadagi tenant.

Ikkinchi tenant ataylab boshqa shablondan ochiladi: platforma faqat Aydalel uchun emas,
universal ekanini har doim shu bilan tekshiramiz (CLAUDE.md 11-bo'lim).

Barcha ma'lumot to'qima. Parol `SEED_DEMO_PASSWORD` dan olinadi, kodga yozilmaydi.
"""

from __future__ import annotations

from dataclasses import dataclass
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import select

from platform_core import demo_data
from platform_core.config import get_settings
from platform_core.db.session import db_context
from platform_core.models import Account, Membership, Tenant
from platform_core.rbac import load_principal
from platform_core.services import accounts, members, tenants
from platform_core.services.accounts import AccountLookup


@dataclass(frozen=True, slots=True)
class DemoMember:
    email: str
    name: str
    roles: tuple[str, ...]
    reports_to: str | None = None
    # Mini App'ni brauzerda sinash uchun (apps/tma: pnpm dev:init-data). O'ylab topilgan ID.
    telegram_id: int | None = None


@dataclass(frozen=True, slots=True)
class DemoTenant:
    slug: str
    name: str
    template: str
    owner: DemoMember
    staff: tuple[DemoMember, ...]

    @property
    def id(self) -> UUID:
        return uuid5(NAMESPACE_URL, f"demo-tenant:{self.slug}")


# Ikkala kompaniyada ham ishlaydigan marketolog: bitta shaxs — ikkita a'zolik. Ikkinchi kompaniya
# mavjud shaxsni faqat u o'zi tasdiqlagan kalit (Telegram) bo'yicha qo'sha oladi.
_SHARED_MARKETER = "marketolog@demo.test"
_SHARED_MARKETER_TG = 990000010

DEMO_TENANTS: tuple[DemoTenant, ...] = (
    DemoTenant(
        slug="aydalel-demo",
        name="Aydalel Group",
        template="dealer_wholesale",
        owner=DemoMember(
            "direktor@aydalel-demo.test", "Direktor", ("owner",), telegram_id=990000001
        ),
        staff=(
            DemoMember("savdo@aydalel-demo.test", "Savdo rahbari", ("sales_head",)),
            DemoMember(
                "menejer1@aydalel-demo.test",
                "Menejer 1",
                ("manager",),
                reports_to="savdo@aydalel-demo.test",
                telegram_id=990000002,
            ),
            DemoMember(
                "menejer2@aydalel-demo.test",
                "Menejer 2",
                ("manager",),
                reports_to="savdo@aydalel-demo.test",
            ),
            DemoMember("buxgalter@aydalel-demo.test", "Buxgalter", ("accountant",)),
            DemoMember(
                "ombor@aydalel-demo.test", "Omborchi", ("warehouse",), telegram_id=990000003
            ),
            DemoMember(
                _SHARED_MARKETER, "Marketolog", ("marketer",), telegram_id=_SHARED_MARKETER_TG
            ),
        ),
    ),
    DemoTenant(
        slug="oquv-markazi-demo",
        name="O'quv markazi",
        template="services",
        owner=DemoMember("rahbar@oquv-demo.test", "Rahbar", ("owner",)),
        staff=(
            DemoMember("qabul@oquv-demo.test", "Qabulxona", ("receptionist",)),
            DemoMember("ustoz@oquv-demo.test", "Ustoz", ("specialist",)),
            DemoMember(
                _SHARED_MARKETER, "Marketolog", ("receptionist",), telegram_id=_SHARED_MARKETER_TG
            ),
        ),
    ),
)


async def _exists(tenant_id: UUID) -> bool:
    async with db_context(tenant_id=tenant_id) as session:
        return (
            await session.execute(select(Tenant.id).where(Tenant.id == tenant_id))
        ).scalar_one_or_none() is not None


async def seed_demo() -> list[str]:
    """Idempotent: mavjud demo tenantga tegmaydi. Bajarilgan ishlar ro'yxatini qaytaradi."""
    password = get_settings().seed_demo_password.get_secret_value()
    if not password:
        raise RuntimeError("SEED_DEMO_PASSWORD berilmagan (.env.example ga qarang)")
    if get_settings().env == "prod":
        raise RuntimeError("Demo ma'lumot prod muhitga yuklanmaydi")

    report: list[str] = []
    for demo in DEMO_TENANTS:
        if await _exists(demo.id):
            await tenants.reapply_template(demo.id)
            loaded = await _load_demo_data(demo)
            await _link_telegram_ids(demo)
            report.append(
                f"{demo.slug}: allaqachon bor, shablon yangilandi"
                + (f", demo ma'lumot yuklandi ({loaded} bo'lim)" if loaded else "")
            )
            continue

        created = await tenants.provision_tenant(
            name=demo.name,
            slug=demo.slug,
            template_key=demo.template,
            owner=AccountLookup.email(demo.owner.email),
            owner_name=demo.owner.name,
            owner_password=password,
            tenant_id=demo.id,
        )
        async with db_context(
            tenant_id=created.tenant_id, account_id=created.owner_account_id
        ) as session:
            owner = await load_principal(
                session,
                tenant_id=created.tenant_id,
                account_id=created.owner_account_id,
                membership_id=created.owner_membership_id,
                session_id=None,
            )
            by_email: dict[str, UUID] = {}
            for person in demo.staff:
                member = await members.add_member(
                    session,
                    owner,
                    lookup=[AccountLookup.email(person.email)]
                    + ([AccountLookup.telegram(person.telegram_id)] if person.telegram_id else []),
                    display_name=person.name,
                    role_codes=list(person.roles),
                    reports_to_id=by_email.get(person.reports_to) if person.reports_to else None,
                    password=password,
                )
                by_email[person.email] = member.id
        loaded = await _load_demo_data(demo)
        await _link_telegram_ids(demo)
        report.append(
            f"{demo.slug}: yaratildi ({demo.template}, {len(demo.staff) + 1} xodim, "
            f"egasi: {demo.owner.email}, demo ma'lumot: {loaded} bo'lim)"
        )
    return report


async def _owner_ids(demo: DemoTenant) -> tuple[UUID, UUID]:
    async with db_context(login_lookup=AccountLookup.email(demo.owner.email).key) as session:
        account_id = await session.scalar(
            select(Account.id).where(Account.email == demo.owner.email)
        )
    if account_id is None:
        raise RuntimeError(f"{demo.slug}: egasi topilmadi")
    async with db_context(tenant_id=demo.id, account_id=account_id) as session:
        membership_id = await session.scalar(
            select(Membership.id).where(
                Membership.tenant_id == demo.id, Membership.account_id == account_id
            )
        )
    if membership_id is None:
        raise RuntimeError(f"{demo.slug}: egasi a'zoligi topilmadi")
    return account_id, membership_id


async def _load_demo_data(demo: DemoTenant) -> int:
    """Mahsulot, narx, mijoz, bitim, to'lov... — faqat kompaniyada hali biznes ma'lumot bo'lmasa."""
    account_id, membership_id = await _owner_ids(demo)
    async with db_context(tenant_id=demo.id, account_id=account_id) as session:
        if await demo_data.has_business_data(session, demo.id):
            return 0
        owner = await load_principal(
            session,
            tenant_id=demo.id,
            account_id=account_id,
            membership_id=membership_id,
            session_id=None,
        )
        return await demo_data.load(session, owner, demo.template)


async def _link_telegram_ids(demo: DemoTenant) -> None:
    """Demo shaxslar o'zini tasdiqlagan holatga keltiriladi: Telegram ulangan va parol o'ziniki
    (demo parol bitta — ikkala kompaniyaga ham kiradi)."""
    for person in (demo.owner, *demo.staff):
        lookup = AccountLookup.email(person.email)
        async with db_context(login_lookup=lookup.key) as session:
            account_id = await session.scalar(
                select(Account.id).where(Account.email == lookup.value)
            )
        if account_id is None:
            continue
        async with db_context(account_id=account_id) as session:
            account = await accounts.get_own_account(session, account_id)
            if account.password_hash is not None:
                account.password_origin = accounts.PASSWORD_PROVEN
            if person.telegram_id is not None:
                await accounts.link_telegram(session, account_id, person.telegram_id)
