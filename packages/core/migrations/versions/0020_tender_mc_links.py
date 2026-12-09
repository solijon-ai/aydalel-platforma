"""tender_mc_links: tender.mc.uz lot havolalari shaffofxarid.uz ga ko'chdi.

Portal (`tender.mc.uz`) endi `shaffofxarid.uz` ga yo'naltiradi, eski
`/tender-list/tender/{id}/view` yo'li esa "Sahifa topilmadi" beradi — paneldagi
"Portalda ochish" tugmasi ishlamay qolgan. Yangi manzil: `/tender/tenders/{id}`.

- `tender_sources.settings.url_template` — faqat shablondagi eski qiymat bo'lsa almashtiriladi
  (tenant o'zi boshqa manzil yozgan bo'lsa tegilmaydi).
- `tenders.url` — eski ko'rinishdagi havolalar yangisiga.

Ma'lumot migratsiyasi barcha tenantlar qatorlariga tegadi: jadval egasi FORCE RLS'ni shu
tranzaksiya ichida vaqtincha yechadi va darhol qayta yoqadi (0013 dagi kabi).

Revision ID: 0020
Revises: 0019
"""

from __future__ import annotations

from alembic import op

revision: str = "0020"
down_revision: str | None = "0019"
branch_labels = None
depends_on = None

_OLD_TEMPLATE = "https://tender.mc.uz/tender-list/tender/{id}/view"
_NEW_TEMPLATE = "https://shaffofxarid.uz/tender/tenders/{id}"
_OLD_URL = r"^https://tender\.mc\.uz/tender-list/tender/([0-9]+)/view$"
_NEW_URL = r"^https://shaffofxarid\.uz/tender/tenders/([0-9]+)$"


def _sources(src: str, dst: str) -> str:
    return (
        "UPDATE tender_sources SET settings = jsonb_set(settings, '{url_template}', "
        f"to_jsonb('{dst}'::text)) WHERE settings->>'url_template' = '{src}'"
    )


def _urls(pattern: str, replacement: str) -> str:
    return (
        f"UPDATE tenders SET url = regexp_replace(url, '{pattern}', '{replacement}') "
        f"WHERE url ~ '{pattern}'"
    )


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for table in ("tender_sources", "tenders"):
        bind.exec_driver_sql(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
    for statement in statements:
        bind.exec_driver_sql(statement)
    for table in ("tender_sources", "tenders"):
        bind.exec_driver_sql(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")


def upgrade() -> None:
    _run(
        [
            _sources(_OLD_TEMPLATE, _NEW_TEMPLATE),
            _urls(_OLD_URL, r"https://shaffofxarid.uz/tender/tenders/\1"),
        ]
    )


def downgrade() -> None:
    _run(
        [
            _sources(_NEW_TEMPLATE, _OLD_TEMPLATE),
            _urls(_NEW_URL, r"https://tender.mc.uz/tender-list/tender/\1/view"),
        ]
    )
