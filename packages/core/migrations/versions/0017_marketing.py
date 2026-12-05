"""Marketing: reels statistikasi (ko'rish vaqti, 3 s o'tkazib yuborish) va Meta Custom Audiences.

- `content_stats_daily`: `avg_watch_time_ms`, `total_watch_time_ms`, `skip_rate` (Graph API
  `ig_reels_avg_watch_time`, `ig_reels_video_view_total_time`, `reels_skip_rate`).
  `retention_3s` = 100 − `skip_rate` (hisoblanadi), `completion_rate` — avvalgidek qo'lda.
- `content_items.duration_sec`: video davomiyligi (o'rtacha ko'rilgan ulushni hisoblash uchun).
- `ad_audiences` (7.16 "sotuv → marketing aylanmasi"): savdo ma'lumotidan reklama auditoriyalari.

Revision ID: 0017
Revises: 0016
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels = None
depends_on = None

_UP: list[str] = [
    "ALTER TABLE content_stats_daily "
    "ADD COLUMN avg_watch_time_ms bigint CHECK (avg_watch_time_ms >= 0), "
    "ADD COLUMN total_watch_time_ms bigint CHECK (total_watch_time_ms >= 0), "
    "ADD COLUMN skip_rate numeric(6,2) CHECK (skip_rate BETWEEN 0 AND 100)",
    "ALTER TABLE content_items "
    "ADD COLUMN duration_sec integer CHECK (duration_sec BETWEEN 1 AND 7200)",
    *business_table(
        "ad_audiences",
        """
        ad_account_id         uuid NOT NULL,
        kind                  text NOT NULL CHECK (kind IN ('buyers', 'high_ltv', 'at_risk',
                              'churned')),
        name                  text NOT NULL,
        top_pct               smallint NOT NULL DEFAULT 20 CHECK (top_pct BETWEEN 1 AND 100),
        lookalike_country     text CHECK (lookalike_country ~ '^[A-Z]{2}$'),
        lookalike_ratio       numeric(4,2) CHECK (lookalike_ratio BETWEEN 0.01 AND 0.20),
        auto_sync             boolean NOT NULL DEFAULT true,
        external_id           text,
        lookalike_external_id text,
        status                text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'syncing',
                              'synced', 'empty', 'failed')),
        member_count          integer NOT NULL DEFAULT 0,
        last_session_id       bigint,
        last_synced_at        timestamptz,
        last_error            text
        """,
        refs={"ad_account_id": "ad_accounts"},
        indexes=[
            "CREATE UNIQUE INDEX ad_audiences_uniq ON ad_audiences "
            "(tenant_id, ad_account_id, kind) WHERE deleted_at IS NULL"
        ],
    ),
]

_DOWN: list[str] = [
    *drop_tables("ad_audiences"),
    "ALTER TABLE content_items DROP COLUMN IF EXISTS duration_sec",
    "ALTER TABLE content_stats_daily DROP COLUMN IF EXISTS avg_watch_time_ms, "
    "DROP COLUMN IF EXISTS total_watch_time_ms, DROP COLUMN IF EXISTS skip_rate",
]


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_UP)


def downgrade() -> None:
    _run(_DOWN)
