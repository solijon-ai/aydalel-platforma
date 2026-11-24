"""Hamkorlar boti (partner_bot, har tenantda o'z tokeni bilan — CLAUDE.md 11).

/start KOD — usta Telegram'ini hamkor kartasiga bog'laydi; /balance — ball, daraja, keshbek,
reyting; /clients — o'zi olib kelgan mijozlar. Mantiq shu yerda, yuborish ulagich orqali.
"""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.i18n import translate
from platform_core.models.crm import ContactIdentity
from platform_core.models.marketing import Partner
from platform_core.services import partners
from platform_core.services.staff_bot import BotButton, BotReply


async def _partner_for_telegram(
    session: AsyncSession, tenant_id: UUID, telegram_id: int
) -> Partner | None:
    partner: Partner | None = await session.scalar(
        select(Partner)
        .join(ContactIdentity, ContactIdentity.contact_id == Partner.contact_id)
        .where(
            Partner.tenant_id == tenant_id,
            ContactIdentity.tenant_id == tenant_id,
            ContactIdentity.channel == "telegram_partner",
            ContactIdentity.external_id == str(telegram_id),
            ContactIdentity.deleted_at.is_(None),
            Partner.deleted_at.is_(None),
        )
    )
    return partner


def _menu(lang: str) -> list[list[BotButton]]:
    return [
        [
            BotButton(translate("partner_bot.balance_button", lang), callback_data="pb:balance"),
            BotButton(translate("partner_bot.clients_button", lang), callback_data="pb:clients"),
        ]
    ]


async def _balance_text(session: AsyncSession, partner: Partner, lang: str) -> str:
    board = await partners.leaderboard(session, partner.tenant_id, limit=1000)
    rank = next((row["rank"] for row in board if row["partner_id"] == str(partner.id)), None)
    return translate(
        "partner_bot.balance",
        lang,
        {
            "code": partner.code,
            "level": partner.level or "—",
            "points": partner.points_balance,
            "points_year": partner.points_year,
            "cashback": str(partner.cashback_balance),
            "currency": partner.currency,
            "rank": rank or "—",
        },
    )


async def handle_update(
    session: AsyncSession, tenant_id: UUID, update: dict[str, Any]
) -> list[BotReply]:
    callback = update.get("callback_query")
    message = update.get("message") or (callback or {}).get("message") or {}
    sender = (callback or {}).get("from") or message.get("from") or {}
    chat = message.get("chat") or {}
    if not sender.get("id") or chat.get("type", "private") != "private":
        return []
    chat_id = int(chat.get("id") or sender["id"])
    lang = (sender.get("language_code") or "uz")[:2]
    lang = lang if lang in {"uz", "ru", "en"} else "uz"
    answer = str(callback.get("id")) if callback else None
    command = str(callback.get("data") if callback else message.get("text") or "").strip()

    if command.startswith("/start"):
        parts = command.split(maxsplit=1)
        code = parts[1].strip().upper() if len(parts) == 2 else ""
        partner = await _partner_for_telegram(session, tenant_id, int(sender["id"]))
        if partner is None and code:
            candidate = await partners.find_by_code(session, tenant_id, code)
            if candidate is not None:
                taken = await session.scalar(
                    select(ContactIdentity.id).where(
                        ContactIdentity.tenant_id == tenant_id,
                        ContactIdentity.contact_id == candidate.contact_id,
                        ContactIdentity.channel == "telegram_partner",
                        ContactIdentity.deleted_at.is_(None),
                    )
                )
                if taken is None:
                    session.add(
                        ContactIdentity(
                            tenant_id=tenant_id,
                            contact_id=candidate.contact_id,
                            channel="telegram_partner",
                            external_id=str(sender["id"]),
                            display_name=sender.get("first_name"),
                        )
                    )
                    await session.flush()
                    partner = candidate
        if partner is None:
            return [BotReply(chat_id, translate("partner_bot.unknown", lang))]
        return [
            BotReply(
                chat_id,
                translate("partner_bot.welcome", lang, {"code": partner.code})
                + "\n\n"
                + await _balance_text(session, partner, lang),
                _menu(lang),
            )
        ]

    partner = await _partner_for_telegram(session, tenant_id, int(sender["id"]))
    if partner is None:
        return [
            BotReply(chat_id, translate("partner_bot.unknown", lang), answer_callback_id=answer)
        ]
    if command in {"pb:clients", "/clients"}:
        clients = await partners.referred_clients(session, partner)
        lines = [f"• {c['name']} — {c['orders']} / {c['quantity']}" for c in clients] or [
            translate("partner_bot.no_clients", lang)
        ]
        return [
            BotReply(
                chat_id,
                translate("partner_bot.clients", lang) + "\n" + "\n".join(lines),
                _menu(lang),
                answer_callback_id=answer,
            )
        ]
    return [
        BotReply(
            chat_id,
            await _balance_text(session, partner, lang),
            _menu(lang),
            answer_callback_id=answer,
        )
    ]
