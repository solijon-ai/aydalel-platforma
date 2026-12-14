"""member_avatar: xodimning profil rasmi.

Rasm `stored_files` da (`tenants/{id}/avatar/...`, maxfiy, vaqtli imzolangan havola orqali).
Havola `memberships` da (tenantga tegishli, RLS yoqilgan): bir kompaniyada qo'yilgan rasm
boshqa kompaniyaga ko'rinmaydi. Kompozit kalit havolani tenant ichida ushlab turadi.

Revision ID: 0024
Revises: 0023
"""

from __future__ import annotations

from alembic import op

revision: str = "0024"
down_revision: str | None = "0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE memberships ADD COLUMN avatar_file_id uuid")
    op.execute(
        "ALTER TABLE memberships ADD CONSTRAINT memberships_avatar_file_fk "
        "FOREIGN KEY (tenant_id, avatar_file_id) REFERENCES stored_files (tenant_id, id)"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE memberships DROP CONSTRAINT IF EXISTS memberships_avatar_file_fk")
    op.execute("ALTER TABLE memberships DROP COLUMN IF EXISTS avatar_file_id")
