"""Reklama kuzatuvi: tegishlar, reklama akkauntlari, kampaniyalar, kunlik xarajat, tarmoqlar
statistikasi, sayt kontenti, konversiyalar. Sayt uchun tenantni `slug` bo'yicha topish.

Revision ID: 0004
Revises: 0003
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels = None
depends_on = None

_TABLES: list[str] = [
    *business_table(
        "ad_accounts",
        """
        platform       text NOT NULL CHECK (platform IN ('meta', 'google', 'tiktok', 'yandex',
                       'telegram', 'other')),
        external_id    text NOT NULL,
        name           text NOT NULL,
        currency       text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        market         text NOT NULL DEFAULT 'domestic',
        integration_id uuid,
        active         boolean NOT NULL DEFAULT true
        """,
        refs={"integration_id": "integrations"},
        indexes=[
            "CREATE UNIQUE INDEX ad_accounts_uniq ON ad_accounts (tenant_id, platform, external_id) "
            "WHERE deleted_at IS NULL"
        ],
    ),
    *business_table(
        "ad_campaigns",
        """
        ad_account_id uuid NOT NULL,
        platform      text NOT NULL,
        external_id   text NOT NULL,
        name          text NOT NULL,
        status        text NOT NULL DEFAULT 'active',
        market        text NOT NULL DEFAULT 'domestic',
        utm_campaign  text,
        source_id     uuid
        """,
        refs={"ad_account_id": "ad_accounts", "source_id": "lead_sources"},
        indexes=[
            "CREATE UNIQUE INDEX ad_campaigns_uniq ON ad_campaigns "
            "(tenant_id, ad_account_id, external_id) WHERE deleted_at IS NULL",
            "CREATE INDEX ad_campaigns_utm_idx ON ad_campaigns (tenant_id, utm_campaign)",
        ],
    ),
    *business_table(
        "ad_spend_daily",
        """
        campaign_id    uuid NOT NULL,
        day            date NOT NULL,
        impressions    bigint NOT NULL DEFAULT 0,
        clicks         bigint NOT NULL DEFAULT 0,
        spend          numeric(18,2) NOT NULL CHECK (spend >= 0),
        currency       text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        platform_leads integer NOT NULL DEFAULT 0
        """,
        refs={"campaign_id": "ad_campaigns"},
        indexes=[
            "CREATE UNIQUE INDEX ad_spend_daily_uniq ON ad_spend_daily (tenant_id, campaign_id, day)",
            "CREATE INDEX ad_spend_daily_day_idx ON ad_spend_daily (tenant_id, day)",
        ],
    ),
    *business_table(
        "touchpoints",
        """
        contact_id     uuid,
        deal_id        uuid,
        source_id      uuid,
        ad_campaign_id uuid,
        visitor_id     text,
        channel        text NOT NULL,
        utm_source     text,
        utm_medium     text,
        utm_campaign   text,
        utm_content    text,
        utm_term       text,
        click_id_kind  text,
        click_id       text,
        landing_url    text,
        referrer       text,
        is_direct      boolean NOT NULL DEFAULT false,
        occurred_at    timestamptz NOT NULL DEFAULT now()
        """,
        refs={
            "contact_id": "contacts",
            "deal_id": "deals",
            "source_id": "lead_sources",
            "ad_campaign_id": "ad_campaigns",
        },
        indexes=[
            "CREATE INDEX touchpoints_visitor_idx ON touchpoints (tenant_id, visitor_id)",
            "CREATE INDEX touchpoints_contact_time_idx ON touchpoints "
            "(tenant_id, contact_id, occurred_at DESC)",
        ],
    ),
    *business_table(
        "social_stats_daily",
        """
        platform       text NOT NULL,
        account_ref    text NOT NULL,
        day            date NOT NULL,
        followers      bigint NOT NULL DEFAULT 0,
        reach          bigint NOT NULL DEFAULT 0,
        impressions    bigint NOT NULL DEFAULT 0,
        engagement     bigint NOT NULL DEFAULT 0,
        profile_visits bigint NOT NULL DEFAULT 0,
        messages       bigint NOT NULL DEFAULT 0,
        website_clicks bigint NOT NULL DEFAULT 0
        """,
        indexes=[
            "CREATE UNIQUE INDEX social_stats_daily_uniq ON social_stats_daily "
            "(tenant_id, platform, account_ref, day)"
        ],
    ),
    *business_table(
        "site_content",
        """
        key       text NOT NULL CHECK (key ~ '^[a-z0-9][a-z0-9_.-]{0,80}$'),
        locale    text NOT NULL CHECK (locale IN ('uz', 'ru', 'en', 'tr', 'zh')),
        content   jsonb NOT NULL,
        published boolean NOT NULL DEFAULT false
        """,
        indexes=[
            "CREATE UNIQUE INDEX site_content_uniq ON site_content (tenant_id, key, locale) "
            "WHERE deleted_at IS NULL"
        ],
    ),
    *business_table(
        "conversion_events",
        """
        deal_id    uuid NOT NULL,
        platform   text NOT NULL,
        event_name text NOT NULL,
        status     text NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
        sent_at    timestamptz,
        error      text
        """,
        refs={"deal_id": "deals"},
        indexes=[
            "CREATE UNIQUE INDEX conversion_events_uniq ON conversion_events "
            "(tenant_id, deal_id, platform, event_name)"
        ],
    ),
    # GDPR / shaxsga doir ma'lumot roziligi: kim, qachon, qaysi maqsadga, qayerdan.
    *business_table(
        "consents",
        """
        contact_id uuid NOT NULL,
        purpose    text NOT NULL CHECK (purpose IN ('processing', 'marketing', 'cookies')),
        granted    boolean NOT NULL,
        source     text NOT NULL,
        ip         text,
        revoked_at timestamptz
        """,
        refs={"contact_id": "contacts"},
        indexes=["CREATE INDEX consents_contact_idx ON consents (tenant_id, contact_id, purpose)"],
    ),
    # Lead manbalaridagi kampaniya havolasi endi tekshiriladi.
    "ALTER TABLE lead_sources ADD FOREIGN KEY (tenant_id, ad_campaign_id) "
    "REFERENCES ad_campaigns (tenant_id, id)",
    # Ommaviy sayt: tenant faqat aniq `slug` kaliti bilan topiladi (boshqa ustunlar ochilmaydi —
    # API faqat `id` ni o'qiydi, keyin tenant konteksti o'rnatiladi).
    "CREATE POLICY tenant_public_slug ON tenants FOR SELECT "
    "USING ('slug:' || slug = app_login_lookup())",
]

_DROP = [
    "DROP POLICY IF EXISTS tenant_public_slug ON tenants",
    "ALTER TABLE lead_sources DROP CONSTRAINT IF EXISTS lead_sources_tenant_id_ad_campaign_id_fkey",
    *drop_tables(
        "consents",
        "conversion_events",
        "site_content",
        "social_stats_daily",
        "touchpoints",
        "ad_spend_daily",
        "ad_campaigns",
        "ad_accounts",
    ),
]


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
