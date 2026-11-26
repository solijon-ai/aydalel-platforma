"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api, unwrap } from "@/api/client";
import { useResourceList } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";
import { DataTable } from "@/components/data/CrudPage";
import { Money } from "@/components/data/display";
import { CodeRefName } from "@/components/data/refs";
import { Card, CardHeader, CardTitle, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { AgingCards } from "@/features/AgingCards";
import { DateRangePicker, StatCard, useDateRange } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";
import { cmp, parseDec, sumStrings } from "@/lib/decimal";

const ZERO = { units: 0n, scale: 0 };
const RECENT = 8;

function isNegative(value: string | null | undefined): boolean {
  const dec = parseDec(value);
  return dec !== null && cmp(dec, ZERO) < 0;
}

function isPositive(value: string | null | undefined): boolean {
  const dec = parseDec(value);
  return dec !== null && cmp(dec, ZERO) > 0;
}

function SectionHeader({ title, href }: { title: string; href: string }) {
  const { t } = useI18n();
  return (
    <CardHeader className="flex flex-row items-center justify-between gap-2">
      <CardTitle>{title}</CardTitle>
      <Link href={href} className="text-sm text-primary hover:underline">
        {t("common.viewAll")}
      </Link>
    </CardHeader>
  );
}

/**
 * Buxgalterning bosh sahifasi: davr bo'yicha kirim, chiqim va sof pul oqimi, qarzlar holati,
 * oxirgi to'lov va xarajatlar. Foyda va marja bu yerda yo'q (ular `finance.view_margin` bilan).
 */
export default function CashflowPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const [range, setRange] = useDateRange(30);
  const report = useQuery({
    queryKey: ["analytics", "report", range],
    queryFn: () => unwrap(api.GET("/api/v1/analytics/report", { params: { query: range } })),
    placeholderData: (previous) => previous,
  });
  const showDebts = can("credit.read");
  const debts = useQuery({
    queryKey: ["debts"],
    queryFn: () => unwrap(api.GET("/api/v1/debts")),
    enabled: showDebts,
  });
  const payments = useResourceList(
    "payments",
    { received_at__gte: range.start, received_at__lte: range.end },
    { limit: RECENT },
  );
  const expenses = useResourceList(
    "expenses",
    { spent_on__gte: range.start, spent_on__lte: range.end },
    { limit: RECENT },
  );

  const d = report.data;
  const cur = d?.currency ?? "";
  const overdue = debts.data
    ? sumStrings(
        Object.entries(debts.data.aging)
          .filter(([bucket]) => bucket !== "current")
          .map(([, amount]) => amount),
      )
    : null;
  const negative = isNegative(d?.net_cash);
  const hasOverdue = isPositive(overdue);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("nav.cashflow")}
        description={t("page.cashflow.description")}
        actions={<DateRangePicker value={range} onChange={setRange} />}
      />
      {report.isPending ? (
        <Spinner />
      ) : report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : d ? (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
            <StatCard
              label={t("dashboard.cashIn")}
              value={<Money value={d.cash_in} currency={cur} />}
            />
            <StatCard
              label={t("page.cashflow.refunds")}
              value={<Money value={d.refunds} currency={cur} />}
            />
            <StatCard
              label={t("dashboard.expenses")}
              value={<Money value={d.expenses} currency={cur} />}
            />
            <StatCard
              label={t("dashboard.adSpend")}
              value={<Money value={d.ad_spend} currency={cur} />}
            />
            <StatCard
              label={t("page.cashflow.net")}
              value={<Money value={d.net_cash} currency={cur} />}
              hint={t("page.cashflow.netHint")}
              tone={negative ? "danger" : "success"}
            />
            {overdue !== null ? (
              <StatCard
                label={t("page.cashflow.overdue")}
                value={<Money value={overdue} currency={debts.data?.currency ?? cur} />}
                tone={hasOverdue ? "warning" : undefined}
              />
            ) : null}
          </div>
          {/* Raqam + tavsiya: nima bo'lyapti va nima qilish kerak */}
          <p
            className={
              negative || hasOverdue
                ? "rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm"
                : "rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
            }
          >
            {negative
              ? t("page.cashflow.adviceNegative")
              : hasOverdue
                ? t("page.cashflow.adviceOverdue")
                : t("page.cashflow.adviceOk")}
          </p>
          {d.fx_missing.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              {t("page.cashflow.fxMissing", { list: d.fx_missing.join(", ") })}
            </p>
          ) : null}
        </>
      ) : null}

      {showDebts && debts.data ? (
        <Card>
          <SectionHeader title={t("page.cashflow.debts")} href="/money/debts" />
          <div className="px-4 pb-4">
            <AgingCards aging={debts.data.aging} currency={debts.data.currency} />
          </div>
        </Card>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <SectionHeader title={t("page.cashflow.recentPayments")} href="/money/payments" />
          {payments.isPending ? (
            <Spinner />
          ) : payments.isError ? (
            <ErrorState error={payments.error} onRetry={() => void payments.refetch()} />
          ) : payments.items.length === 0 ? (
            <EmptyState />
          ) : (
            <DataTable
              rows={payments.items.slice(0, RECENT)}
              columns={[
                { key: "received_at", kind: "date" },
                { key: "direction", kind: "enum", enumGroup: "paymentDirection" },
                { key: "method", kind: "enum", enumGroup: "paymentMethod" },
                { key: "amount", kind: "money", currencyKey: "currency" },
                { key: "contact_id", kind: "ref", ref: "contacts" },
              ]}
            />
          )}
        </Card>
        <Card>
          <SectionHeader title={t("page.cashflow.recentExpenses")} href="/money/expenses" />
          {expenses.isPending ? (
            <Spinner />
          ) : expenses.isError ? (
            <ErrorState error={expenses.error} onRetry={() => void expenses.refetch()} />
          ) : expenses.items.length === 0 ? (
            <EmptyState />
          ) : (
            <DataTable
              rows={expenses.items.slice(0, RECENT)}
              columns={[
                { key: "spent_on", kind: "date" },
                {
                  key: "category_code",
                  render: (row) => (
                    <CodeRefName resource="expense-categories" code={row.category_code ?? null} />
                  ),
                },
                { key: "vendor" },
                { key: "amount", kind: "money", currencyKey: "currency" },
              ]}
            />
          )}
        </Card>
      </div>
    </div>
  );
}
