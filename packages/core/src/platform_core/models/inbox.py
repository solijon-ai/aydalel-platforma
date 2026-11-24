"""Yagona xabarlar oynasi (CLAUDE.md 7.2), ulanishlar va sirlar (4.3, 10).

DDL — `migrations/versions/0003_inbox.py`.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy.orm import Mapped, mapped_column

from platform_core.db.base import Base, BusinessMixin


class Secret(BusinessMixin, Base):
    """Ulanish kaliti (token, parol). Faqat envelope encryption bilan; API'ga chiqmaydi."""

    __tablename__ = "secrets"

    name: Mapped[str]
    kind: Mapped[str]
    ciphertext: Mapped[str]
    rotated_at: Mapped[datetime | None]


class Integration(BusinessMixin, Base):
    """Tashqi tizim ulanishi va uning holati (CLAUDE.md 10)."""

    __tablename__ = "integrations"

    kind: Mapped[str]
    name: Mapped[str]
    status: Mapped[str] = mapped_column(default="active")
    settings: Mapped[dict[str, Any]] = mapped_column(default=dict)
    secret_id: Mapped[UUID | None]
    last_sync_at: Mapped[datetime | None]
    last_success_at: Mapped[datetime | None]
    last_error: Mapped[str | None]
    error_count: Mapped[int] = mapped_column(default=0)


class Channel(BusinessMixin, Base):
    """Xabar kanali: Telegram bot, Instagram, Facebook sahifa, WhatsApp raqam, sayt chati."""

    __tablename__ = "channels"

    kind: Mapped[str]
    name: Mapped[str]
    integration_id: Mapped[UUID | None]
    external_id: Mapped[str | None]
    source_id: Mapped[UUID | None]
    default_owner_id: Mapped[UUID | None]
    status: Mapped[str] = mapped_column(default="active")
    ai_enabled: Mapped[bool] = mapped_column(default=False)
    settings: Mapped[dict[str, Any]] = mapped_column(default=dict)


class WebhookEvent(BusinessMixin, Base):
    """Kiruvchi webhook (idempotentlik): bir xil tashqi ID ikki marta qayta ishlanmaydi."""

    __tablename__ = "webhook_events"

    provider: Mapped[str]
    external_id: Mapped[str]
    status: Mapped[str] = mapped_column(default="received")
    payload: Mapped[dict[str, Any]] = mapped_column(default=dict)
    error: Mapped[str | None]
    processed_at: Mapped[datetime | None]


class Conversation(BusinessMixin, Base):
    __tablename__ = "conversations"

    channel_id: Mapped[UUID]
    contact_id: Mapped[UUID]
    deal_id: Mapped[UUID | None]
    external_thread_id: Mapped[str]
    status: Mapped[str] = mapped_column(default="open")
    assignee_id: Mapped[UUID | None]
    language: Mapped[str | None]
    last_message_at: Mapped[datetime | None]
    last_inbound_at: Mapped[datetime | None]
    last_outbound_at: Mapped[datetime | None]
    awaiting_since: Mapped[datetime | None]
    first_response_seconds: Mapped[int | None]
    sla_alert_level: Mapped[int] = mapped_column(default=0)
    unread_count: Mapped[int] = mapped_column(default=0)
    handler: Mapped[str] = mapped_column(default="human")
    handoff_reason: Mapped[str | None]


class Message(BusinessMixin, Base):
    __tablename__ = "messages"

    conversation_id: Mapped[UUID]
    contact_id: Mapped[UUID]
    direction: Mapped[str]
    author_kind: Mapped[str]
    sender_membership_id: Mapped[UUID | None]
    body: Mapped[str]
    language: Mapped[str | None]
    translations: Mapped[dict[str, Any]] = mapped_column(default=dict)
    attachments: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    external_id: Mapped[str | None]
    status: Mapped[str]
    error: Mapped[str | None]
    sent_at: Mapped[datetime | None]
    response_seconds: Mapped[int | None]
    translate_to: Mapped[str | None]


class ReplyTemplate(BusinessMixin, Base):
    """Tayyor javoblar (7.2): tilga qarab, qisqa buyruq bilan."""

    __tablename__ = "reply_templates"

    title: Mapped[str]
    body: Mapped[dict[str, Any]]
    shortcut: Mapped[str | None]
    attachments: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
