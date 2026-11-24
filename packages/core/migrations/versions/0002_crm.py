"""Mijozlar, bitimlar, katalog, narxlar, vazifalar, tasdiqlar, import, avtomatlashtirish.

Revision ID: 0002
Revises: 0001
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels = None
depends_on = None

_LOCALIZED = "jsonb NOT NULL CHECK (jsonb_typeof({col}) = 'object')"
_CODE = "text NOT NULL CHECK ({col} ~ '^[a-z0-9][a-z0-9_.-]{{0,62}}$')"
_MONEY = "numeric(18,2) NOT NULL DEFAULT 0"
_CURRENCY = "text NOT NULL CHECK ({col} ~ '^[A-Z]{{3}}$')"
_PHONE = "text CHECK ({col} ~ '^\\+[1-9][0-9]{{6,14}}$')"


def _active_unique(table: str, columns: str, name: str | None = None) -> str:
    return (
        f"CREATE UNIQUE INDEX {name or table + '_uniq'} ON {table} (tenant_id, {columns}) "
        "WHERE deleted_at IS NULL"
    )


_TABLES: list[str] = [
    *business_table(
        "custom_field_definitions",
        f"""
        entity     text NOT NULL CHECK (entity IN
                   ('contact', 'company', 'deal', 'product', 'task', 'visit', 'tender')),
        key        text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{{0,39}}$'),
        label      {_LOCALIZED.format(col="label")},
        field_type text NOT NULL CHECK (field_type IN
                   ('text', 'number', 'bool', 'date', 'select', 'multiselect')),
        options    jsonb NOT NULL DEFAULT '[]',
        required   boolean NOT NULL DEFAULT false,
        position   integer NOT NULL DEFAULT 0
        """,
        indexes=[_active_unique("custom_field_definitions", "entity, key")],
    ),
    *business_table(
        "units",
        f"""
        code {_CODE.format(col="code")},
        name {_LOCALIZED.format(col="name")},
        kind text NOT NULL DEFAULT 'other'
             CHECK (kind IN ('area', 'length', 'count', 'weight', 'volume', 'other'))
        """,
        indexes=[_active_unique("units", "code")],
    ),
    *business_table(
        "lead_sources",
        f"""
        code            {_CODE.format(col="code")},
        name            text NOT NULL,
        kind            text NOT NULL CHECK (kind IN ('channel', 'campaign', 'utm', 'phone',
                        'qr', 'form', 'bot', 'tender', 'event', 'referral', 'partner',
                        'content', 'field', 'import', 'other')),
        channel         text NOT NULL,
        utm_source      text,
        utm_medium      text,
        utm_campaign    text,
        phone           {_PHONE.format(col="phone")},
        market          text NOT NULL DEFAULT 'domestic',
        active          boolean NOT NULL DEFAULT true,
        ad_campaign_id  uuid,
        content_item_id uuid,
        partner_id      uuid
        """,
        indexes=[
            _active_unique("lead_sources", "code"),
            "CREATE INDEX lead_sources_utm_idx ON lead_sources "
            "(tenant_id, utm_source, utm_campaign)",
        ],
    ),
    *business_table(
        "companies",
        f"""
        name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 300),
        kind          text,
        inn           text,
        phone         {_PHONE.format(col="phone")},
        email         text CHECK (email = lower(email)),
        website       text,
        country       text,
        city          text,
        address       text,
        owner_id      uuid,
        source_id     uuid,
        custom_fields jsonb NOT NULL DEFAULT '{{}}',
        tags          text[] NOT NULL DEFAULT '{{}}',
        notes         text
        """,
        refs={"owner_id": "memberships", "source_id": "lead_sources"},
        indexes=[
            "CREATE INDEX companies_inn_idx ON companies (tenant_id, inn)",
            "CREATE INDEX companies_phone_idx ON companies (tenant_id, phone)",
        ],
    ),
    *business_table(
        "contacts",
        f"""
        full_name             text NOT NULL CHECK (length(full_name) BETWEEN 1 AND 300),
        kind                  text,
        company_id            uuid,
        position              text,
        phone                 {_PHONE.format(col="phone")},
        phone2                {_PHONE.format(col="phone2")},
        email                 text CHECK (email = lower(email)),
        language              text,
        country               text,
        city                  text,
        address               text,
        owner_id              uuid,
        source_id             uuid,
        partner_id            uuid,
        consent_marketing     boolean NOT NULL DEFAULT false,
        custom_fields         jsonb NOT NULL DEFAULT '{{}}',
        tags                  text[] NOT NULL DEFAULT '{{}}',
        notes                 text,
        merged_into_id        uuid,
        purchase_count        integer NOT NULL DEFAULT 0,
        first_purchase_at     timestamptz,
        last_purchase_at      timestamptz,
        avg_interval_days     numeric(10,2),
        retention_status      text NOT NULL DEFAULT 'new'
                              CHECK (retention_status IN ('new', 'active', 'at_risk', 'churned')),
        lifetime_revenue_base {_MONEY},
        lifetime_profit_base  {_MONEY},
        memory                jsonb NOT NULL DEFAULT '{{}}'
        """,
        refs={
            "company_id": "companies",
            "owner_id": "memberships",
            "source_id": "lead_sources",
            "merged_into_id": "contacts",
        },
        indexes=[
            "CREATE INDEX contacts_phone_idx ON contacts (tenant_id, phone)",
            "CREATE INDEX contacts_email_idx ON contacts (tenant_id, email)",
            "CREATE INDEX contacts_retention_idx ON contacts (tenant_id, retention_status)",
        ],
    ),
    *business_table(
        "contact_identities",
        """
        contact_id   uuid NOT NULL,
        channel      text NOT NULL,
        external_id  text NOT NULL,
        display_name text
        """,
        refs={"contact_id": "contacts"},
        indexes=[_active_unique("contact_identities", "channel, external_id")],
    ),
    *business_table(
        "pipelines",
        f"""
        code       {_CODE.format(col="code")},
        name       {_LOCALIZED.format(col="name")},
        kind       text NOT NULL DEFAULT 'sales'
                   CHECK (kind IN ('sales', 'tender', 'export', 'partner', 'other')),
        is_default boolean NOT NULL DEFAULT false,
        position   integer NOT NULL DEFAULT 0
        """,
        indexes=[
            _active_unique("pipelines", "code"),
            "CREATE UNIQUE INDEX pipelines_one_default ON pipelines (tenant_id) "
            "WHERE is_default AND deleted_at IS NULL",
        ],
    ),
    *business_table(
        "pipeline_stages",
        f"""
        pipeline_id uuid NOT NULL,
        code        {_CODE.format(col="code")},
        name        {_LOCALIZED.format(col="name")},
        kind        text NOT NULL CHECK (kind IN ('open', 'won', 'lost')),
        position    integer NOT NULL DEFAULT 0,
        probability integer NOT NULL DEFAULT 0 CHECK (probability BETWEEN 0 AND 100),
        milestone   text CHECK (milestone IN ('contacted', 'appointment', 'offer', 'delivered'))
        """,
        refs={"pipeline_id": "pipelines"},
        indexes=[_active_unique("pipeline_stages", "pipeline_id, code")],
    ),
    *business_table(
        "lost_reasons",
        f"""
        code     {_CODE.format(col="code")},
        name     {_LOCALIZED.format(col="name")},
        category text NOT NULL DEFAULT 'other'
                 CHECK (category IN ('time', 'money', 'fit', 'authority', 'other')),
        position integer NOT NULL DEFAULT 0,
        active   boolean NOT NULL DEFAULT true
        """,
        indexes=[_active_unique("lost_reasons", "code")],
    ),
    *business_table(
        "products",
        f"""
        sku         text NOT NULL CHECK (length(sku) BETWEEN 1 AND 80),
        name        {_LOCALIZED.format(col="name")},
        category    text,
        unit_code   text NOT NULL,
        attributes  jsonb NOT NULL DEFAULT '{{}}',
        description jsonb NOT NULL DEFAULT '{{}}',
        photo_keys  text[] NOT NULL DEFAULT '{{}}',
        is_public   boolean NOT NULL DEFAULT true,
        active      boolean NOT NULL DEFAULT true,
        tags        text[] NOT NULL DEFAULT '{{}}'
        """,
        indexes=[_active_unique("products", "sku")],
    ),
    *business_table(
        "price_lists",
        f"""
        code       {_CODE.format(col="code")},
        name       {_LOCALIZED.format(col="name")},
        currency   {_CURRENCY.format(col="currency")},
        is_public  boolean NOT NULL DEFAULT false,
        is_default boolean NOT NULL DEFAULT false,
        active     boolean NOT NULL DEFAULT true,
        position   integer NOT NULL DEFAULT 0
        """,
        indexes=[
            _active_unique("price_lists", "code"),
            "CREATE UNIQUE INDEX price_lists_one_default ON price_lists (tenant_id) "
            "WHERE is_default AND deleted_at IS NULL",
        ],
    ),
    *business_table(
        "prices",
        f"""
        price_list_id uuid NOT NULL,
        product_id    uuid NOT NULL,
        amount        numeric(18,2) NOT NULL CHECK (amount >= 0),
        currency      {_CURRENCY.format(col="currency")},
        min_price     numeric(18,2) CHECK (min_price >= 0)
        """,
        refs={"price_list_id": "price_lists", "product_id": "products"},
        indexes=[_active_unique("prices", "price_list_id, product_id")],
    ),
    *business_table(
        "price_history",
        f"""
        price_list_id uuid NOT NULL,
        product_id    uuid NOT NULL,
        old_amount    numeric(18,2),
        new_amount    numeric(18,2) NOT NULL,
        currency      {_CURRENCY.format(col="currency")},
        change_pct    numeric(10,2),
        approval_id   uuid
        """,
        refs={"price_list_id": "price_lists", "product_id": "products"},
        append_only=True,
    ),
    *business_table(
        "product_costs",
        f"""
        product_id uuid NOT NULL,
        cost_price numeric(18,2) NOT NULL CHECK (cost_price >= 0),
        currency   {_CURRENCY.format(col="currency")},
        valid_from date NOT NULL DEFAULT current_date,
        source     text NOT NULL DEFAULT 'manual',
        batch_ref  text
        """,
        refs={"product_id": "products"},
    ),
    *business_table(
        "deals",
        f"""
        title             text NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
        pipeline_id       uuid NOT NULL,
        stage_id          uuid NOT NULL,
        stage_kind        text NOT NULL DEFAULT 'open'
                          CHECK (stage_kind IN ('open', 'won', 'lost')),
        contact_id        uuid,
        company_id        uuid,
        owner_id          uuid,
        source_id         uuid,
        partner_id        uuid,
        currency          {_CURRENCY.format(col="currency")},
        gross_amount      {_MONEY},
        discount_amount   {_MONEY},
        amount            {_MONEY},
        cashback_amount   {_MONEY},
        delivery_cost     {_MONEY},
        cost_amount       {_MONEY},
        profit_amount     {_MONEY},
        quantity_total    numeric(18,3) NOT NULL DEFAULT 0,
        paid_amount       {_MONEY},
        market            text NOT NULL DEFAULT 'domestic',
        client_kind       text,
        expected_close_on date,
        next_step         text,
        next_step_at      timestamptz,
        first_contact_at  timestamptz,
        won_at            timestamptz,
        lost_at           timestamptz,
        closed_at         timestamptz,
        lost_reason_id    uuid,
        lost_note         text,
        approval_status   text NOT NULL DEFAULT 'none'
                          CHECK (approval_status IN ('none', 'pending', 'approved', 'rejected')),
        playbook_code     text,
        script_progress   jsonb NOT NULL DEFAULT '{{}}',
        offer_codes       text[] NOT NULL DEFAULT '{{}}',
        tender_id         uuid,
        custom_fields     jsonb NOT NULL DEFAULT '{{}}',
        tags              text[] NOT NULL DEFAULT '{{}}'
        """,
        refs={
            "pipeline_id": "pipelines",
            "stage_id": "pipeline_stages",
            "contact_id": "contacts",
            "company_id": "companies",
            "owner_id": "memberships",
            "source_id": "lead_sources",
            "lost_reason_id": "lost_reasons",
        },
        constraints=[
            "CHECK (stage_kind <> 'lost' OR lost_reason_id IS NOT NULL)",
        ],
        indexes=[
            "CREATE INDEX deals_stage_kind_idx ON deals (tenant_id, stage_kind, created_at)",
            "CREATE INDEX deals_won_at_idx ON deals (tenant_id, won_at) WHERE won_at IS NOT NULL",
        ],
    ),
    *business_table(
        "deal_items",
        f"""
        deal_id         uuid NOT NULL,
        product_id      uuid,
        description     text,
        quantity        numeric(18,3) NOT NULL CHECK (quantity > 0),
        unit_code       text NOT NULL,
        unit_price      numeric(18,2) NOT NULL CHECK (unit_price >= 0),
        discount_amount {_MONEY} CHECK (discount_amount >= 0),
        total           numeric(18,2) NOT NULL,
        cost_price      numeric(18,2),
        position        integer NOT NULL DEFAULT 0
        """,
        refs={"deal_id": "deals", "product_id": "products"},
    ),
    *business_table(
        "deal_stage_history",
        """
        deal_id       uuid NOT NULL,
        from_stage_id uuid,
        to_stage_id   uuid NOT NULL,
        from_kind     text,
        to_kind       text NOT NULL,
        milestone     text
        """,
        refs={
            "deal_id": "deals",
            "from_stage_id": "pipeline_stages",
            "to_stage_id": "pipeline_stages",
        },
        append_only=True,
    ),
    *business_table(
        "tasks",
        """
        title        text NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
        description  text,
        kind         text NOT NULL DEFAULT 'todo' CHECK (kind IN ('todo', 'call', 'meeting',
                     'visit', 'follow_up', 'reply', 'approval', 'payment', 'delivery',
                     'referral', 'retention', 'tender', 'export', 'other')),
        assignee_id  uuid,
        due_at       timestamptz,
        priority     text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
        status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'canceled')),
        completed_at timestamptz,
        completed_by uuid,
        result       text,
        contact_id   uuid,
        deal_id      uuid,
        related_type text,
        related_id   uuid,
        source       text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'auto', 'rule')),
        rule_code    text,
        dedupe_key   text
        """,
        refs={
            "assignee_id": "memberships",
            "completed_by": "memberships",
            "contact_id": "contacts",
            "deal_id": "deals",
        },
        indexes=[
            "CREATE INDEX tasks_open_idx ON tasks (tenant_id, assignee_id, due_at) "
            "WHERE status = 'open'",
            "CREATE UNIQUE INDEX tasks_dedupe ON tasks (tenant_id, dedupe_key) "
            "WHERE dedupe_key IS NOT NULL AND status = 'open'",
        ],
    ),
    *business_table(
        "notifications",
        """
        membership_id uuid NOT NULL,
        kind          text NOT NULL,
        title_key     text NOT NULL,
        params        jsonb NOT NULL DEFAULT '{}',
        link          text,
        read_at       timestamptz,
        delivered_at  timestamptz,
        channel       text NOT NULL DEFAULT 'app'
        """,
        refs={"membership_id": "memberships"},
        indexes=[
            "CREATE INDEX notifications_unread_idx ON notifications (tenant_id, membership_id) "
            "WHERE read_at IS NULL",
        ],
    ),
    *business_table(
        "import_jobs",
        """
        entity        text NOT NULL CHECK (entity IN ('contacts', 'companies', 'products',
                      'prices', 'deals')),
        filename      text NOT NULL,
        status        text NOT NULL DEFAULT 'preview' CHECK (status IN ('preview', 'done',
                      'failed')),
        headers       text[] NOT NULL DEFAULT '{}',
        rows          jsonb NOT NULL DEFAULT '[]',
        mapping       jsonb NOT NULL DEFAULT '{}',
        options       jsonb NOT NULL DEFAULT '{}',
        total_rows    integer NOT NULL DEFAULT 0,
        created_count integer NOT NULL DEFAULT 0,
        updated_count integer NOT NULL DEFAULT 0,
        skipped_count integer NOT NULL DEFAULT 0,
        errors        jsonb NOT NULL DEFAULT '[]',
        finished_at   timestamptz
        """,
    ),
    *business_table(
        "automation_rules",
        f"""
        code        {_CODE.format(col="code")},
        name        text NOT NULL,
        trigger     text NOT NULL,
        conditions  jsonb NOT NULL DEFAULT '[]',
        actions     jsonb NOT NULL DEFAULT '[]',
        active      boolean NOT NULL DEFAULT true,
        last_run_at timestamptz
        """,
        indexes=[
            _active_unique("automation_rules", "code"),
            "CREATE INDEX automation_rules_trigger_idx ON automation_rules (tenant_id, trigger) "
            "WHERE active",
        ],
    ),
    *business_table(
        "approvals",
        """
        kind          text NOT NULL CHECK (kind IN ('discount', 'below_price', 'price_change',
                      'credit', 'debt_limit', 'refund', 'other')),
        object_type   text NOT NULL,
        object_id     uuid NOT NULL,
        requested_by  uuid,
        status        text NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'rejected', 'canceled')),
        reason        text,
        payload       jsonb NOT NULL DEFAULT '{}',
        decision_note text,
        decided_by    uuid,
        decided_at    timestamptz
        """,
        refs={"requested_by": "memberships", "decided_by": "memberships"},
        indexes=[
            "CREATE INDEX approvals_pending_idx ON approvals (tenant_id, status) "
            "WHERE status = 'pending'",
        ],
    ),
]

_DROP = drop_tables(
    "approvals",
    "automation_rules",
    "import_jobs",
    "notifications",
    "tasks",
    "deal_stage_history",
    "deal_items",
    "deals",
    "product_costs",
    "price_history",
    "prices",
    "price_lists",
    "products",
    "lost_reasons",
    "pipeline_stages",
    "pipelines",
    "contact_identities",
    "contacts",
    "companies",
    "lead_sources",
    "units",
    "custom_field_definitions",
)


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
