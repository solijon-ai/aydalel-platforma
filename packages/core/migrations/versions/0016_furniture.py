"""furniture: "Mening mebelim" — list materiallari, mebel shablonlari, oldindan buyurtmalar.

Uchala jadval ham biznes jadvali: `tenant_id`, RLS (FORCE) va tenant ichidagi kompozit havolalar
(`business_table`). Hisob parametrlari (chiqindi %, arra izi, ish haqi %) — tenant sozlamasida
(`settings.furniture`), Nasiya merchant kalitlari — `secrets` jadvalida (shifrlangan).

Revision ID: 0016
Revises: 0015
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels = None
depends_on = None

_CODE = "text NOT NULL CHECK ({c} ~ '^[a-z0-9][a-z0-9_.-]{{0,62}}$')"


def _uniq(table: str, columns: str) -> str:
    return (
        f"CREATE UNIQUE INDEX {table}_uniq ON {table} (tenant_id, {columns}) "
        "WHERE deleted_at IS NULL"
    )


_TABLES: list[str] = [
    *business_table(
        "furniture_materials",
        f"""
        code         {_CODE.format(c="code")},
        name         jsonb NOT NULL,
        kind         text NOT NULL CHECK (kind IN ('ldsp', 'plywood', 'mdf', 'hdf', 'chipboard',
                     'worktop', 'other')),
        length_mm    integer NOT NULL CHECK (length_mm BETWEEN 100 AND 10000),
        width_mm     integer NOT NULL CHECK (width_mm BETWEEN 100 AND 10000),
        thickness_mm numeric(6,2) NOT NULL CHECK (thickness_mm > 0 AND thickness_mm <= 200),
        price        numeric(18,2) CHECK (price >= 0),
        currency     text CHECK (currency ~ '^[A-Z]{{3}}$'),
        product_sku  text CHECK (length(product_sku) <= 80),
        position     integer NOT NULL DEFAULT 0,
        active       boolean NOT NULL DEFAULT true,
        CHECK (price IS NULL OR currency IS NOT NULL)
        """,
        indexes=[_uniq("furniture_materials", "code")],
    ),
    *business_table(
        "furniture_templates",
        f"""
        code          {_CODE.format(c="code")},
        kind          text NOT NULL CHECK (kind IN ('wardrobe', 'kitchen', 'table', 'shelf',
                      'dresser', 'bed', 'sofa', 'armchair', 'other')),
        calc_mode     text NOT NULL DEFAULT 'sheet' CHECK (calc_mode IN ('sheet', 'consult')),
        name          jsonb NOT NULL,
        description   jsonb NOT NULL DEFAULT '{{}}',
        main_material text,
        params        jsonb NOT NULL DEFAULT '{{}}',
        variables     jsonb NOT NULL DEFAULT '[]',
        parts         jsonb NOT NULL DEFAULT '[]',
        extras        jsonb NOT NULL DEFAULT '[]',
        styles        jsonb NOT NULL DEFAULT '[]',
        position      integer NOT NULL DEFAULT 0,
        active        boolean NOT NULL DEFAULT true,
        is_public     boolean NOT NULL DEFAULT true,
        CHECK (calc_mode = 'consult' OR main_material IS NOT NULL)
        """,
        indexes=[_uniq("furniture_templates", "code")],
    ),
    *business_table(
        "furniture_preorders",
        """
        deal_id               uuid,
        contact_id            uuid,
        owner_id              uuid,
        template_code         text NOT NULL,
        style_code            text,
        params                jsonb NOT NULL DEFAULT '{}',
        calc                  jsonb NOT NULL DEFAULT '{}',
        total                 numeric(18,2) CHECK (total >= 0),
        currency              text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        payment_method        text NOT NULL DEFAULT 'cash'
                              CHECK (payment_method IN ('cash', 'uzum_nasiya', 'alif_nasiya')),
        status                text NOT NULL DEFAULT 'new'
                              CHECK (status IN ('new', 'in_progress', 'ordered', 'canceled')),
        nasiya_status         text NOT NULL DEFAULT 'not_applicable'
                              CHECK (nasiya_status IN ('not_applicable', 'requested', 'queued',
                              'submitted', 'approved', 'rejected', 'manual', 'error')),
        nasiya_application_id text CHECK (length(nasiya_application_id) <= 200),
        nasiya_checked_at     timestamptz,
        note                  text CHECK (length(note) <= 4000),
        CHECK ((payment_method = 'cash') = (nasiya_status = 'not_applicable'))
        """,
        refs={"deal_id": "deals", "contact_id": "contacts", "owner_id": "memberships"},
        indexes=[
            "CREATE INDEX furniture_preorders_status_idx ON furniture_preorders "
            "(tenant_id, status) WHERE deleted_at IS NULL"
        ],
    ),
]

_DROP = drop_tables("furniture_preorders", "furniture_templates", "furniture_materials")


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
