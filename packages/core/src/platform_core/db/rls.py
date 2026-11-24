"""Migratsiyalar uchun RLS yordamchilari. Yangi biznes jadvali shu orqali himoyalanadi.

Ishlatish (migratsiyada):

    for stmt in tenant_table_sql("deals"):
        op.get_bind().exec_driver_sql(stmt)
"""

from __future__ import annotations

APP_ROLE = "app_user"


def tenant_rls_sql(table: str) -> list[str]:
    """RLS'ni yoqadi, majburlaydi va standart `tenant_isolation` policy'sini yaratadi."""
    return [
        f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY",
        f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY",
        f"CREATE POLICY tenant_isolation ON {table} "
        "USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id())",
    ]


def grant_sql(table: str, privileges: str = "SELECT, INSERT, UPDATE, DELETE") -> str:
    return f"GRANT {privileges} ON {table} TO {APP_ROLE}"


def updated_at_trigger_sql(table: str) -> str:
    return (
        f"CREATE TRIGGER {table}_set_updated_at BEFORE UPDATE ON {table} "
        "FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
    )


def append_only_sql(table: str) -> list[str]:
    """UPDATE / DELETE / TRUNCATE ni hamma uchun (jadval egasi uchun ham) taqiqlaydi."""
    return [
        f"CREATE TRIGGER {table}_append_only BEFORE UPDATE OR DELETE ON {table} "
        "FOR EACH ROW EXECUTE FUNCTION forbid_mutation()",
        f"CREATE TRIGGER {table}_no_truncate BEFORE TRUNCATE ON {table} "
        "FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation()",
    ]


def tenant_table_sql(table: str, *, updated_at: bool = True) -> list[str]:
    """Oddiy tenant jadvali uchun to'liq to'plam: RLS + policy + huquqlar + trigger."""
    statements = [*tenant_rls_sql(table), grant_sql(table)]
    if updated_at:
        statements.append(updated_at_trigger_sql(table))
    return statements
