"""Modulli ("Lego") uylar (CLAUDE.md 7.18): uy turlari va bo'lib to'lash rejalari.

Sohaga xos modul (`modular_houses`): jadvallar har tenantda bor, lekin faqat modul yoqilgan
kompaniya ishlatadi. Narx, variantlar, muddat — tenant ma'lumoti (kodda qiymat yo'q).

Revision ID: 0015
Revises: 0014
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels = None
depends_on = None

_CODE = "text NOT NULL CHECK (code ~ '^[a-z0-9][a-z0-9_.-]{0,62}$')"

_TABLES: list[str] = [
    *business_table(
        "house_types",
        f"""
        code        {_CODE},
        name        jsonb NOT NULL,
        description jsonb NOT NULL DEFAULT '{{}}',
        area_m2     numeric(10,2) NOT NULL CHECK (area_m2 > 0),
        rooms       integer NOT NULL DEFAULT 0 CHECK (rooms BETWEEN 0 AND 50),
        floors      integer NOT NULL DEFAULT 1 CHECK (floors BETWEEN 1 AND 10),
        base_price  numeric(18,2) NOT NULL CHECK (base_price >= 0),
        currency    text NOT NULL CHECK (currency ~ '^[A-Z]{{3}}$'),
        options     jsonb NOT NULL DEFAULT '[]',
        photo_keys  text[] NOT NULL DEFAULT '{{}}',
        is_public   boolean NOT NULL DEFAULT true,
        active      boolean NOT NULL DEFAULT true,
        position    integer NOT NULL DEFAULT 0
        """,
        indexes=[
            "CREATE UNIQUE INDEX house_types_code_uniq ON house_types (tenant_id, code) "
            "WHERE deleted_at IS NULL"
        ],
    ),
    *business_table(
        "house_installment_plans",
        f"""
        code             {_CODE},
        name             jsonb NOT NULL,
        months           integer NOT NULL CHECK (months BETWEEN 0 AND 120),
        down_payment_pct numeric(6,2) NOT NULL DEFAULT 0
                         CHECK (down_payment_pct BETWEEN 0 AND 100),
        markup_pct       numeric(6,2) NOT NULL DEFAULT 0 CHECK (markup_pct BETWEEN 0 AND 100),
        house_type_id    uuid,
        active           boolean NOT NULL DEFAULT true,
        position         integer NOT NULL DEFAULT 0
        """,
        refs={"house_type_id": "house_types"},
        indexes=[
            "CREATE UNIQUE INDEX house_installment_plans_code_uniq ON house_installment_plans "
            "(tenant_id, code) WHERE deleted_at IS NULL"
        ],
    ),
]

_DROP = drop_tables("house_installment_plans", "house_types")


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
