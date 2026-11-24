"""Pul, qarz, ombor, hujjatlar va yig'ma jadval.

Revision ID: 0005
Revises: 0004
"""

from __future__ import annotations

from alembic import op

from platform_core.db.ddl import business_table, drop_tables

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels = None
depends_on = None

_CUR = "text NOT NULL CHECK ({c} ~ '^[A-Z]{{3}}$')"
_MONEY = "numeric(18,2) NOT NULL"


def _uniq(table: str, columns: str, where: str = "deleted_at IS NULL") -> str:
    return f"CREATE UNIQUE INDEX {table}_uniq ON {table} (tenant_id, {columns}) WHERE {where}"


_TABLES: list[str] = [
    *business_table(
        "number_sequences",
        """
        key   text NOT NULL,
        value bigint NOT NULL DEFAULT 0
        """,
        indexes=[_uniq("number_sequences", "key")],
    ),
    *business_table(
        "fx_rates",
        f"""
        currency {_CUR.format(c="currency")},
        day      date NOT NULL,
        rate     numeric(18,6) NOT NULL CHECK (rate > 0),
        source   text NOT NULL DEFAULT 'cbu'
        """,
        indexes=[_uniq("fx_rates", "currency, day")],
    ),
    *business_table(
        "expense_categories",
        """
        code     text NOT NULL CHECK (code ~ '^[a-z0-9][a-z0-9_.-]{0,62}$'),
        name     jsonb NOT NULL,
        kind     text NOT NULL DEFAULT 'other' CHECK (kind IN ('acquisition', 'ads', 'salary',
                 'rent', 'transport', 'cogs', 'tax', 'office', 'other')),
        position integer NOT NULL DEFAULT 0
        """,
        indexes=[_uniq("expense_categories", "code")],
    ),
    *business_table(
        "invoices",
        f"""
        number      text NOT NULL,
        kind        text NOT NULL DEFAULT 'invoice' CHECK (kind IN ('invoice', 'proforma')),
        deal_id     uuid,
        contact_id  uuid,
        company_id  uuid,
        issue_date  date NOT NULL DEFAULT current_date,
        due_date    date,
        amount      {_MONEY} CHECK (amount > 0),
        currency    {_CUR.format(c="currency")},
        paid_amount {_MONEY} DEFAULT 0,
        status      text NOT NULL DEFAULT 'issued' CHECK (status IN ('draft', 'issued',
                    'partially_paid', 'paid', 'canceled')),
        items       jsonb NOT NULL DEFAULT '[]',
        note        text
        """,
        refs={"deal_id": "deals", "contact_id": "contacts", "company_id": "companies"},
        indexes=[
            _uniq("invoices", "number"),
            "CREATE INDEX invoices_due_idx ON invoices (tenant_id, due_date) "
            "WHERE status IN ('issued', 'partially_paid')",
        ],
    ),
    *business_table(
        "payments",
        f"""
        direction     text NOT NULL DEFAULT 'in' CHECK (direction IN ('in', 'out')),
        method        text NOT NULL CHECK (method IN ('cash', 'bank', 'payme', 'click',
                      'card', 'other')),
        contact_id    uuid,
        company_id    uuid,
        deal_id       uuid,
        invoice_id    uuid,
        amount        {_MONEY} CHECK (amount > 0),
        currency      {_CUR.format(c="currency")},
        fx_rate       numeric(18,6) NOT NULL CHECK (fx_rate > 0),
        fx_date       date NOT NULL,
        base_currency {_CUR.format(c="base_currency")},
        amount_base   {_MONEY},
        received_at   timestamptz NOT NULL DEFAULT now(),
        provider      text,
        external_id   text,
        status        text NOT NULL DEFAULT 'completed'
                      CHECK (status IN ('pending', 'completed', 'canceled', 'refunded')),
        note          text
        """,
        refs={
            "contact_id": "contacts",
            "company_id": "companies",
            "deal_id": "deals",
            "invoice_id": "invoices",
        },
        indexes=[
            "CREATE UNIQUE INDEX payments_external_uniq ON payments (tenant_id, provider, external_id) "
            "WHERE external_id IS NOT NULL",
            "CREATE INDEX payments_received_idx ON payments (tenant_id, received_at)",
        ],
    ),
    *business_table(
        "payment_allocations",
        f"""
        payment_id    uuid NOT NULL,
        deal_id       uuid,
        invoice_id    uuid,
        amount        {_MONEY} CHECK (amount > 0),
        amount_target {_MONEY},
        amount_base   {_MONEY},
        CHECK (deal_id IS NOT NULL OR invoice_id IS NOT NULL)
        """,
        refs={"payment_id": "payments", "deal_id": "deals", "invoice_id": "invoices"},
    ),
    *business_table(
        "provider_transactions",
        f"""
        provider      text NOT NULL CHECK (provider IN ('payme', 'click')),
        external_id   text NOT NULL,
        invoice_id    uuid NOT NULL,
        amount        {_MONEY},
        state         integer NOT NULL DEFAULT 1,
        provider_time bigint NOT NULL DEFAULT 0,
        perform_time  timestamptz,
        cancel_time   timestamptz,
        reason        integer,
        payment_id    uuid
        """,
        refs={"invoice_id": "invoices", "payment_id": "payments"},
        indexes=[_uniq("provider_transactions", "provider, external_id", "true")],
    ),
    *business_table(
        "expenses",
        f"""
        category_code  text NOT NULL,
        amount         {_MONEY} CHECK (amount > 0),
        currency       {_CUR.format(c="currency")},
        fx_rate        numeric(18,6) NOT NULL CHECK (fx_rate > 0),
        amount_base    {_MONEY},
        spent_on       date NOT NULL,
        ad_campaign_id uuid,
        deal_id        uuid,
        membership_id  uuid,
        vendor         text,
        method         text NOT NULL DEFAULT 'cash',
        note           text
        """,
        refs={
            "ad_campaign_id": "ad_campaigns",
            "deal_id": "deals",
            "membership_id": "memberships",
        },
        indexes=["CREATE INDEX expenses_day_idx ON expenses (tenant_id, spent_on)"],
    ),
    *business_table(
        "quotes",
        f"""
        number          text NOT NULL,
        deal_id         uuid NOT NULL,
        contact_id      uuid,
        currency        {_CUR.format(c="currency")},
        items           jsonb NOT NULL DEFAULT '[]',
        gross_amount    {_MONEY},
        discount_amount {_MONEY} DEFAULT 0,
        total           {_MONEY},
        valid_until     date,
        status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent',
                        'accepted', 'rejected', 'expired')),
        offer_codes     text[] NOT NULL DEFAULT '{{}}',
        lang            text NOT NULL DEFAULT 'uz',
        note            text,
        sent_at         timestamptz
        """,
        refs={"deal_id": "deals", "contact_id": "contacts"},
        indexes=[_uniq("quotes", "number")],
    ),
    *business_table(
        "contracts",
        f"""
        number    text NOT NULL,
        deal_id   uuid NOT NULL,
        signed_on date,
        amount    {_MONEY},
        currency  {_CUR.format(c="currency")},
        status    text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'signed',
                  'completed', 'canceled')),
        file_key  text,
        terms     jsonb NOT NULL DEFAULT '{{}}'
        """,
        refs={"deal_id": "deals"},
        indexes=[_uniq("contracts", "number")],
    ),
    *business_table(
        "returns",
        f"""
        deal_id    uuid NOT NULL,
        product_id uuid,
        quantity   numeric(18,3) NOT NULL CHECK (quantity > 0),
        amount     {_MONEY},
        currency   {_CUR.format(c="currency")},
        reason     text NOT NULL,
        status     text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved',
                   'rejected', 'completed'))
        """,
        refs={"deal_id": "deals", "product_id": "products"},
    ),
    *business_table(
        "debt_limits",
        f"""
        contact_id   uuid NOT NULL,
        limit_amount {_MONEY} CHECK (limit_amount >= 0),
        currency     {_CUR.format(c="currency")},
        term_days    integer NOT NULL DEFAULT 30 CHECK (term_days BETWEEN 0 AND 365),
        trust_level  text NOT NULL DEFAULT 'normal' CHECK (trust_level IN ('new', 'low',
                     'normal', 'high')),
        blocked      boolean NOT NULL DEFAULT false,
        note         text
        """,
        refs={"contact_id": "contacts"},
        indexes=[_uniq("debt_limits", "contact_id")],
    ),
    *business_table(
        "payment_reminders",
        """
        invoice_id uuid NOT NULL,
        contact_id uuid,
        remind_on  date NOT NULL,
        kind       text NOT NULL CHECK (kind IN ('before_due', 'due', 'overdue')),
        status     text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'sent',
                   'canceled')),
        sent_at    timestamptz
        """,
        refs={"invoice_id": "invoices", "contact_id": "contacts"},
        indexes=[_uniq("payment_reminders", "invoice_id, kind, remind_on", "true")],
    ),
    *business_table(
        "stock_batches",
        """
        product_id  uuid NOT NULL,
        batch_code  text NOT NULL,
        location    text,
        grade       text,
        quantity    numeric(18,3) NOT NULL CHECK (quantity >= 0),
        reserved    numeric(18,3) NOT NULL DEFAULT 0 CHECK (reserved >= 0),
        unit_code   text NOT NULL,
        photo_keys  text[] NOT NULL DEFAULT '{}',
        received_on date,
        cost_price  numeric(18,2),
        note        text,
        CHECK (reserved <= quantity)
        """,
        refs={"product_id": "products"},
        indexes=[_uniq("stock_batches", "product_id, batch_code")],
    ),
    *business_table(
        "reservations",
        """
        batch_id    uuid NOT NULL,
        product_id  uuid NOT NULL,
        deal_id     uuid NOT NULL,
        quantity    numeric(18,3) NOT NULL CHECK (quantity > 0),
        status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'released',
                    'shipped')),
        expires_at  timestamptz,
        reserved_by uuid
        """,
        refs={
            "batch_id": "stock_batches",
            "product_id": "products",
            "deal_id": "deals",
            "reserved_by": "memberships",
        },
    ),
    *business_table(
        "deliveries",
        f"""
        deal_id      uuid NOT NULL,
        scheduled_on date,
        address      text,
        vehicle_type text,
        weight_kg    numeric(18,3),
        pallets      integer,
        cost         {_MONEY} DEFAULT 0,
        currency     {_CUR.format(c="currency")},
        status       text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'loaded',
                     'delivered', 'canceled')),
        delivered_at timestamptz,
        driver       text,
        note         text
        """,
        refs={"deal_id": "deals"},
    ),
    *business_table(
        "agg_deals_daily",
        f"""
        day          date NOT NULL,
        source_id    uuid,
        owner_id     uuid,
        market       text NOT NULL,
        leads        integer NOT NULL DEFAULT 0,
        won          integer NOT NULL DEFAULT 0,
        lost         integer NOT NULL DEFAULT 0,
        revenue_base {_MONEY} DEFAULT 0,
        profit_base  {_MONEY} DEFAULT 0,
        cash_base    {_MONEY} DEFAULT 0
        """,
        indexes=["CREATE INDEX agg_deals_daily_day_idx ON agg_deals_daily (tenant_id, day)"],
    ),
]

_DROP = drop_tables(
    "agg_deals_daily",
    "deliveries",
    "reservations",
    "stock_batches",
    "payment_reminders",
    "debt_limits",
    "returns",
    "contracts",
    "quotes",
    "expenses",
    "provider_transactions",
    "payment_allocations",
    "payments",
    "invoices",
    "expense_categories",
    "fx_rates",
    "number_sequences",
)


def _run(statements: list[str]) -> None:
    bind = op.get_bind()
    for statement in statements:
        bind.exec_driver_sql(statement)


def upgrade() -> None:
    _run(_TABLES)


def downgrade() -> None:
    _run(_DROP)
