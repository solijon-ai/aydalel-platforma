"""Kontent (video → sotuv), avtojavob, hamkorlar, ball va keshbek.

Revision ID: 0007
Revises: 0006
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels = None
depends_on = None


def _uniq(table: str, columns: str, where: str = "deleted_at IS NULL") -> str:
    return f"CREATE UNIQUE INDEX {table}_uniq ON {table} (tenant_id, {columns}) WHERE {where}"


_TABLES: list[str] = [
    *business_table(
        "content_scripts",
        """
        title     text NOT NULL,
        kind      text NOT NULL DEFAULT 'other',
        structure jsonb NOT NULL DEFAULT '{}',
        status    text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'used')),
        tags      text[] NOT NULL DEFAULT '{}'
        """,
    ),
    *business_table(
        "partners",
        """
        contact_id       uuid NOT NULL,
        kind             text NOT NULL CHECK (kind IN ('master', 'designer', 'builder',
                         'blogger', 'neighbor', 'other')),
        code             text NOT NULL CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{2,30}$'),
        level            text,
        points_balance   bigint NOT NULL DEFAULT 0,
        points_year      bigint NOT NULL DEFAULT 0,
        cashback_balance numeric(18,2) NOT NULL DEFAULT 0,
        currency         text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        cashback_pct     numeric(6,2) CHECK (cashback_pct BETWEEN 0 AND 100),
        active           boolean NOT NULL DEFAULT true,
        business         text
        """,
        refs={"contact_id": "contacts"},
        indexes=[
            _uniq("partners", "code"),
            "CREATE UNIQUE INDEX partners_contact_uniq ON partners (tenant_id, contact_id) "
            "WHERE deleted_at IS NULL",
        ],
    ),
    *business_table(
        "content_items",
        """
        platform          text NOT NULL CHECK (platform IN ('instagram', 'facebook', 'telegram',
                          'youtube', 'tiktok', 'linkedin', 'other')),
        account_ref       text NOT NULL,
        external_id       text,
        kind              text NOT NULL DEFAULT 'other' CHECK (kind IN ('expert', 'test',
                          'before_after', 'story', 'review', 'other')),
        hook_text         text,
        caption           text,
        url               text,
        status            text NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'planned',
                          'filming', 'published', 'archived')),
        planned_on        date,
        published_at      timestamptz,
        assignee_id       uuid,
        collab_partner_id uuid,
        source_id         uuid,
        script_id         uuid
        """,
        refs={
            "assignee_id": "memberships",
            "collab_partner_id": "partners",
            "source_id": "lead_sources",
            "script_id": "content_scripts",
        },
        indexes=[
            "CREATE UNIQUE INDEX content_items_external_uniq ON content_items "
            "(tenant_id, platform, external_id) WHERE external_id IS NOT NULL AND deleted_at IS NULL"
        ],
    ),
    *business_table(
        "content_stats_daily",
        """
        content_id      uuid NOT NULL,
        day             date NOT NULL,
        views           bigint NOT NULL DEFAULT 0,
        reach           bigint NOT NULL DEFAULT 0,
        retention_3s    numeric(6,2),
        completion_rate numeric(6,2),
        likes           bigint NOT NULL DEFAULT 0,
        comments        bigint NOT NULL DEFAULT 0,
        shares          bigint NOT NULL DEFAULT 0,
        saves           bigint NOT NULL DEFAULT 0,
        profile_visits  bigint NOT NULL DEFAULT 0,
        direct_messages bigint NOT NULL DEFAULT 0
        """,
        refs={"content_id": "content_items"},
        indexes=[_uniq("content_stats_daily", "content_id, day", "true")],
    ),
    *business_table(
        "shooting_days",
        """
        day        date NOT NULL,
        location   text,
        script_ids text[] NOT NULL DEFAULT '{}',
        notes      text
        """,
    ),
    *business_table(
        "keyword_autoreplies",
        """
        keyword         text NOT NULL CHECK (length(keyword) BETWEEN 2 AND 60),
        match           text NOT NULL DEFAULT 'contains' CHECK (match IN ('exact', 'contains')),
        scope           text NOT NULL DEFAULT 'both' CHECK (scope IN ('comments', 'dm', 'both')),
        channels        text[] NOT NULL DEFAULT '{instagram}',
        reply_text      jsonb NOT NULL,
        questions       jsonb NOT NULL DEFAULT '[]',
        content_item_id uuid,
        task_minutes    integer NOT NULL DEFAULT 5 CHECK (task_minutes BETWEEN 1 AND 1440),
        active          boolean NOT NULL DEFAULT true
        """,
        refs={"content_item_id": "content_items"},
    ),
    *business_table(
        "autoreply_log",
        """
        rule_id    uuid NOT NULL,
        channel    text NOT NULL,
        sender_id  text NOT NULL,
        comment_id text,
        contact_id uuid
        """,
        refs={"rule_id": "keyword_autoreplies", "contact_id": "contacts"},
        indexes=[_uniq("autoreply_log", "rule_id, channel, sender_id", "true")],
    ),
    *business_table(
        "cashback_ledger",
        """
        partner_id uuid NOT NULL,
        deal_id    uuid,
        kind       text NOT NULL CHECK (kind IN ('accrual', 'payout', 'adjust', 'reversal')),
        amount     numeric(18,2) NOT NULL,
        currency   text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        note       text
        """,
        refs={"partner_id": "partners", "deal_id": "deals"},
        append_only=True,
        indexes=[
            "CREATE UNIQUE INDEX cashback_ledger_deal_uniq ON cashback_ledger "
            "(tenant_id, partner_id, deal_id, kind) WHERE deal_id IS NOT NULL AND kind = 'accrual'"
        ],
    ),
    *business_table(
        "loyalty_points",
        """
        partner_id uuid NOT NULL,
        deal_id    uuid,
        points     bigint NOT NULL,
        reason     text NOT NULL
        """,
        refs={"partner_id": "partners", "deal_id": "deals"},
        append_only=True,
        indexes=[
            "CREATE UNIQUE INDEX loyalty_points_deal_uniq ON loyalty_points "
            "(tenant_id, partner_id, deal_id, reason) WHERE deal_id IS NOT NULL"
        ],
    ),
    *business_table(
        "partner_referrals",
        """
        partner_id uuid NOT NULL,
        direction  text NOT NULL CHECK (direction IN ('in', 'out')),
        contact_id uuid,
        deal_id    uuid,
        note       text
        """,
        refs={"partner_id": "partners", "contact_id": "contacts", "deal_id": "deals"},
    ),
    "ALTER TABLE contacts ADD FOREIGN KEY (tenant_id, partner_id) REFERENCES partners (tenant_id, id)",
    "ALTER TABLE deals ADD FOREIGN KEY (tenant_id, partner_id) REFERENCES partners (tenant_id, id)",
    "ALTER TABLE lead_sources ADD FOREIGN KEY (tenant_id, partner_id) REFERENCES partners (tenant_id, id)",
    "ALTER TABLE lead_sources ADD FOREIGN KEY (tenant_id, content_item_id) "
    "REFERENCES content_items (tenant_id, id)",
]

_DROP = drop_tables(
    "partner_referrals",
    "loyalty_points",
    "cashback_ledger",
    "autoreply_log",
    "keyword_autoreplies",
    "shooting_days",
    "content_stats_daily",
    "content_items",
    "partners",
    "content_scripts",
)


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
