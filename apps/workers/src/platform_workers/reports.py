"""Oylik PDF hisobot (CLAUDE.md 7.6): oyning 1-kuni (tenant vaqtida) o'tgan oy uchun yaratiladi
va egasiga xodimlar boti orqali hujjat sifatida yuboriladi. Mantiq yadroda
(`services.monthly_report`), bu yerda faqat Telegram'ga yuborish (ulagich).
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_connectors import telegram
from platform_connectors.http import ConnectorError
from platform_core.formatting import fmt_date
from platform_core.i18n import translate
from platform_core.models import Account, Membership
from platform_core.services import monthly_report, notifications, platform_settings

logger = logging.getLogger(__name__)


async def _owner_chats(
    session: AsyncSession, tenant_id: UUID, owners: list[UUID]
) -> list[tuple[UUID, int, str]]:
    if not owners:
        return []
    rows = await session.execute(
        select(Membership.id, Account.telegram_id, Account.locale)
        .join(Account, Account.id == Membership.account_id)
        .where(
            Membership.tenant_id == tenant_id,
            Membership.id.in_(owners),
            Membership.status == "active",
            Account.telegram_id.is_not(None),
        )
    )
    return [(m, int(tg), locale or "uz") for m, tg, locale in rows if tg is not None]


async def monthly(session: AsyncSession, tenant_id: UUID, *, now: datetime | None = None) -> int:
    """Rejali oylik hisobot (har soat tekshiriladi; oyiga bir marta yaratiladi)."""
    month = await monthly_report.due_month(session, tenant_id, now=now)
    if month is None:
        return 0
    item, content = await monthly_report.generate(
        session, tenant_id, month, include_margin=True, trigger="schedule"
    )
    owners = await notifications.members_with_role(session, tenant_id, "owner")
    created = await notifications.notify(
        session,
        tenant_id=tenant_id,
        membership_ids=owners,
        kind="report.monthly",
        title_key="report.monthly",
        params={"month": item.month, "start": fmt_date(item.period_start)},
        link="/reports/monthly",
    )
    token = await platform_settings.get("staff_bot_token", session=session)
    if not token:
        return 1
    bot = telegram.TelegramBot(token)
    delivered: set[UUID] = set()
    for membership_id, chat_id, lang in await _owner_chats(session, tenant_id, owners):
        caption = translate("report.monthly", lang, {"month": item.month})
        try:
            await bot.send_document(chat_id, f"report-{item.month}.pdf", content, caption=caption)
        except ConnectorError:
            logger.warning("oylik hisobot yuborilmadi", extra={"report_id": str(item.id)})
            continue
        delivered.add(membership_id)
    now = datetime.now(UTC)
    if delivered:
        item.sent_at = now
    # Hujjat yuborilgan egaga matnli xabarnoma takrorlanmaydi (faqat ilovada qoladi).
    for notification in created:
        if notification.membership_id in delivered:
            notification.delivered_at = now
            notification.channel = "telegram"
    await session.flush()
    return 1
