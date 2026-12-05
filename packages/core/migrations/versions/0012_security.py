"""security: 2FA sozlash muddati (tasdiqlanmagan TOTP siri eskiradi).

`accounts.totp_pending_at` — sozlash boshlangan vaqt. Kod shu vaqtdan
`MFA_PENDING_TTL_MINUTES` ichida tasdiqlanmasa, sozlashni qaytadan boshlash kerak.
Jadval yangi emas (RLS va policy 0001'da), faqat ustun qo'shiladi.

Revision ID: 0012
Revises: 0011
"""

from __future__ import annotations

from alembic import op

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.get_bind().exec_driver_sql(
        "ALTER TABLE accounts ADD COLUMN IF NOT EXISTS totp_pending_at timestamptz"
    )


def downgrade() -> None:
    op.get_bind().exec_driver_sql("ALTER TABLE accounts DROP COLUMN IF EXISTS totp_pending_at")
