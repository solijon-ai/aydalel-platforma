"""Tender radari, ko'rgazmalar, raqobatchilar narxi, eksport, outbound xatlar.

Revision ID: 0008
Revises: 0007
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels = None
depends_on = None

_CUR = "text NOT NULL DEFAULT 'UZS' CHECK ({c} ~ '^[A-Z]{{3}}$')"


def _uniq(table: str, columns: str, where: str = "deleted_at IS NULL") -> str:
    return f"CREATE UNIQUE INDEX {table}_uniq ON {table} (tenant_id, {columns}) WHERE {where}"


_TABLES: list[str] = [
    *business_table(
        "tender_sources",
        """
        code                 text NOT NULL CHECK (code ~ '^[a-z0-9_]{2,40}$'),
        name                 text NOT NULL,
        base_url             text NOT NULL,
        active               boolean NOT NULL DEFAULT true,
        settings             jsonb NOT NULL DEFAULT '{}',
        min_interval_minutes integer NOT NULL DEFAULT 90 CHECK (min_interval_minutes >= 30),
        last_run_at          timestamptz,
        last_success_at      timestamptz,
        last_error           text,
        error_count          integer NOT NULL DEFAULT 0
        """,
        indexes=[_uniq("tender_sources", "code")],
    ),
    *business_table(
        "tender_filters",
        """
        name             text NOT NULL,
        keywords         text[] NOT NULL DEFAULT '{}',
        exclude_keywords text[] NOT NULL DEFAULT '{}',
        ikpu_codes       text[] NOT NULL DEFAULT '{}',
        regions          text[] NOT NULL DEFAULT '{}',
        min_amount       numeric(18,2),
        max_amount       numeric(18,2),
        active           boolean NOT NULL DEFAULT true
        """,
    ),
    *business_table(
        "tenders",
        f"""
        source_code     text NOT NULL,
        external_id     text NOT NULL,
        lot_number      text,
        title           text NOT NULL,
        description     text,
        customer_name   text,
        customer_inn    text,
        region          text,
        ikpu_codes      text[] NOT NULL DEFAULT '{{}}',
        quantity_text   text,
        amount          numeric(18,2),
        currency        {_CUR.format(c="currency")},
        published_at    timestamptz,
        deadline_at     timestamptz,
        url             text,
        status          text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'participating',
                        'skipped', 'submitted', 'won', 'lost', 'expired')),
        score           integer NOT NULL DEFAULT 0 CHECK (score BETWEEN 0 AND 10),
        matched_filters text[] NOT NULL DEFAULT '{{}}',
        summary         jsonb NOT NULL DEFAULT '{{}}',
        estimate        jsonb NOT NULL DEFAULT '{{}}',
        checklist       jsonb NOT NULL DEFAULT '[]',
        deal_id         uuid,
        owner_id        uuid,
        decided_by      uuid,
        decided_at      timestamptz,
        result_reason   text,
        our_price       numeric(18,2)
        """,
        refs={"deal_id": "deals", "owner_id": "memberships", "decided_by": "memberships"},
        indexes=[
            _uniq("tenders", "source_code, external_id", "true"),
            "CREATE INDEX tenders_deadline_idx ON tenders (tenant_id, deadline_at) "
            "WHERE status IN ('new', 'participating')",
        ],
    ),
    *business_table(
        "tender_awards",
        f"""
        source_code        text NOT NULL,
        tender_external_id text NOT NULL,
        title              text NOT NULL,
        winner_name        text NOT NULL,
        winner_inn         text,
        amount             numeric(18,2),
        currency           {_CUR.format(c="currency")},
        awarded_at         timestamptz,
        participants       integer,
        region             text,
        ikpu_codes         text[] NOT NULL DEFAULT '{{}}',
        we_participated    boolean NOT NULL DEFAULT false,
        our_price          numeric(18,2)
        """,
        indexes=[
            "CREATE UNIQUE INDEX tender_awards_uniq ON tender_awards "
            "(tenant_id, source_code, tender_external_id, coalesce(winner_inn, winner_name))",
            "CREATE INDEX tender_awards_winner_idx ON tender_awards (tenant_id, winner_inn)",
        ],
    ),
    *business_table(
        "opportunities",
        """
        kind         text NOT NULL CHECK (kind IN ('tender_winner', 'event_contact', 'competitor',
                     'other')),
        title        text NOT NULL,
        company_name text,
        inn          text,
        region       text,
        status       text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'converted',
                     'dismissed')),
        contact_id   uuid,
        deal_id      uuid,
        source_ref   text,
        payload      jsonb NOT NULL DEFAULT '{}'
        """,
        refs={"contact_id": "contacts", "deal_id": "deals"},
        indexes=[
            "CREATE UNIQUE INDEX opportunities_ref_uniq ON opportunities (tenant_id, kind, source_ref) "
            "WHERE source_ref IS NOT NULL AND deleted_at IS NULL"
        ],
    ),
    *business_table(
        "events",
        f"""
        name                  text NOT NULL,
        city                  text,
        country               text,
        starts_on             date NOT NULL,
        ends_on               date,
        registration_deadline date,
        compensation_deadline date,
        url                   text,
        status                text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned',
                              'registered', 'attending', 'done', 'skipped')),
        checklist             jsonb NOT NULL DEFAULT '[]',
        budget                numeric(18,2),
        currency              {_CUR.format(c="currency")},
        source_id             uuid,
        notes                 text
        """,
        refs={"source_id": "lead_sources"},
    ),
    *business_table(
        "competitor_prices",
        """
        competitor  text NOT NULL,
        product_ref text NOT NULL,
        product_id  uuid,
        price       numeric(18,2) NOT NULL CHECK (price >= 0),
        currency    text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        unit        text,
        observed_on date NOT NULL,
        source_url  text,
        note        text
        """,
        refs={"product_id": "products"},
    ),
    *business_table(
        "export_shipments",
        """
        deal_id             uuid NOT NULL,
        incoterm            text NOT NULL DEFAULT 'FCA' CHECK (incoterm IN ('EXW', 'FCA', 'FOB',
                            'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DDP')),
        destination_country text NOT NULL,
        destination_port    text,
        containers          integer NOT NULL DEFAULT 1 CHECK (containers >= 0),
        area_m2             numeric(18,3),
        weight_kg           numeric(18,3),
        pallets             integer,
        status              text NOT NULL DEFAULT 'planning' CHECK (status IN ('planning',
                            'production', 'loaded', 'shipped', 'delivered', 'canceled')),
        etd                 date,
        eta                 date,
        fx_due_date         date,
        fx_received_on      date,
        fx_amount           numeric(18,2),
        currency            text NOT NULL CHECK (currency ~ '^[A-Z]{3}$')
        """,
        refs={"deal_id": "deals"},
    ),
    *business_table(
        "samples",
        """
        contact_id      uuid NOT NULL,
        deal_id         uuid,
        product_id      uuid,
        description     text,
        status          text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'sent',
                        'delivered', 'feedback', 'ordered', 'lost')),
        sent_on         date,
        delivered_on    date,
        feedback        text,
        carrier         text,
        tracking_number text,
        cost            numeric(18,2) NOT NULL DEFAULT 0,
        currency        text NOT NULL DEFAULT 'USD'
        """,
        refs={"contact_id": "contacts", "deal_id": "deals", "product_id": "products"},
    ),
    *business_table(
        "export_documents",
        """
        shipment_id uuid,
        deal_id     uuid NOT NULL,
        kind        text NOT NULL CHECK (kind IN ('proforma', 'invoice', 'packing_list', 'dop',
                    'certificates')),
        number      text NOT NULL,
        data        jsonb NOT NULL DEFAULT '{}'
        """,
        refs={"shipment_id": "export_shipments", "deal_id": "deals"},
    ),
    *business_table(
        "email_sequences",
        """
        name   text NOT NULL,
        market text,
        steps  jsonb NOT NULL DEFAULT '[]',
        active boolean NOT NULL DEFAULT true
        """,
    ),
    *business_table(
        "sequence_enrollments",
        """
        sequence_id            uuid NOT NULL,
        contact_id             uuid NOT NULL,
        step                   integer NOT NULL DEFAULT 0,
        status                 text NOT NULL DEFAULT 'active' CHECK (status IN ('active',
                               'completed', 'unsubscribed', 'bounced', 'replied')),
        next_send_at           timestamptz,
        last_sent_at           timestamptz,
        unsubscribe_token_hash text NOT NULL
        """,
        refs={"sequence_id": "email_sequences", "contact_id": "contacts"},
        indexes=[
            _uniq("sequence_enrollments", "sequence_id, contact_id", "true"),
            "CREATE INDEX sequence_enrollments_due_idx ON sequence_enrollments "
            "(tenant_id, next_send_at) WHERE status = 'active'",
        ],
    ),
    "ALTER TABLE deals ADD FOREIGN KEY (tenant_id, tender_id) REFERENCES tenders (tenant_id, id)",
    # Obunadan chiqish havolasi (kirishsiz): faqat aniq token xeshi bilan bitta yozuv ochiladi.
    "CREATE POLICY enrollment_unsubscribe ON sequence_enrollments FOR SELECT "
    "USING ('unsub:' || unsubscribe_token_hash = app_login_lookup())",
]

_DROP = drop_tables(
    "sequence_enrollments",
    "email_sequences",
    "export_documents",
    "samples",
    "export_shipments",
    "competitor_prices",
    "events",
    "opportunities",
    "tender_awards",
    "tenders",
    "tender_filters",
    "tender_sources",
)


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
