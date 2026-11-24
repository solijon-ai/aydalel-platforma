"""Yadro: tenantlar, shaxslar, a'zolik, rollar, sessiyalar, audit, outbox.

Revision ID: 0001
Revises:
"""

from __future__ import annotations

from alembic import op

from platform_core.db.rls import (
    append_only_sql,
    grant_sql,
    tenant_rls_sql,
    tenant_table_sql,
    updated_at_trigger_sql,
)

revision: str = "0001"
down_revision: str | None = None
branch_labels = None
depends_on = None

_FUNCTIONS = [
    # RLS konteksti. Sozlama o'rnatilmagan yoki bo'sh bo'lsa NULL: hech qaysi qator mos kelmaydi.
    """
    CREATE FUNCTION app_tenant_id() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$
    """,
    """
    CREATE FUNCTION app_account_id() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('app.account_id', true), '')::uuid $$
    """,
    """
    CREATE FUNCTION app_login_lookup() RETURNS text LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('app.login_lookup', true), '') $$
    """,
    """
    CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$
    """,
    """
    CREATE FUNCTION forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN
         RAISE EXCEPTION '% jadvaliga faqat qo''shish mumkin', TG_TABLE_NAME
           USING ERRCODE = 'insufficient_privilege';
       END $$
    """,
]

_TABLES = [
    """
    CREATE TABLE tenants (
        id               uuid PRIMARY KEY DEFAULT uuidv7(),
        slug             text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
        name             text NOT NULL,
        template_key     text NOT NULL,
        enabled_modules  text[] NOT NULL DEFAULT '{}',
        languages        text[] NOT NULL DEFAULT '{uz,ru,en}',
        default_language text NOT NULL DEFAULT 'uz',
        base_currency    text NOT NULL DEFAULT 'UZS' CHECK (base_currency ~ '^[A-Z]{3}$'),
        timezone         text NOT NULL DEFAULT 'Asia/Tashkent',
        settings         jsonb NOT NULL DEFAULT '{}',
        status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
        created_at       timestamptz NOT NULL DEFAULT now(),
        updated_at       timestamptz NOT NULL DEFAULT now(),
        deleted_at       timestamptz
    )
    """,
    """
    CREATE TABLE accounts (
        id              uuid PRIMARY KEY DEFAULT uuidv7(),
        telegram_id     bigint UNIQUE,
        email           text UNIQUE CHECK (email = lower(email)),
        phone           text UNIQUE CHECK (phone ~ '^\\+[1-9][0-9]{6,14}$'),
        full_name       text NOT NULL,
        password_hash   text,
        totp_secret_enc text,
        totp_enabled_at timestamptz,
        locale          text NOT NULL DEFAULT 'uz',
        status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked')),
        created_at      timestamptz NOT NULL DEFAULT now(),
        updated_at      timestamptz NOT NULL DEFAULT now(),
        CHECK (telegram_id IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL)
    )
    """,
    """
    CREATE TABLE memberships (
        id             uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id      uuid NOT NULL REFERENCES tenants (id),
        account_id     uuid NOT NULL REFERENCES accounts (id),
        display_name   text NOT NULL,
        reports_to_id  uuid,
        status         text NOT NULL DEFAULT 'active'
                       CHECK (status IN ('invited', 'active', 'deactivated')),
        deactivated_at timestamptz,
        created_by     uuid,
        created_at     timestamptz NOT NULL DEFAULT now(),
        updated_at     timestamptz NOT NULL DEFAULT now(),
        deleted_at     timestamptz,
        UNIQUE (tenant_id, account_id),
        UNIQUE (tenant_id, id),
        FOREIGN KEY (tenant_id, reports_to_id) REFERENCES memberships (tenant_id, id),
        CHECK (reports_to_id IS DISTINCT FROM id)
    )
    """,
    "CREATE INDEX memberships_account_id_idx ON memberships (account_id)",
    """
    CREATE TABLE roles (
        id           uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id    uuid NOT NULL REFERENCES tenants (id),
        code         text NOT NULL CHECK (code ~ '^[a-z][a-z0-9_]{1,39}$'),
        name         jsonb NOT NULL,
        requires_2fa boolean NOT NULL DEFAULT false,
        is_system    boolean NOT NULL DEFAULT false,
        created_by   uuid,
        created_at   timestamptz NOT NULL DEFAULT now(),
        updated_at   timestamptz NOT NULL DEFAULT now(),
        deleted_at   timestamptz,
        UNIQUE (tenant_id, id)
    )
    """,
    "CREATE UNIQUE INDEX roles_tenant_code_key ON roles (tenant_id, code) WHERE deleted_at IS NULL",
    """
    CREATE TABLE role_permissions (
        id         uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id  uuid NOT NULL REFERENCES tenants (id),
        role_id    uuid NOT NULL,
        permission text NOT NULL,
        scope      text NOT NULL DEFAULT 'all' CHECK (scope IN ('own', 'team', 'all')),
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (role_id, permission),
        FOREIGN KEY (tenant_id, role_id) REFERENCES roles (tenant_id, id) ON DELETE CASCADE
    )
    """,
    "CREATE INDEX role_permissions_tenant_id_idx ON role_permissions (tenant_id)",
    """
    CREATE TABLE membership_roles (
        id            uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id     uuid NOT NULL REFERENCES tenants (id),
        membership_id uuid NOT NULL,
        role_id       uuid NOT NULL,
        created_by    uuid,
        created_at    timestamptz NOT NULL DEFAULT now(),
        UNIQUE (membership_id, role_id),
        FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships (tenant_id, id)
            ON DELETE CASCADE,
        FOREIGN KEY (tenant_id, role_id) REFERENCES roles (tenant_id, id)
    )
    """,
    "CREATE INDEX membership_roles_tenant_id_idx ON membership_roles (tenant_id)",
    "CREATE INDEX membership_roles_role_id_idx ON membership_roles (role_id)",
    """
    CREATE TABLE auth_sessions (
        id              uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id       uuid NOT NULL REFERENCES tenants (id),
        account_id      uuid NOT NULL REFERENCES accounts (id),
        membership_id   uuid NOT NULL,
        token_hash      text NOT NULL UNIQUE,
        prev_token_hash text,
        rotated_at      timestamptz,
        mfa_passed      boolean NOT NULL DEFAULT false,
        ip              text,
        user_agent      text,
        last_used_at    timestamptz,
        expires_at      timestamptz NOT NULL,
        revoked_at      timestamptz,
        revoke_reason   text,
        created_at      timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships (tenant_id, id)
    )
    """,
    "CREATE INDEX auth_sessions_account_id_idx ON auth_sessions (account_id)",
    "CREATE INDEX auth_sessions_membership_idx ON auth_sessions (tenant_id, membership_id)",
    "CREATE INDEX auth_sessions_prev_token_hash_idx ON auth_sessions (prev_token_hash)",
    """
    CREATE TABLE auth_events (
        id          uuid PRIMARY KEY DEFAULT uuidv7(),
        lookup_hash text NOT NULL,
        account_id  uuid,
        kind        text NOT NULL,
        ip          text,
        user_agent  text,
        created_at  timestamptz NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX auth_events_lookup_idx ON auth_events (lookup_hash, created_at DESC)",
    """
    CREATE TABLE audit_log (
        id                  uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id           uuid NOT NULL REFERENCES tenants (id),
        actor_account_id    uuid,
        actor_membership_id uuid,
        action              text NOT NULL,
        object_type         text NOT NULL,
        object_id           text,
        old_values          jsonb,
        new_values          jsonb,
        ip                  text,
        user_agent          text,
        request_id          text,
        created_at          timestamptz NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX audit_log_tenant_idx ON audit_log (tenant_id, id DESC)",
    "CREATE INDEX audit_log_object_idx ON audit_log (tenant_id, object_type, object_id)",
    """
    CREATE TABLE outbox_events (
        id           uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id    uuid NOT NULL REFERENCES tenants (id),
        event_type   text NOT NULL,
        payload      jsonb NOT NULL DEFAULT '{}',
        processed_at timestamptz,
        attempts     integer NOT NULL DEFAULT 0,
        last_error   text,
        created_at   timestamptz NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX outbox_events_pending_idx ON outbox_events (tenant_id, id) "
    "WHERE processed_at IS NULL",
]

_ACTIVE_MEMBER = "m.status = 'active' AND m.deleted_at IS NULL"

_SECURITY = [
    "GRANT USAGE ON SCHEMA public TO app_user",
    # --- Oddiy tenant jadvallari: faqat tenant_isolation ---
    *tenant_table_sql("roles"),
    *tenant_table_sql("role_permissions", updated_at=False),
    *tenant_table_sql("membership_roles", updated_at=False),
    *tenant_table_sql("outbox_events", updated_at=False),
    # --- memberships: foydalanuvchi o'z a'zoliklarini boshqa tenantlarda ham ko'radi ---
    *tenant_table_sql("memberships"),
    "CREATE POLICY own_memberships ON memberships FOR SELECT USING (account_id = app_account_id())",
    # --- tenants: o'zi a'zo bo'lgan kompaniyalar; worker faqat ro'yxatni ko'radi ---
    "ALTER TABLE tenants ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE tenants FORCE ROW LEVEL SECURITY",
    "CREATE POLICY tenant_isolation ON tenants "
    "USING (id = app_tenant_id()) WITH CHECK (id = app_tenant_id())",
    "CREATE POLICY member_tenants ON tenants FOR SELECT USING (EXISTS ("
    "SELECT 1 FROM memberships m WHERE m.tenant_id = tenants.id "
    f"AND m.account_id = app_account_id() AND {_ACTIVE_MEMBER}))",
    "CREATE POLICY worker_tenant_list ON tenants FOR SELECT TO app_worker USING (true)",
    grant_sql("tenants", "SELECT, INSERT, UPDATE"),
    updated_at_trigger_sql("tenants"),
    # --- accounts: o'zi, o'z tenantidagi xodimlar yoki aniq kalit bo'yicha qidiruv ---
    "ALTER TABLE accounts ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE accounts FORCE ROW LEVEL SECURITY",
    "CREATE POLICY account_self ON accounts "
    "USING (id = app_account_id()) WITH CHECK (id = app_account_id())",
    "CREATE POLICY account_colleagues ON accounts FOR SELECT USING (EXISTS ("
    "SELECT 1 FROM memberships m WHERE m.account_id = accounts.id "
    "AND m.tenant_id = app_tenant_id()))",
    "CREATE POLICY account_lookup ON accounts FOR SELECT USING ("
    "'tg:' || telegram_id::text = app_login_lookup() "
    "OR 'email:' || email = app_login_lookup() "
    "OR 'phone:' || phone = app_login_lookup())",
    # Yangi shaxs faqat aniq kalit bilan yaratiladi (taklif qilish, tenant ochish).
    "CREATE POLICY account_create ON accounts FOR INSERT WITH CHECK ("
    "'tg:' || telegram_id::text = app_login_lookup() "
    "OR 'email:' || email = app_login_lookup() "
    "OR 'phone:' || phone = app_login_lookup())",
    grant_sql("accounts", "SELECT, INSERT, UPDATE"),
    updated_at_trigger_sql("accounts"),
    # --- auth_sessions: tenant, sessiya egasi yoki refresh token xeshi bo'yicha ---
    *tenant_rls_sql("auth_sessions"),
    "CREATE POLICY session_owner ON auth_sessions "
    "USING (account_id = app_account_id()) WITH CHECK (account_id = app_account_id())",
    "CREATE POLICY session_token_lookup ON auth_sessions FOR SELECT USING ("
    "'rt:' || token_hash = app_login_lookup() OR 'rt:' || prev_token_hash = app_login_lookup())",
    grant_sql("auth_sessions"),
    # --- auth_events: faqat qo'shish; o'qish aniq kalit yoki o'z shaxsi bo'yicha ---
    "ALTER TABLE auth_events ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE auth_events FORCE ROW LEVEL SECURITY",
    "CREATE POLICY auth_events_insert ON auth_events FOR INSERT WITH CHECK (true)",
    "CREATE POLICY auth_events_select ON auth_events FOR SELECT USING ("
    "lookup_hash = encode(sha256(convert_to(coalesce(app_login_lookup(), ''), 'UTF8')), 'hex') "
    "OR account_id = app_account_id())",
    grant_sql("auth_events", "SELECT, INSERT"),
    *append_only_sql("auth_events"),
    # --- audit_log: faqat qo'shish (CLAUDE.md 4.4) ---
    *tenant_rls_sql("audit_log"),
    grant_sql("audit_log", "SELECT, INSERT"),
    *append_only_sql("audit_log"),
]

_DROP = [
    "DROP TABLE IF EXISTS outbox_events, audit_log, auth_events, auth_sessions, "
    "membership_roles, role_permissions, roles, memberships, accounts, tenants CASCADE",
    "DROP FUNCTION IF EXISTS forbid_mutation(), set_updated_at(), app_login_lookup(), "
    "app_account_id(), app_tenant_id()",
    "REVOKE USAGE ON SCHEMA public FROM app_user",
]


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_FUNCTIONS + _TABLES + _SECURITY)


def downgrade() -> None:
    _run(_DROP)
