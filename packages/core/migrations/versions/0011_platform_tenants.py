"""Platforma admini kompaniyalar ro'yxatini ko'radi (obunani boshqarish uchun).

Faqat `tenants` jadvali (nom, shablon, holat): tenantning biznes ma'lumotiga yo'l ochilmaydi —
xodimlar soni va tarif har bir kompaniya uchun alohida, o'sha tenant kontekstida o'qiladi.

Revision ID: 0011
Revises: 0010
"""

from __future__ import annotations

from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.get_bind().exec_driver_sql(
        "CREATE POLICY platform_admin_tenants ON tenants FOR SELECT USING ("
        "EXISTS (SELECT 1 FROM platform_admins p WHERE p.account_id = app_account_id()))"
    )


def downgrade() -> None:
    op.get_bind().exec_driver_sql("DROP POLICY IF EXISTS platform_admin_tenants ON tenants")
