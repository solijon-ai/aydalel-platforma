"""Sotuv metodikasi, KPI, mukofot, telefoniya, dala savdosi.

Revision ID: 0006
Revises: 0005
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels = None
depends_on = None

_CODE = "text NOT NULL CHECK ({c} ~ '^[a-z0-9][a-z0-9_.-]{{0,62}}$')"


def _uniq(table: str, columns: str, where: str = "deleted_at IS NULL") -> str:
    return f"CREATE UNIQUE INDEX {table}_uniq ON {table} (tenant_id, {columns}) WHERE {where}"


_TABLES: list[str] = [
    *business_table(
        "playbooks",
        f"""
        code         {_CODE.format(c="code")},
        name         jsonb NOT NULL,
        client_kinds text[] NOT NULL DEFAULT '{{}}',
        steps        jsonb NOT NULL DEFAULT '[]',
        is_default   boolean NOT NULL DEFAULT false,
        active       boolean NOT NULL DEFAULT true
        """,
        indexes=[_uniq("playbooks", "code")],
    ),
    *business_table(
        "objections",
        f"""
        code      {_CODE.format(c="code")},
        category  text NOT NULL CHECK (category IN ('time', 'money', 'fit', 'authority', 'other')),
        title     jsonb NOT NULL,
        responses jsonb NOT NULL DEFAULT '{{}}',
        position  integer NOT NULL DEFAULT 0,
        active    boolean NOT NULL DEFAULT true
        """,
        indexes=[_uniq("objections", "code")],
    ),
    *business_table(
        "offers",
        f"""
        code        {_CODE.format(c="code")},
        kind        text NOT NULL CHECK (kind IN ('guarantee', 'free_service', 'bundle',
                    'discount', 'other')),
        title       jsonb NOT NULL,
        description jsonb NOT NULL DEFAULT '{{}}',
        active      boolean NOT NULL DEFAULT true
        """,
        indexes=[_uniq("offers", "code")],
    ),
    *business_table(
        "appointments",
        """
        deal_id      uuid,
        contact_id   uuid,
        owner_id     uuid,
        kind         text NOT NULL DEFAULT 'meeting' CHECK (kind IN ('meeting', 'showroom',
                     'visit', 'measurement', 'trial', 'call', 'other')),
        scheduled_at timestamptz NOT NULL,
        status       text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'held',
                     'no_show', 'canceled')),
        result       text
        """,
        refs={"deal_id": "deals", "contact_id": "contacts", "owner_id": "memberships"},
        indexes=["CREATE INDEX appointments_time_idx ON appointments (tenant_id, scheduled_at)"],
    ),
    *business_table(
        "kpi_plans",
        """
        period        date NOT NULL CHECK (extract(day FROM period) = 1),
        membership_id uuid,
        channel       text,
        metric        text NOT NULL CHECK (metric IN ('leads', 'contracts', 'quantity', 'revenue',
                      'profit', 'visits', 'calls')),
        target        numeric(18,3) NOT NULL CHECK (target >= 0)
        """,
        refs={"membership_id": "memberships"},
        indexes=[
            "CREATE UNIQUE INDEX kpi_plans_uniq ON kpi_plans (tenant_id, period, "
            "coalesce(membership_id, '00000000-0000-0000-0000-000000000000'::uuid), "
            "coalesce(channel, ''), metric) WHERE deleted_at IS NULL"
        ],
    ),
    *business_table(
        "compensations",
        """
        membership_id uuid NOT NULL,
        hired_on      date NOT NULL,
        base_salary   numeric(18,2) NOT NULL DEFAULT 0,
        currency      text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        scheme        jsonb NOT NULL DEFAULT '{}'
        """,
        refs={"membership_id": "memberships"},
        indexes=[_uniq("compensations", "membership_id")],
    ),
    *business_table(
        "bonuses",
        """
        membership_id uuid NOT NULL,
        period        date NOT NULL,
        amount        numeric(18,2) NOT NULL,
        currency      text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        details       jsonb NOT NULL DEFAULT '{}',
        status        text NOT NULL DEFAULT 'calculated' CHECK (status IN ('calculated',
                      'approved', 'paid'))
        """,
        refs={"membership_id": "memberships"},
        indexes=[_uniq("bonuses", "membership_id, period")],
    ),
    *business_table(
        "calls",
        """
        direction        text NOT NULL CHECK (direction IN ('in', 'out')),
        status           text NOT NULL CHECK (status IN ('answered', 'missed', 'busy',
                         'failed', 'ringing')),
        from_phone       text,
        to_phone         text,
        line             text,
        contact_id       uuid,
        membership_id    uuid,
        deal_id          uuid,
        started_at       timestamptz NOT NULL,
        duration_seconds integer NOT NULL DEFAULT 0,
        recording_key    text,
        transcript       text,
        summary          text,
        provider         text NOT NULL,
        external_id      text NOT NULL
        """,
        refs={"contact_id": "contacts", "membership_id": "memberships", "deal_id": "deals"},
        indexes=[
            _uniq("calls", "provider, external_id", "true"),
            "CREATE INDEX calls_started_idx ON calls (tenant_id, started_at)",
        ],
    ),
    *business_table(
        "call_scores",
        """
        call_id         uuid,
        conversation_id uuid,
        membership_id   uuid,
        score           integer NOT NULL CHECK (score BETWEEN 0 AND 100),
        steps           jsonb NOT NULL DEFAULT '{}',
        advice          text,
        source          text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ai'))
        """,
        refs={
            "call_id": "calls",
            "conversation_id": "conversations",
            "membership_id": "memberships",
        },
    ),
    *business_table(
        "site_objects",
        """
        name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 300),
        lat        numeric(9,6) NOT NULL CHECK (lat BETWEEN -90 AND 90),
        lng        numeric(9,6) NOT NULL CHECK (lng BETWEEN -180 AND 180),
        address    text,
        status     text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'visited', 'offer',
                   'contract')),
        contact_id uuid,
        deal_id    uuid,
        owner_id   uuid,
        notes      text
        """,
        refs={"contact_id": "contacts", "deal_id": "deals", "owner_id": "memberships"},
    ),
    *business_table(
        "visits",
        """
        client_ref     uuid NOT NULL,
        deal_id        uuid,
        contact_id     uuid,
        site_object_id uuid,
        membership_id  uuid,
        lat            numeric(9,6) NOT NULL CHECK (lat BETWEEN -90 AND 90),
        lng            numeric(9,6) NOT NULL CHECK (lng BETWEEN -180 AND 180),
        accuracy_m     integer,
        result         text NOT NULL CHECK (result IN ('met', 'not_met', 'offer', 'contract',
                       'other')),
        notes          text,
        next_step      text,
        next_step_at   timestamptz,
        photo_keys     text[] NOT NULL DEFAULT '{}',
        visited_at     timestamptz NOT NULL
        """,
        refs={
            "deal_id": "deals",
            "contact_id": "contacts",
            "site_object_id": "site_objects",
            "membership_id": "memberships",
        },
        indexes=[
            _uniq("visits", "client_ref", "true"),
            "CREATE INDEX visits_time_idx ON visits (tenant_id, membership_id, visited_at)",
        ],
    ),
    "ALTER TABLE deals ADD COLUMN speed_alert_level integer NOT NULL DEFAULT 0",
]

_DROP = [
    "ALTER TABLE deals DROP COLUMN IF EXISTS speed_alert_level",
    *drop_tables(
        "visits",
        "site_objects",
        "call_scores",
        "calls",
        "bonuses",
        "compensations",
        "kpi_plans",
        "appointments",
        "offers",
        "objections",
        "playbooks",
    ),
]


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
