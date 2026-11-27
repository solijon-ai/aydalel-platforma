"""Platforma adminlari va platforma sozlamalari (super admin).

Umumiy AI kaliti va xodimlar boti tokeni avval faqat `.env`da turardi. Endi panel orqali
kiritiladi: sir bazada envelope encryption bilan saqlanadi (master kalit muhitda qoladi).

- `platform_admins` — kim platforma admini. Ilova roli faqat O'ZINING qatorini o'qiy oladi,
  yoza olmaydi: admin faqat serverda, jadval egasi nomidan (CLI) tayinlanadi. Panel orqali
  hech kim o'zini yoki boshqani admin qila olmaydi.
- `platform_settings` — kalit → qiymat. Hamma o'qiydi (API va worker; sir shifrlangan),
  faqat platforma admini yozadi (policy `platform_admins`ga qaraydi).

Revision ID: 0010
Revises: 0009
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import drop_tables
from platform_core.db.rls import grant_sql, updated_at_trigger_sql

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels = None
depends_on = None

_IS_ADMIN = "EXISTS (SELECT 1 FROM platform_admins p WHERE p.account_id = app_account_id())"

_TABLES: list[str] = [
    """
    CREATE TABLE platform_admins (
        account_id uuid PRIMARY KEY REFERENCES accounts (id),
        note       text,
        created_at timestamptz NOT NULL DEFAULT now()
    )
    """,
    "ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE platform_admins FORCE ROW LEVEL SECURITY",
    "CREATE POLICY platform_admin_self ON platform_admins FOR SELECT "
    "USING (account_id = app_account_id())",
    # Tayinlash va bekor qilish — faqat jadval egasi (serverdagi CLI); ilova rollariga yozish yo'q.
    "CREATE POLICY platform_admin_owner ON platform_admins FOR ALL TO app_owner "
    "USING (true) WITH CHECK (true)",
    grant_sql("platform_admins", "SELECT"),
    """
    CREATE TABLE platform_settings (
        key        text PRIMARY KEY CHECK (key IN ('llm_api_key', 'staff_bot_token',
                   'staff_bot_username')),
        value      text,
        ciphertext text,
        updated_by uuid REFERENCES accounts (id),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CHECK ((value IS NULL) <> (ciphertext IS NULL))
    )
    """,
    "ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE platform_settings FORCE ROW LEVEL SECURITY",
    "CREATE POLICY platform_settings_read ON platform_settings FOR SELECT USING (true)",
    f"CREATE POLICY platform_settings_insert ON platform_settings FOR INSERT WITH CHECK ({_IS_ADMIN})",
    f"CREATE POLICY platform_settings_update ON platform_settings FOR UPDATE "
    f"USING ({_IS_ADMIN}) WITH CHECK ({_IS_ADMIN})",
    f"CREATE POLICY platform_settings_delete ON platform_settings FOR DELETE USING ({_IS_ADMIN})",
    grant_sql("platform_settings", "SELECT, INSERT, UPDATE, DELETE"),
    updated_at_trigger_sql("platform_settings"),
]

_DROP = drop_tables("platform_settings", "platform_admins")


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
