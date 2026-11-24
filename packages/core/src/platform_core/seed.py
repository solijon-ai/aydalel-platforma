"""Demo ma'lumot: ikkita, bir-biridan butunlay farqli sohadagi tenant.

Ikkinchi tenant ataylab boshqa shablondan ochiladi: platforma faqat Aydalel uchun emas,
universal ekanini har doim shu bilan tekshiramiz (CLAUDE.md 11-bo'lim).

Barcha ma'lumot to'qima. Parol `SEED_DEMO_PASSWORD` dan olinadi, kodga yozilmaydi.
"""

from __future__ import annotations

from dataclasses import dataclass
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import select

from platform_core.config import get_settings
from platform_core.db.session import db_context
from platform_core.models import Tenant
from platform_core.rbac import load_principal
from platform_core.services import members, tenants
from platform_core.services.accounts import AccountLookup


@dataclass(frozen=True, slots=True)
class DemoMember:
    email: str
    name: str
    roles: tuple[str, ...]
    reports_to: str | None = None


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


# Ikkala kompaniyada ham ishlaydigan marketolog: bitta shaxs — ikkita a'zolik.
_SHARED_MARKETER = "marketolog@demo.test"

DEMO_TENANTS: tuple[DemoTenant, ...] = (
    DemoTenant(
        slug="aydalel-demo",
        name="Aydalel (demo)",
        template="dealer_wholesale",
        owner=DemoMember("direktor@aydalel-demo.test", "Demo Direktor", ("owner",)),
        staff=(
            DemoMember("savdo@aydalel-demo.test", "Demo Savdo rahbari", ("sales_head",)),
            DemoMember(
                "menejer1@aydalel-demo.test",
                "Demo Menejer 1",
                ("manager",),
                reports_to="savdo@aydalel-demo.test",
            ),
            DemoMember(
                "menejer2@aydalel-demo.test",
                "Demo Menejer 2",
                ("manager",),
                reports_to="savdo@aydalel-demo.test",
            ),
            DemoMember("buxgalter@aydalel-demo.test", "Demo Buxgalter", ("accountant",)),
            DemoMember("ombor@aydalel-demo.test", "Demo Omborchi", ("warehouse",)),
            DemoMember(_SHARED_MARKETER, "Demo Marketolog", ("marketer",)),
        ),
    ),
    DemoTenant(
        slug="oquv-markazi-demo",
        name="O'quv markazi (demo)",
        template="services",
        owner=DemoMember("rahbar@oquv-demo.test", "Demo Rahbar", ("owner",)),
        staff=(
            DemoMember("qabul@oquv-demo.test", "Demo Qabulxona", ("receptionist",)),
            DemoMember("ustoz@oquv-demo.test", "Demo Ustoz", ("specialist",)),
            DemoMember(_SHARED_MARKETER, "Demo Marketolog", ("receptionist",)),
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
            report.append(f"{demo.slug}: allaqachon bor, shablon yangilandi")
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
                    lookup=AccountLookup.email(person.email),
                    display_name=person.name,
                    role_codes=list(person.roles),
                    reports_to_id=by_email.get(person.reports_to) if person.reports_to else None,
                    password=password,
                )
                by_email[person.email] = member.id
        report.append(
            f"{demo.slug}: yaratildi ({demo.template}, {len(demo.staff) + 1} xodim, "
            f"egasi: {demo.owner.email})"
        )
    return report
