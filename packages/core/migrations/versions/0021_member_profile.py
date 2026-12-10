"""member_profile: xodim kartasidagi shaxsiy ma'lumotlar.

Ishga qabul buyrug'idagi ma'lumotlar: familiya, otasining ismi, tug'ilgan sana, lavozim va
ishga qabul sanasi. Ism — mavjud `display_name`. Hammasi ixtiyoriy.

Ustunlar `memberships` da (tenantga tegishli, RLS allaqachon yoqilgan), umumiy `accounts` da
emas: bir kompaniya kiritgan ma'lumot boshqa kompaniyaga ko'rinmaydi.

Revision ID: 0021
Revises: 0020
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "0021"
down_revision: str | None = "0020"
branch_labels = None
depends_on = None

_COLUMNS: tuple[tuple[str, sa.types.TypeEngine[object]], ...] = (
    ("last_name", sa.String(100)),
    ("middle_name", sa.String(100)),
    ("birth_date", sa.Date()),
    ("position", sa.String(150)),
    ("hired_on", sa.Date()),
)


def upgrade() -> None:
    for name, type_ in _COLUMNS:
        op.add_column("memberships", sa.Column(name, type_, nullable=True))


def downgrade() -> None:
    for name, _ in reversed(_COLUMNS):
        op.drop_column("memberships", name)
