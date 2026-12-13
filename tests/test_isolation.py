"""Tenant izolyatsiyasi: A kompaniya B kompaniyaning birorta ham qatorini o'qiy/yoza olmaydi.

Testlar ilova kodini chetlab, to'g'ridan-to'g'ri SQL bilan ishlaydi: ilovada xato bo'lsa ham
bazaning o'zi himoya qilishi kerak (CLAUDE.md 4.1, 13).
"""

from __future__ import annotations

from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_core.db.session import db_context, set_scope
from tests.helpers import Company, add_staff, make_company, prove_identity

# Kompaniya ochilgandan keyin ichida albatta qator bo'ladigan jadvallar.
_POPULATED = {
    "roles",
    "role_permissions",
    "memberships",
    "membership_roles",
    "audit_log",
    "outbox_events",
}


async def _tenant_tables(engine: AsyncEngine) -> list[str]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text(
                """
                SELECT c.relname FROM pg_class c
                JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id'
                WHERE c.relkind IN ('r', 'p') AND c.relnamespace = 'public'::regnamespace
                ORDER BY 1
                """
            )
        )
        return [str(row[0]) for row in rows]


async def _count(table: str, tenant_filter: UUID, *, as_tenant: UUID | None) -> int:
    async with db_context(tenant_id=as_tenant) as session:
        result = await session.execute(
            text(f"SELECT count(*) FROM {table} WHERE tenant_id = :t"), {"t": tenant_filter}
        )
        return int(result.scalar_one())


@pytest.fixture
async def pair() -> tuple[Company, Company]:
    """Ikki xil sohadagi ikkita kompaniya."""
    return await make_company("dealer_wholesale"), await make_company("services")


async def test_tenant_cannot_read_other_tenant_rows(
    pair: tuple[Company, Company], owner_engine: AsyncEngine
) -> None:
    a, b = pair
    tables = await _tenant_tables(owner_engine)
    assert set(tables) >= _POPULATED
    for table in tables:
        assert await _count(table, b.tenant_id, as_tenant=a.tenant_id) == 0, table
        assert await _count(table, a.tenant_id, as_tenant=b.tenant_id) == 0, table
        if table in _POPULATED:
            # Nazorat: o'z kontekstida qatorlar bor, ya'ni yuqoridagi 0 — haqiqatan RLS natijasi.
            assert await _count(table, b.tenant_id, as_tenant=b.tenant_id) > 0, table


async def test_without_tenant_context_nothing_is_visible(
    pair: tuple[Company, Company], owner_engine: AsyncEngine
) -> None:
    a, _ = pair
    for table in await _tenant_tables(owner_engine):
        assert await _count(table, a.tenant_id, as_tenant=None) == 0, table
    async with db_context() as session:
        assert (await session.execute(text("SELECT count(*) FROM tenants"))).scalar_one() == 0
        assert (await session.execute(text("SELECT count(*) FROM accounts"))).scalar_one() == 0


async def test_table_owner_is_also_subject_to_rls(
    pair: tuple[Company, Company], owner_engine: AsyncEngine
) -> None:
    """FORCE ROW LEVEL SECURITY: migratsiya roli ham kontekstsiz ma'lumot ko'rmaydi."""
    async with owner_engine.connect() as conn:
        for table in ("tenants", "accounts", "memberships", "audit_log"):
            assert (await conn.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one() == 0


async def test_tenant_cannot_write_into_other_tenant(pair: tuple[Company, Company]) -> None:
    a, b = pair
    with pytest.raises(DBAPIError, match="row-level security"):
        async with db_context(tenant_id=a.tenant_id) as session:
            await session.execute(
                text(
                    "INSERT INTO roles (tenant_id, code, name) "
                    "VALUES (:t, 'intruder', '{\"uz\": \"x\"}')"
                ),
                {"t": b.tenant_id},
            )

    async with db_context(tenant_id=a.tenant_id) as session:
        updated = await session.execute(
            text("UPDATE roles SET code = 'hacked' WHERE tenant_id = :t"), {"t": b.tenant_id}
        )
        deleted = await session.execute(
            text("DELETE FROM membership_roles WHERE tenant_id = :t"), {"t": b.tenant_id}
        )
        renamed = await session.execute(
            text("UPDATE tenants SET name = 'hacked' WHERE id = :t"), {"t": b.tenant_id}
        )
        assert (updated.rowcount, deleted.rowcount, renamed.rowcount) == (0, 0, 0)  # type: ignore[attr-defined]


async def test_row_cannot_be_moved_to_other_tenant(pair: tuple[Company, Company]) -> None:
    a, b = pair
    with pytest.raises(DBAPIError, match="row-level security"):
        async with db_context(tenant_id=a.tenant_id) as session:
            await session.execute(
                text("UPDATE roles SET tenant_id = :b WHERE tenant_id = :a AND code = 'manager'"),
                {"a": a.tenant_id, "b": b.tenant_id},
            )


async def test_cross_tenant_reference_is_rejected(pair: tuple[Company, Company]) -> None:
    """Kompozit tashqi kalit: A'dagi xodimga B'ning rolini biriktirib bo'lmaydi."""
    a, b = pair
    async with db_context(tenant_id=b.tenant_id) as session:
        foreign_role = (
            await session.execute(text("SELECT id FROM roles WHERE code = 'owner'"))
        ).scalar_one()
    with pytest.raises(IntegrityError):
        async with db_context(tenant_id=a.tenant_id) as session:
            await session.execute(
                text(
                    "INSERT INTO membership_roles (tenant_id, membership_id, role_id) "
                    "VALUES (:t, :m, :r)"
                ),
                {"t": a.tenant_id, "m": a.owner_membership_id, "r": foreign_role},
            )


async def test_tenant_sees_only_its_own_tenant_row(pair: tuple[Company, Company]) -> None:
    a, b = pair
    async with db_context(tenant_id=a.tenant_id) as session:
        ids = (await session.execute(text("SELECT id FROM tenants"))).scalars().all()
    assert ids == [a.tenant_id]
    assert b.tenant_id not in ids


async def test_accounts_are_visible_only_to_colleagues(pair: tuple[Company, Company]) -> None:
    a, b = pair
    _, colleague_email = await add_staff(a, ["manager"])
    async with db_context(tenant_id=a.tenant_id) as session:
        emails = set((await session.execute(text("SELECT email FROM accounts"))).scalars().all())
    assert {a.owner_email, colleague_email} <= emails
    assert b.owner_email not in emails


async def test_account_lookup_reveals_exactly_one_account(pair: tuple[Company, Company]) -> None:
    a, b = pair
    async with db_context(login_lookup=f"email:{b.owner_email}") as session:
        emails = (await session.execute(text("SELECT email FROM accounts"))).scalars().all()
        assert emails == [b.owner_email]
        # Aniq kalit bilmasdan (masalan, LIKE bilan) boshqalarni ko'rib bo'lmaydi.
        await set_scope(session, login_lookup="email:%")
        assert (await session.execute(text("SELECT count(*) FROM accounts"))).scalar_one() == 0
    assert a.owner_email != b.owner_email


async def test_account_cannot_be_modified_by_colleague(pair: tuple[Company, Company]) -> None:
    a, _ = pair
    member, _ = await add_staff(a, ["manager"])
    async with db_context(tenant_id=a.tenant_id, account_id=a.owner_account_id) as session:
        result = await session.execute(
            text("UPDATE accounts SET password_hash = 'x' WHERE id = :id"),
            {"id": member.account_id},
        )
        assert result.rowcount == 0  # type: ignore[attr-defined]


async def test_member_sees_own_memberships_across_tenants(pair: tuple[Company, Company]) -> None:
    """Bitta shaxs ikki kompaniyada: o'z a'zoliklarini ko'radi, boshqalarnikini emas."""
    a, b = pair
    shared, email = await add_staff(a, ["marketer"])
    await add_staff(b, ["receptionist"], telegram_id=await prove_identity(email))
    async with db_context(account_id=shared.account_id) as session:
        tenants = (
            (await session.execute(text("SELECT tenant_id FROM memberships ORDER BY 1")))
            .scalars()
            .all()
        )
        visible_tenants = (await session.execute(text("SELECT id FROM tenants"))).scalars().all()
    assert sorted(tenants) == sorted([a.tenant_id, b.tenant_id])
    assert sorted(visible_tenants) == sorted([a.tenant_id, b.tenant_id])


async def test_worker_role_lists_tenants_but_reads_no_data(
    pair: tuple[Company, Company], worker_engine: AsyncEngine
) -> None:
    a, b = pair
    async with worker_engine.connect() as conn:
        ids = set((await conn.execute(text("SELECT id FROM tenants"))).scalars().all())
        assert {a.tenant_id, b.tenant_id} <= ids
        for table in ("memberships", "roles", "audit_log", "outbox_events", "accounts"):
            assert (await conn.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one() == 0


async def test_audit_log_is_append_only(
    pair: tuple[Company, Company], owner_engine: AsyncEngine
) -> None:
    a, _ = pair
    for statement in ("UPDATE audit_log SET action = 'x'", "DELETE FROM audit_log"):
        with pytest.raises(DBAPIError, match="permission denied"):
            async with db_context(tenant_id=a.tenant_id) as session:
                await session.execute(text(statement))

    # Jadval egasi (migratsiya roli) ham o'zgartira olmaydi: trigger to'xtatadi.
    for statement in (
        "UPDATE audit_log SET action = 'x'",
        "DELETE FROM audit_log",
        "TRUNCATE audit_log",
    ):
        with pytest.raises(DBAPIError, match="faqat qo'shish mumkin"):
            async with owner_engine.begin() as conn:
                await conn.execute(
                    text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(a.tenant_id)}
                )
                await conn.execute(text(statement))


async def test_invalid_tenant_context_fails_closed() -> None:
    with pytest.raises(DBAPIError):
        async with db_context() as session:
            await session.execute(text("SELECT set_config('app.tenant_id', 'not-a-uuid', true)"))
            await session.execute(text("SELECT count(*) FROM roles"))


async def test_tenant_context_does_not_leak_between_transactions(
    pair: tuple[Company, Company],
) -> None:
    a, _ = pair
    async with db_context(tenant_id=a.tenant_id) as session:
        assert (await session.execute(text("SELECT count(*) FROM roles"))).scalar_one() > 0
    for _ in range(5):  # hovuzdagi istalgan ulanishda kontekst qolmagan bo'lishi kerak
        async with db_context() as session:
            assert (await session.execute(text("SELECT count(*) FROM roles"))).scalar_one() == 0


async def test_unknown_tenant_id_sees_nothing() -> None:
    async with db_context(tenant_id=uuid4()) as session:
        assert (await session.execute(text("SELECT count(*) FROM roles"))).scalar_one() == 0
