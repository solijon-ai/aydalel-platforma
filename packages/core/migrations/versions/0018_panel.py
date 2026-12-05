"""panel: no-op — tavsiyalar (/advice/*) va mijoz turlari (/meta/contact-kinds)
mavjud jadvallardan o'qiydi, sxema o'zgarmaydi.

Revision ID: 0018
Revises: 0017
"""

from __future__ import annotations

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
