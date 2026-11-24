"""Biznes jadvallari uchun DDL yordamchisi (migratsiyalarda ishlatiladi).

Har bir biznes jadvali bir xil asosga ega (CLAUDE.md 6): `id`, `tenant_id`, `created_at`,
`updated_at`, `created_by`, `deleted_at`, `UNIQUE (tenant_id, id)` va RLS. Boshqa jadvalga
havola tenant ichida qoladi: kompozit tashqi kalit `(tenant_id, x_id) → x (tenant_id, id)`.

    for stmt in business_table(
        "deals",
        '''
        title  text NOT NULL,
        amount numeric(18,2) NOT NULL DEFAULT 0
        ''',
        refs={"contact_id": "contacts", "owner_id": "memberships"},
    ):
        op.get_bind().exec_driver_sql(stmt)
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping

from platform_core.db.rls import append_only_sql, grant_sql, tenant_table_sql

_BASE_COLUMNS = """
    id         uuid PRIMARY KEY DEFAULT uuidv7(),
    tenant_id  uuid NOT NULL REFERENCES tenants (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    deleted_at timestamptz,
"""

_APPEND_ONLY_COLUMNS = """
    id         uuid PRIMARY KEY DEFAULT uuidv7(),
    tenant_id  uuid NOT NULL REFERENCES tenants (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
"""


def _ref_clauses(refs: Mapping[str, str]) -> list[str]:
    return [
        f"FOREIGN KEY (tenant_id, {column}) REFERENCES {target} (tenant_id, id)"
        for column, target in refs.items()
    ]


def business_table(
    name: str,
    columns: str,
    *,
    refs: Mapping[str, str] | None = None,
    constraints: Iterable[str] = (),
    indexes: Iterable[str] = (),
    append_only: bool = False,
) -> list[str]:
    """CREATE TABLE + kalitlar + indekslar + RLS + huquqlar (+ updated_at trigger).

    `append_only=True` — jurnal jadvali: `updated_at`/`deleted_at` yo'q, UPDATE/DELETE taqiqlangan.
    `created_by` doim `memberships` ga havola qiladi (tizim yaratgan bo'lsa NULL).
    """
    all_refs = {"created_by": "memberships", **(refs or {})}
    body = [
        columns.strip().rstrip(","),
        "UNIQUE (tenant_id, id)",
        *_ref_clauses(all_refs),
        *constraints,
    ]
    base = _APPEND_ONLY_COLUMNS if append_only else _BASE_COLUMNS
    statements = [
        f"CREATE TABLE {name} ({base}" + ",\n    ".join(body) + "\n)",
        f"CREATE INDEX {name}_tenant_idx ON {name} (tenant_id, id DESC)",
    ]
    for column in all_refs:
        if column != "created_by":
            statements.append(f"CREATE INDEX {name}_{column}_idx ON {name} (tenant_id, {column})")
    statements.extend(indexes)
    if append_only:
        statements.extend(
            [
                *tenant_table_sql(name, updated_at=False)[:3],
                grant_sql(name, "SELECT, INSERT"),
                *append_only_sql(name),
            ]
        )
    else:
        statements.extend(tenant_table_sql(name))
    return statements


def drop_tables(*names: str) -> list[str]:
    return [f"DROP TABLE IF EXISTS {', '.join(names)} CASCADE"]
