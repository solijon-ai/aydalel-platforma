"""furniture_catalog: "Mening mebelim" katalogi — xonalar, modullar (kategoriyalar), to'plamlar.

- `furniture_nodes` — tenant sozlaydigan taksonomiya: `kind = room` (yotoqxona, mehmonxona...)
  yoki `kind = category` (karavotlar, tumbalar...). Nom tarjimali, rasm — ommaviy fayl kaliti.
- `furniture_product_links` — oddiy katalog mahsuloti (`products`: narx turlari, narx tarixi,
  rasmlar) qaysi xona/modulda ko'rinishi. Ko'p-ko'pga va kompozit tashqi kalit bilan (tenant
  ichida qoladi): mahsulotning `attributes`/`tags` JSON'iga yozilganda kod o'zgarsa havola
  "osilib" qolardi va bazada tekshirilmasdi.
- `furniture_collections` — to'plam (masalan, yotoqxona garnituri): rasmlar, guruhlangan
  xususiyatlar, ommabop belgisi. `furniture_collection_items` — tarkibi: mahsulot va miqdor
  chegaralari (0 — ixtiyoriy). Narx saqlanmaydi: har safar mahsulotlarning joriy narxidan
  serverda hisoblanadi.
- `furniture_preorders.collection_id` — to'plam buyurtmasi mavjud oldindan buyurtma oqimidan
  o'tadi (bitim, vazifa, Nasiya); `template_code` ga to'plam kodi yoziladi.

Hammasi biznes jadvali: `tenant_id`, RLS (FORCE), kompozit havolalar (`business_table`).

Revision ID: 0019
Revises: 0018
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels = None
depends_on = None

_CODE = "text NOT NULL CHECK (code ~ '^[a-z0-9][a-z0-9_.-]{0,62}$')"


def _uniq(table: str, columns: str) -> str:
    return (
        f"CREATE UNIQUE INDEX {table}_uniq ON {table} (tenant_id, {columns}) "
        "WHERE deleted_at IS NULL"
    )


_TABLES: list[str] = [
    *business_table(
        "furniture_nodes",
        f"""
        kind        text NOT NULL CHECK (kind IN ('room', 'category')),
        code        {_CODE},
        name        jsonb NOT NULL,
        description jsonb NOT NULL DEFAULT '{{}}',
        image_key   text CHECK (length(image_key) <= 300),
        position    integer NOT NULL DEFAULT 0,
        active      boolean NOT NULL DEFAULT true
        """,
        indexes=[_uniq("furniture_nodes", "code")],
    ),
    *business_table(
        "furniture_product_links",
        """
        node_id    uuid NOT NULL,
        product_id uuid NOT NULL,
        position   integer NOT NULL DEFAULT 0
        """,
        refs={"node_id": "furniture_nodes", "product_id": "products"},
        indexes=[_uniq("furniture_product_links", "node_id, product_id")],
    ),
    *business_table(
        "furniture_collections",
        f"""
        code            {_CODE},
        name            jsonb NOT NULL,
        description     jsonb NOT NULL DEFAULT '{{}}',
        room_id         uuid,
        photo_keys      text[] NOT NULL DEFAULT '{{}}',
        characteristics jsonb NOT NULL DEFAULT '[]',
        delivery_note   jsonb NOT NULL DEFAULT '{{}}',
        is_popular      boolean NOT NULL DEFAULT false,
        is_public       boolean NOT NULL DEFAULT true,
        active          boolean NOT NULL DEFAULT true,
        position        integer NOT NULL DEFAULT 0
        """,
        refs={"room_id": "furniture_nodes"},
        indexes=[_uniq("furniture_collections", "code")],
    ),
    *business_table(
        "furniture_collection_items",
        """
        collection_id uuid NOT NULL,
        product_id    uuid NOT NULL,
        default_qty   integer NOT NULL DEFAULT 1,
        min_qty       integer NOT NULL DEFAULT 0,
        max_qty       integer NOT NULL DEFAULT 1,
        position      integer NOT NULL DEFAULT 0,
        CHECK (min_qty >= 0 AND min_qty <= default_qty AND default_qty <= max_qty
               AND max_qty BETWEEN 1 AND 99)
        """,
        refs={"collection_id": "furniture_collections", "product_id": "products"},
        indexes=[_uniq("furniture_collection_items", "collection_id, product_id")],
    ),
    "ALTER TABLE furniture_preorders ADD COLUMN collection_id uuid",
    "ALTER TABLE furniture_preorders ADD CONSTRAINT furniture_preorders_collection_fk "
    "FOREIGN KEY (tenant_id, collection_id) REFERENCES furniture_collections (tenant_id, id)",
    "CREATE INDEX furniture_preorders_collection_id_idx ON furniture_preorders "
    "(tenant_id, collection_id)",
]

_DROP: list[str] = [
    # To'plam buyurtmalari saqlanib qoladi (template_code = to'plam kodi), faqat havola tushadi.
    "ALTER TABLE furniture_preorders DROP COLUMN IF EXISTS collection_id",
    *drop_tables(
        "furniture_collection_items",
        "furniture_collections",
        "furniture_product_links",
        "furniture_nodes",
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
