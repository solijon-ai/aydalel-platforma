"""AI jurnali va xulosalar, fayllar, tariflar va obuna.

Revision ID: 0009
Revises: 0008
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables
from platform_core.db.rls import grant_sql, tenant_rls_sql, updated_at_trigger_sql

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels = None
depends_on = None

_TABLES: list[str] = [
    *business_table(
        "ai_requests",
        """
        membership_id   uuid,
        purpose         text NOT NULL,
        model           text NOT NULL,
        object_type     text,
        object_id       uuid,
        request_summary text NOT NULL,
        response_text   text NOT NULL,
        stop_reason     text NOT NULL,
        input_tokens    integer NOT NULL DEFAULT 0,
        output_tokens   integer NOT NULL DEFAULT 0,
        latency_ms      integer NOT NULL DEFAULT 0
        """,
        refs={"membership_id": "memberships"},
        append_only=True,
    ),
    *business_table(
        "ai_insights",
        """
        kind         text NOT NULL CHECK (kind IN ('weekly_summary', 'ads', 'content', 'call_coaching',
                     'tender', 'other')),
        period_start date,
        period_end   date,
        content      jsonb NOT NULL DEFAULT '{}',
        source       text NOT NULL DEFAULT 'ai' CHECK (source IN ('ai', 'rules'))
        """,
    ),
    *business_table(
        "stored_files",
        """
        key      text NOT NULL,
        filename text NOT NULL,
        mime     text NOT NULL,
        size     bigint NOT NULL CHECK (size > 0),
        sha256   text NOT NULL,
        purpose  text NOT NULL,
        public   boolean NOT NULL DEFAULT false
        """,
        indexes=["CREATE UNIQUE INDEX stored_files_key_uniq ON stored_files (tenant_id, key)"],
    ),
    # Tariflar platforma darajasida (tenant ma'lumoti emas): hamma o'qiydi, faqat egasi yozadi.
    """
    CREATE TABLE plans (
        id            uuid PRIMARY KEY DEFAULT uuidv7(),
        code          text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9][a-z0-9_-]{1,40}$'),
        name          jsonb NOT NULL,
        price_monthly numeric(18,2) NOT NULL CHECK (price_monthly >= 0),
        currency      text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        limits        jsonb NOT NULL DEFAULT '{}',
        active        boolean NOT NULL DEFAULT true,
        created_at    timestamptz NOT NULL DEFAULT now(),
        updated_at    timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    INSERT INTO plans (code, name, price_monthly, currency, limits) VALUES
    ('radar', '{"uz": "Tender radari", "ru": "Тендерный радар", "en": "Tender radar"}', 49, 'USD',
     '{"seats": 3, "modules": ["radar"]}'),
    ('start', '{"uz": "Start", "ru": "Старт", "en": "Start"}', 99, 'USD',
     '{"seats": 5, "modules": ["marketing", "ads", "retention"]}'),
    ('business', '{"uz": "Biznes", "ru": "Бизнес", "en": "Business"}', 299, 'USD',
     '{"seats": 25, "modules": "*"}'),
    ('enterprise', '{"uz": "Korporativ", "ru": "Корпоративный", "en": "Enterprise"}', 0, 'USD',
     '{"seats": null, "modules": "*", "white_label": true}')
    """,
    # Tarif ma'lumoti RLS yoqilishidan oldin yoziladi (FORCE egasiga ham amal qiladi).
    "ALTER TABLE plans ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE plans FORCE ROW LEVEL SECURITY",
    "CREATE POLICY plans_read ON plans FOR SELECT USING (true)",
    grant_sql("plans", "SELECT"),
    updated_at_trigger_sql("plans"),
    """
    CREATE TABLE subscriptions (
        id          uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id   uuid NOT NULL REFERENCES tenants (id),
        plan_code   text NOT NULL REFERENCES plans (code),
        status      text NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'past_due',
                    'canceled')),
        seats       integer CHECK (seats > 0),
        started_at  timestamptz NOT NULL DEFAULT now(),
        period_end  timestamptz,
        canceled_at timestamptz,
        created_at  timestamptz NOT NULL DEFAULT now(),
        updated_at  timestamptz NOT NULL DEFAULT now()
    )
    """,
    "CREATE UNIQUE INDEX subscriptions_active_uniq ON subscriptions (tenant_id) WHERE status <> 'canceled'",
    *tenant_rls_sql("subscriptions"),
    grant_sql("subscriptions", "SELECT, INSERT, UPDATE"),
    updated_at_trigger_sql("subscriptions"),
]

_DROP = drop_tables("subscriptions", "plans", "stored_files", "ai_insights", "ai_requests")


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
