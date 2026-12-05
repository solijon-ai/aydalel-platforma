"""data: ombor/tannarx/bank/LinkedIn importi, GPS'siz tashrif, vaqtga bog'liq avtomatlashtirish.

- `import_jobs.entity`: yangi turlar — `stock` (qoldiq), `costs` (tannarx), `bank` (bank
  ko'chirmasi), `social` (LinkedIn sahifa statistikasi, CSV).
- `visits`: `lat`/`lng` ixtiyoriy, `location_source` (gps | object | none). `object` bo'lsa
  koordinata serverda tanlangan obyektdan olinadi.
- `automation_runs`: jadvalga bog'liq qoidalar (`schedule.*`) bitta obyekt uchun bir marta
  ishlashi uchun (idempotentlik). RLS + tenant izolyatsiyasi.

Mavjud kompaniyalarga yangi qoidalar `make prod-reapply-template` bilan qo'shiladi (kod bo'yicha,
idempotent). Qoida qo'shilmaguncha eski (koddagi) xatti-harakat ishlab turadi.

Revision ID: 0013
Revises: 0012
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels = None
depends_on = None

_OLD_ENTITIES = "'contacts', 'companies', 'products', 'prices', 'deals'"
_NEW_ENTITIES = f"{_OLD_ENTITIES}, 'stock', 'costs', 'bank', 'social'"

_UP: list[str] = [
    "ALTER TABLE import_jobs DROP CONSTRAINT IF EXISTS import_jobs_entity_check",
    f"ALTER TABLE import_jobs ADD CONSTRAINT import_jobs_entity_check "
    f"CHECK (entity IN ({_NEW_ENTITIES}))",
    "ALTER TABLE visits ALTER COLUMN lat DROP NOT NULL",
    "ALTER TABLE visits ALTER COLUMN lng DROP NOT NULL",
    "ALTER TABLE visits ADD COLUMN location_source text NOT NULL DEFAULT 'gps' "
    "CHECK (location_source IN ('gps', 'object', 'none'))",
    "ALTER TABLE visits ADD CONSTRAINT visits_location_check "
    "CHECK (location_source = 'none' OR (lat IS NOT NULL AND lng IS NOT NULL))",
    *business_table(
        "automation_runs",
        """
        rule_id    uuid NOT NULL,
        dedupe_key text NOT NULL CHECK (length(dedupe_key) BETWEEN 1 AND 300)
        """,
        refs={"rule_id": "automation_rules"},
        indexes=[
            "CREATE UNIQUE INDEX automation_runs_uniq ON automation_runs "
            "(tenant_id, rule_id, dedupe_key)"
        ],
    ),
]

# Orqaga qaytarish: eski cheklovlar barcha tenantlar qatorlariga qo'llanishi uchun jadval egasi
# vaqtincha FORCE RLS'ni yechadi (shu tranzaksiya ichida), keyin qayta yoqadi.
_DOWN: list[str] = [
    *drop_tables("automation_runs"),
    "ALTER TABLE visits NO FORCE ROW LEVEL SECURITY",
    # Joylashuvsiz tashriflar eski sxemaga sig'maydi: koordinatasi 0 bo'lib qoladi.
    "UPDATE visits SET lat = 0, lng = 0 WHERE lat IS NULL OR lng IS NULL",
    "ALTER TABLE visits FORCE ROW LEVEL SECURITY",
    "ALTER TABLE visits DROP CONSTRAINT IF EXISTS visits_location_check",
    "ALTER TABLE visits DROP COLUMN IF EXISTS location_source",
    "ALTER TABLE visits ALTER COLUMN lat SET NOT NULL",
    "ALTER TABLE visits ALTER COLUMN lng SET NOT NULL",
    "ALTER TABLE import_jobs NO FORCE ROW LEVEL SECURITY",
    "DELETE FROM import_jobs WHERE entity IN ('stock', 'costs', 'bank', 'social')",
    "ALTER TABLE import_jobs FORCE ROW LEVEL SECURITY",
    "ALTER TABLE import_jobs DROP CONSTRAINT IF EXISTS import_jobs_entity_check",
    f"ALTER TABLE import_jobs ADD CONSTRAINT import_jobs_entity_check "
    f"CHECK (entity IN ({_OLD_ENTITIES}))",
]


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_UP)


def downgrade() -> None:
    _run(_DOWN)
