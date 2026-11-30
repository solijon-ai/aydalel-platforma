"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownLeft,
  CheckCircle2,
  Megaphone,
  Receipt,
  Undo2,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { api, unwrap } from "@/api/client";
import { useResourceList } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";
import { DataTable } from "@/components/data/CrudPage";
import { Money } from "@/components/data/display";
import { CodeRefName } from "@/components/data/refs";
import { Alert } from "@/components/ui/alert";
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
 * Sof pul oqimi: katta raqam va kirim/chiqim chizig'i (qancha kirdi, qayerga ketdi).
 * Chiziq ulushlari faqat ko'rsatish uchun; summalar aniq satr ko'rinishida.
 */
function NetHero({
  net,
  cashIn,
  outs,
  currency,
  negative,
}: {
  net: string | null | undefined;
  cashIn: string | null | undefined;
  outs: { key: string; label: string; value: string | null | undefined; color: string }[];
  currency: string;
  negative: boolean;
}) {
  const { t } = useI18n();
  const inNum = Math.max(0, Number(cashIn ?? 0));
  const outNums = outs.map((o) => Math.max(0, Number(o.value ?? 0)));
  const scale = Math.max(
    1,
    inNum,
    outNums.reduce((a, b) => a + b, 0),
  );
  return (
    <section className="relative animate-fade-up overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--color-ink-2)] via-[var(--color-ink)] to-[var(--color-ink-deep)] p-6 text-white shadow-xl sm:p-8">
      <div
        aria-hidden
        className="pointer-events-none absolute -left-16 -top-24 size-80 animate-drift rounded-full bg-[var(--color-tone-teal)]/30 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-28 right-0 size-80 animate-drift-slow rounded-full bg-[var(--color-brand)]/35 blur-3xl"
      />
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-white/70">
            <Wallet className="size-4" aria-hidden />
            {t("page.cashflow.net")}
          </p>
          <Money
            value={net}
            currency={currency}
            className={
              "mt-3 block whitespace-nowrap font-display text-4xl font-bold tabular-nums sm:text-5xl " +
              (negative ? "text-[oklch(0.8_0.14_20)]" : "text-[oklch(0.88_0.13_165)]")
            }
          />
          <p className="mt-2 text-sm text-white/60">{t("page.cashflow.netHint")}</p>
        </div>
        <div className="flex w-full max-w-xl flex-col gap-3">
          <div>
            <div className="mb-1.5 flex justify-between text-xs text-white/70">
              <span>{t("dashboard.cashIn")}</span>
              <Money value={cashIn} currency={currency} className="font-semibold text-white" />
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full animate-grow-x rounded-full bg-[var(--color-tone-teal)]"
                style={{ width: `${(inNum / scale) * 100}%` }}
              />
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-white/70">
              {outs.map((o) => (
                <span key={o.key} className="flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="size-2 rounded-full"
                    style={{ background: o.color }}
                  />
                  {o.label}
                </span>
              ))}
            </div>
            <div className="flex h-3 overflow-hidden rounded-full bg-white/10">
              {outs.map((o, i) => (
                <div
                  key={o.key}
                  className="h-full animate-grow-x"
                  style={{ width: `${((outNums[i] ?? 0) / scale) * 100}%`, background: o.color }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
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
          <NetHero
            net={d.net_cash}
            cashIn={d.cash_in}
            outs={[
              {
                key: "refunds",
                label: t("page.cashflow.refunds"),
                value: d.refunds,
                color: "var(--color-tone-amber)",
              },
              {
                key: "expenses",
                label: t("dashboard.expenses"),
                value: d.expenses,
                color: "var(--color-tone-rose)",
              },
              {
                key: "ads",
                label: t("dashboard.adSpend"),
                value: d.ad_spend,
                color: "var(--color-tone-violet)",
              },
            ]}
            currency={cur}
            negative={negative}
          />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
            <StatCard
              icon={ArrowDownLeft}
              accent="--color-tone-teal"
              label={t("dashboard.cashIn")}
              value={<Money value={d.cash_in} currency={cur} />}
            />
            <StatCard
              icon={Undo2}
              accent="--color-tone-amber"
              label={t("page.cashflow.refunds")}
              value={<Money value={d.refunds} currency={cur} />}
            />
            <StatCard
              icon={Receipt}
              accent="--color-tone-rose"
              label={t("dashboard.expenses")}
              value={<Money value={d.expenses} currency={cur} />}
            />
            <StatCard
              icon={Megaphone}
              accent="--color-tone-violet"
              label={t("dashboard.adSpend")}
              value={<Money value={d.ad_spend} currency={cur} />}
            />
            {overdue !== null ? (
              <StatCard
                icon={AlertTriangle}
                accent={hasOverdue ? "--color-destructive" : "--color-success"}
                label={t("page.cashflow.overdue")}
                value={<Money value={overdue} currency={debts.data?.currency ?? cur} />}
                tone={hasOverdue ? "warning" : undefined}
              />
            ) : null}
          </div>
          {/* Raqam + tavsiya: nima bo'lyapti va nima qilish kerak */}
          <Alert
            variant={negative ? "destructive" : hasOverdue ? "warning" : "success"}
            icon={negative || hasOverdue ? AlertTriangle : CheckCircle2}
          >
            {negative
              ? t("page.cashflow.adviceNegative")
              : hasOverdue
                ? t("page.cashflow.adviceOverdue")
                : t("page.cashflow.adviceOk")}
          </Alert>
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
