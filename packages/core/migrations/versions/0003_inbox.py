"""Sirlar, ulanishlar, kanallar, webhooklar, suhbatlar, xabarlar, tayyor javoblar.

Revision ID: 0003
Revises: 0002
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels = None
depends_on = None

_TABLES: list[str] = [
    *business_table(
        "secrets",
        """
        name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
        kind       text NOT NULL,
        ciphertext text NOT NULL,
        rotated_at timestamptz
        """,
        indexes=[
            "CREATE UNIQUE INDEX secrets_name_uniq ON secrets (tenant_id, name) "
            "WHERE deleted_at IS NULL"
        ],
    ),
    *business_table(
        "integrations",
        """
        kind            text NOT NULL CHECK (kind IN ('telegram_bot', 'instagram', 'facebook',
                        'whatsapp', 'meta_ads', 'google_ads', 'telephony', 'payme', 'click',
                        'bank', 'onec', 'llm', 'smtp', 'tender_portal', 'site')),
        name            text NOT NULL,
        status          text NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'error', 'disabled')),
        settings        jsonb NOT NULL DEFAULT '{}',
        secret_id       uuid,
        last_sync_at    timestamptz,
        last_success_at timestamptz,
        last_error      text,
        error_count     integer NOT NULL DEFAULT 0
        """,
        refs={"secret_id": "secrets"},
        indexes=[
            "CREATE UNIQUE INDEX integrations_uniq ON integrations (tenant_id, kind, name) "
            "WHERE deleted_at IS NULL"
        ],
    ),
    *business_table(
        "channels",
        """
        kind             text NOT NULL CHECK (kind IN ('telegram', 'instagram', 'facebook',
                         'whatsapp', 'site', 'email')),
        name             text NOT NULL,
        integration_id   uuid,
        external_id      text,
        source_id        uuid,
        default_owner_id uuid,
        status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
        ai_enabled       boolean NOT NULL DEFAULT false,
        settings         jsonb NOT NULL DEFAULT '{}'
        """,
        refs={
            "integration_id": "integrations",
            "source_id": "lead_sources",
            "default_owner_id": "memberships",
        },
    ),
    *business_table(
        "webhook_events",
        """
        provider     text NOT NULL,
        external_id  text NOT NULL,
        status       text NOT NULL DEFAULT 'received'
                     CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
        payload      jsonb NOT NULL DEFAULT '{}',
        error        text,
        processed_at timestamptz
        """,
        indexes=[
            "CREATE UNIQUE INDEX webhook_events_uniq ON webhook_events "
            "(tenant_id, provider, external_id)"
        ],
    ),
    *business_table(
        "conversations",
        """
        channel_id             uuid NOT NULL,
        contact_id             uuid NOT NULL,
        deal_id                uuid,
        external_thread_id     text NOT NULL,
        status                 text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
        assignee_id            uuid,
        language               text,
        last_message_at        timestamptz,
        last_inbound_at        timestamptz,
        last_outbound_at       timestamptz,
        awaiting_since         timestamptz,
        first_response_seconds integer,
        sla_alert_level        integer NOT NULL DEFAULT 0,
        unread_count           integer NOT NULL DEFAULT 0,
        handler                text NOT NULL DEFAULT 'human' CHECK (handler IN ('human', 'ai')),
        handoff_reason         text
        """,
        refs={
            "channel_id": "channels",
            "contact_id": "contacts",
            "deal_id": "deals",
            "assignee_id": "memberships",
        },
        indexes=[
            "CREATE UNIQUE INDEX conversations_thread_uniq ON conversations "
            "(tenant_id, channel_id, external_thread_id) WHERE deleted_at IS NULL",
            "CREATE INDEX conversations_awaiting_idx ON conversations (tenant_id, awaiting_since) "
            "WHERE awaiting_since IS NOT NULL",
            "CREATE INDEX conversations_last_idx ON conversations "
            "(tenant_id, last_message_at DESC)",
        ],
    ),
    *business_table(
        "messages",
        """
        conversation_id      uuid NOT NULL,
        contact_id           uuid NOT NULL,
        direction            text NOT NULL CHECK (direction IN ('in', 'out')),
        author_kind          text NOT NULL CHECK (author_kind IN ('contact', 'staff', 'bot',
                             'system')),
        sender_membership_id uuid,
        body                 text NOT NULL CHECK (length(body) <= 20000),
        language             text,
        translations         jsonb NOT NULL DEFAULT '{}',
        attachments          jsonb NOT NULL DEFAULT '[]',
        external_id          text,
        status               text NOT NULL CHECK (status IN ('received', 'queued', 'sent',
                             'delivered', 'read', 'failed')),
        error                text,
        sent_at              timestamptz,
        response_seconds     integer,
        translate_to         text
        """,
        refs={
            "conversation_id": "conversations",
            "contact_id": "contacts",
            "sender_membership_id": "memberships",
        },
        indexes=[
            "CREATE UNIQUE INDEX messages_external_uniq ON messages "
            "(tenant_id, conversation_id, direction, external_id) WHERE external_id IS NOT NULL",
            "CREATE INDEX messages_conversation_idx ON messages (tenant_id, conversation_id, id)",
        ],
    ),
    *business_table(
        "reply_templates",
        """
        title       text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
        body        jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object'),
        shortcut    text,
        attachments jsonb NOT NULL DEFAULT '[]'
        """,
    ),
]

_DROP = drop_tables(
    "reply_templates",
    "messages",
    "conversations",
    "webhook_events",
    "channels",
    "integrations",
    "secrets",
)


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
