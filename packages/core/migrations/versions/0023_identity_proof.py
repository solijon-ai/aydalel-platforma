"""identity_proof: kalitlarni tasdiqlash va admin bergan parol doirasi.

- `accounts.telegram_verified_at`, `accounts.phone_verified_at` — kalit shaxsning o'ziniki
  ekani tasdiqlangan vaqt (Telegram orqali kirish / botga raqam yuborish). Boshqa kompaniya
  mavjud shaxsni faqat tasdiqlangan kalit bo'yicha qo'sha oladi.
- `accounts.password_origin` — `proven` (shaxsning o'zi) yoki `tenant:<id>` (shu kompaniya
  admini bergan): bunday parol faqat o'sha kompaniyaga kiritadi.
- `auth_sessions.method` — `password` yoki `telegram`.

Mavjud yozuvlar ishonchli deb belgilanadi (kalitlar tasdiqlangan, parol — `proven`): bu
migratsiyagacha tizimda bitta haqiqiy kompaniya ishlagan. `accounts` jadvali FORCE RLS ostida —
ma'lumot yangilash uchun egasi uni shu tranzaksiya ichida vaqtincha yechadi (0020, 0022 kabi).

Revision ID: 0023
Revises: 0022
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "0023"
down_revision: str | None = "0022"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("accounts", sa.Column("password_origin", sa.Text(), nullable=True))
    op.add_column(
        "accounts", sa.Column("telegram_verified_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "accounts", sa.Column("phone_verified_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "auth_sessions",
        sa.Column("method", sa.Text(), nullable=False, server_default="password"),
    )
    op.execute("ALTER TABLE accounts NO FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        UPDATE accounts SET
            password_origin = CASE WHEN password_hash IS NOT NULL THEN 'proven' END,
            telegram_verified_at = CASE WHEN telegram_id IS NOT NULL THEN now() END,
            phone_verified_at = CASE WHEN phone IS NOT NULL THEN now() END
        """
    )
    op.execute("ALTER TABLE accounts FORCE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_column("auth_sessions", "method")
    op.drop_column("accounts", "phone_verified_at")
    op.drop_column("accounts", "telegram_verified_at")
    op.drop_column("accounts", "password_origin")
