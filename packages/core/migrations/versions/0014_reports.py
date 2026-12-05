"""Oylik PDF hisobotlar (CLAUDE.md 7.6): har oy uchun yaratilgan fayl va uning auditoriyasi.

`includes_margin` — hisobotda foyda/marja bor (faqat `finance.view_margin` egasiga ko'rinadi).
Fayl `stored_files` da (`tenants/{id}/reports/...`), yuklab olish — vaqtli imzolangan havola.

Revision ID: 0014
Revises: 0013
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels = None
depends_on = None

_TABLES: list[str] = [
    *business_table(
        "monthly_reports",
        """
        month           text NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
        period_start    date NOT NULL,
        period_end      date NOT NULL,
        file_id         uuid NOT NULL,
        includes_margin boolean NOT NULL DEFAULT false,
        trigger         text NOT NULL DEFAULT 'manual' CHECK (trigger IN ('schedule', 'manual')),
        lang            text NOT NULL DEFAULT 'uz',
        sent_at         timestamptz,
        CHECK (period_end >= period_start)
        """,
        refs={"file_id": "stored_files"},
        indexes=[
            "CREATE UNIQUE INDEX monthly_reports_uniq ON monthly_reports "
            "(tenant_id, month, includes_margin) WHERE deleted_at IS NULL"
        ],
    ),
]

_DROP = drop_tables("monthly_reports")


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
