"""Qo'riqchi testlar: baza tuzilishining o'zi xavfsizlik qoidalariga mosligini tekshiradi.

Yangi jadval RLS'siz qo'shilsa yoki policy o'zgarsa — shu testlar yiqiladi (CLAUDE.md 4.1, 15).
"""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_core.models import Base

# Tenantga bog'liq bo'lmagan xizmat jadvallari.
_NO_RLS = {"alembic_version"}

# `tenant_isolation` dan tashqari policy'lar. Har biri RLS'ni kengaytiradi, shuning uchun
# ro'yxat ochiq yozilgan: yangi policy qo'shilsa shu yerda ongli ravishda tasdiqlanadi.
_EXTRA_POLICIES = {
    "accounts": {"account_self", "account_colleagues", "account_lookup", "account_create"},
    "auth_events": {"auth_events_insert", "auth_events_select"},
    "auth_sessions": {"session_owner", "session_token_lookup"},
    "memberships": {"own_memberships"},
    # platform_admin_tenants: platforma admini faqat kompaniyalar ro'yxatini (nom, shablon) ko'radi.
    "tenants": {
        "member_tenants",
        "worker_tenant_list",
        "tenant_public_slug",
        "platform_admin_tenants",
    },
    "sequence_enrollments": {"enrollment_unsubscribe"},
    "plans": {"plans_read"},
    # Platforma darajasi (tenantga tegishli emas). Admin faqat o'z qatorini ko'radi va faqat
    # jadval egasi (serverdagi CLI) tayinlaydi; sozlamani hamma o'qiydi (sir shifrlangan),
    # faqat platforma admini yozadi (test_platform_admin.py).
    "platform_admins": {"platform_admin_self", "platform_admin_owner"},
    "platform_settings": {
        "platform_settings_read",
        "platform_settings_insert",
        "platform_settings_update",
        "platform_settings_delete",
    },
}


async def _rows(engine: AsyncEngine, sql: str) -> list[tuple[object, ...]]:
    async with engine.connect() as conn:
        return [tuple(row) for row in (await conn.execute(text(sql))).all()]


async def test_every_table_has_forced_rls(owner_engine: AsyncEngine) -> None:
    rows = await _rows(
        owner_engine,
        """
        SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
        WHERE relkind IN ('r', 'p') AND relnamespace = 'public'::regnamespace
        """,
    )
    assert rows, "jadvallar topilmadi"
    unprotected = [
        name for name, enabled, forced in rows if name not in _NO_RLS and not (enabled and forced)
    ]
    assert unprotected == [], f"RLS yoqilmagan yoki majburlanmagan: {unprotected}"


async def test_tenant_tables_have_isolation_policy(owner_engine: AsyncEngine) -> None:
    tables = await _rows(
        owner_engine,
        """
        SELECT c.relname FROM pg_class c
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
        WHERE c.relkind IN ('r', 'p') AND c.relnamespace = 'public'::regnamespace
        """,
    )
    assert len(tables) >= 6
    policies = await _rows(
        owner_engine,
        """
        SELECT c.relname, p.polcmd::text, p.polroles::text,
               pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid)
        FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
        WHERE p.polname = 'tenant_isolation' AND p.polpermissive
        """,
    )
    by_table = {row[0]: row[1:] for row in policies}
    for (table,) in tables:
        assert table in by_table, f"{table}: tenant_isolation policy yo'q"
        command, roles, using, with_check = by_table[table]
        assert command == "*", f"{table}: policy barcha amallarga (ALL) tegishli bo'lishi kerak"
        assert roles == "{0}", f"{table}: policy barcha rollarga (PUBLIC) tegishli bo'lishi kerak"
        assert using == "(tenant_id = app_tenant_id())", f"{table}: USING {using}"
        assert with_check == "(tenant_id = app_tenant_id())", f"{table}: WITH CHECK {with_check}"


async def test_tenant_id_is_not_null(owner_engine: AsyncEngine) -> None:
    nullable = await _rows(
        owner_engine,
        """
        SELECT table_name FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name = 'tenant_id' AND is_nullable = 'YES'
        """,
    )
    assert nullable == []


async def test_no_unreviewed_policies(owner_engine: AsyncEngine) -> None:
    rows = await _rows(
        owner_engine,
        """
        SELECT c.relname, p.polname FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
        WHERE c.relnamespace = 'public'::regnamespace AND p.polname <> 'tenant_isolation'
        """,
    )
    actual: dict[str, set[str]] = {}
    for table, policy in rows:
        actual.setdefault(str(table), set()).add(str(policy))
    assert actual == _EXTRA_POLICIES


async def test_restrictive_policies_are_not_used(owner_engine: AsyncEngine) -> None:
    # Bu testlar permissive policy'lar mantiqiga tayanadi.
    assert await _rows(owner_engine, "SELECT polname FROM pg_policy WHERE NOT polpermissive") == []


async def test_app_roles_cannot_bypass_rls(owner_engine: AsyncEngine) -> None:
    rows = await _rows(
        owner_engine,
        """
        SELECT rolname, rolsuper, rolbypassrls, rolcreaterole FROM pg_roles
        WHERE rolname IN ('app_owner', 'app_user', 'app_worker')
        """,
    )
    assert {row[0] for row in rows} == {"app_owner", "app_user", "app_worker"}
    assert all(row[1:] == (False, False, False) for row in rows), rows


async def test_append_only_tables_grant_no_mutation(owner_engine: AsyncEngine) -> None:
    for table in ("audit_log", "auth_events"):
        privileges = await _rows(
            owner_engine,
            f"""
            SELECT has_table_privilege('app_user', '{table}', 'UPDATE'),
                   has_table_privilege('app_user', '{table}', 'DELETE'),
                   has_table_privilege('app_user', '{table}', 'TRUNCATE'),
                   has_table_privilege('app_worker', '{table}', 'UPDATE'),
                   has_table_privilege('app_worker', '{table}', 'DELETE')
            """,
        )
        assert privileges == [(False, False, False, False, False)], table


async def test_app_user_cannot_change_schema(owner_engine: AsyncEngine) -> None:
    rows = await _rows(
        owner_engine,
        "SELECT has_schema_privilege('app_user', 'public', 'CREATE'), "
        "has_database_privilege('app_user', current_database(), 'CREATE')",
    )
    assert rows == [(False, False)]


async def test_models_match_database_columns(owner_engine: AsyncEngine) -> None:
    """Migratsiya qo'lda yoziladi, shuning uchun modellar bilan farq qilmasligini tekshiramiz."""
    rows = await _rows(
        owner_engine,
        "SELECT table_name, column_name FROM information_schema.columns "
        "WHERE table_schema = 'public'",
    )
    database: dict[str, set[str]] = {}
    for table, column in rows:
        database.setdefault(str(table), set()).add(str(column))
    database.pop("alembic_version", None)

    models = {table.name: {c.name for c in table.columns} for table in Base.metadata.sorted_tables}
    assert models == database
