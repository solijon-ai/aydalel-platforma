"""tender_awards_match: g'oliblar arxivida lot nomi, lot raqami va filtrga moslik.

- `tender_awards.lot_number` — lot raqami alohida ustunda. Avval etender g'oliblarida "nomi"
  o'rniga lot raqami (`display_no`) yozilardi; endi nomi `category_name` dan. Eski yozuvlarda
  raqam `lot_number` ga ko'chadi, nomi esa bizning ro'yxatdagi shu lotdan (bo'lsa) olinadi.
- `tender_awards.matched` — lot tenant tender filtrlariga mosmi. Raqobatchilar tahlili va
  "Potentsial mijozlar" faqat moslaridan. NULL — hali tekshirilmagan: worker keyingi yig'ish
  aylanishida filtrlarga solishtiradi (`radar.rematch_awards`), mos kelmaganlarning tegilmagan
  imkoniyatlari o'chiriladi.
- `tender_sources.settings.award_fields` — faqat shablondagi eski xarita bo'lsa yangilanadi
  (tenant o'zi boshqacha sozlagan bo'lsa tegilmaydi).
- Lot matnidagi turkcha harflar ("Yöl bordyurı") o'zbek lotin harflariga ("Yo'l bordyuri") —
  yig'uvchi endi o'zi to'g'rilaydi, bu esa avval yozilganlari uchun. Kirill matnga tegilmaydi.
  Bu ma'lumot tuzatishi qaytarilmaydi (asl xato harflar kerak emas).

Ma'lumot migratsiyasi barcha tenantlar qatorlariga tegadi: jadval egasi FORCE RLS'ni shu
tranzaksiya ichida vaqtincha yechadi va darhol qayta yoqadi (0020 dagi kabi).

Revision ID: 0022
Revises: 0021
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "0022"
down_revision: str | None = "0021"
branch_labels = None
depends_on = None

_TABLES = ("tender_sources", "tenders", "tender_awards")

# platform_core.textlang.fix_uz_latin bilan bir xil (migratsiya o'z nusxasini saqlaydi)
_TURKIC = (
    ("ö", "o'"),
    ("Ö", "O'"),
    ("ğ", "g'"),
    ("Ğ", "G'"),
    ("ı", "i"),
    ("İ", "I"),
    ("ü", "u"),
    ("Ü", "U"),
    ("ş", "sh"),
    ("Ş", "Sh"),
    ("ç", "ch"),
    ("Ç", "Ch"),
    ("ə", "a"),
    ("Ə", "A"),
)
_TURKIC_CLASS = "[" + "".join(k for k, _ in _TURKIC) + "]"


def _fixed(column: str) -> str:
    expr = column
    for old, new in _TURKIC:
        expr = f"replace({expr}, '{old}', '{new.replace(chr(39), chr(39) * 2)}')"
    return expr


def _fix_text(table: str, columns: tuple[str, ...]) -> list[str]:
    return [
        f"UPDATE {table} SET {c} = {_fixed(c)} "
        f"WHERE {c} ~ '{_TURKIC_CLASS}' AND {c} !~ '[А-яЁёЎўҚқҒғҲҳ]'"
        for c in columns
    ]


_AWARD_FIELDS_OLD = "settings->'award_fields'->>'title' = 'display_no'"
_AWARD_FIELDS_NEW = (
    "settings->'award_fields'->>'title' = 'category_name' "
    "AND settings->'award_fields'->>'lot_number' = 'display_no'"
)


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for table in _TABLES:
        bind.exec_driver_sql(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
    for statement in statements:
        bind.exec_driver_sql(statement)
    for table in _TABLES:
        bind.exec_driver_sql(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")


def upgrade() -> None:
    op.add_column("tender_awards", sa.Column("lot_number", sa.Text(), nullable=True))
    op.add_column("tender_awards", sa.Column("matched", sa.Boolean(), nullable=True))
    op.create_index(
        "tender_awards_matched_idx",
        "tender_awards",
        ["tenant_id", "matched"],
    )
    _run(
        [
            "UPDATE tender_sources SET settings = jsonb_set(settings, '{award_fields}', "
            "(settings->'award_fields') || "
            '\'{"title": "category_name", "lot_number": "display_no"}\'::jsonb) '
            f"WHERE {_AWARD_FIELDS_OLD}",
            "UPDATE tender_awards SET lot_number = title WHERE title ~ '^[0-9]+$'",
            "UPDATE tender_awards a SET title = t.title FROM tenders t "
            "WHERE t.tenant_id = a.tenant_id AND t.source_code = a.source_code "
            "AND t.external_id = a.tender_external_id AND a.title = a.lot_number",
            *_fix_text("tenders", ("title", "customer_name", "region", "description")),
            *_fix_text("tender_awards", ("title", "winner_name")),
        ]
    )


def downgrade() -> None:
    _run(
        [
            "UPDATE tender_sources SET settings = jsonb_set(settings, '{award_fields}', "
            "((settings->'award_fields') - 'lot_number') || '{\"title\": \"display_no\"}'::jsonb) "
            f"WHERE {_AWARD_FIELDS_NEW}",
            "UPDATE tender_awards SET title = lot_number WHERE lot_number IS NOT NULL",
        ]
    )
    op.drop_index("tender_awards_matched_idx", table_name="tender_awards")
    op.drop_column("tender_awards", "matched")
    op.drop_column("tender_awards", "lot_number")
