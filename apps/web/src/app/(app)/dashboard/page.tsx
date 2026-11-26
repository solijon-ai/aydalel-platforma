"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Lightbulb, Minus } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { request } from "@/api/client";
import type { Bucket, DirectorData, Recommendation, TrendPoint } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Money, Num, Ratio } from "@/components/data/display";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  PageHeader,
  Tabs,
} from "@/components/ui/misc";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { AgingCards } from "@/features/AgingCards";
import { formatRecParams } from "@/features/recommendations";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { cmp, parseDec } from "@/lib/decimal";
import { formatDate } from "@/lib/format";
import { formatDelta, formatMoney, formatNumber, signOf } from "@/lib/money";
import { cn } from "@/lib/utils";

function belowOne(value: string | null | undefined): boolean {
  const d = parseDec(value);
  return d !== null && cmp(d, { units: 1n, scale: 0 }) < 0;
}

type Period = "today" | "week" | "month" | "quarter" | "year";
const TREND_DAYS: Record<Period, number> = {
  today: 14,
  week: 14,
  month: 30,
  quarter: 90,
  year: 365,
};

function Delta({ value }: { value: string | null | undefined }) {
  const { lang, t } = useI18n();
  const text = formatDelta(value, lang);
  const sign = signOf(value);
  if (text === null)
    return <span className="text-xs text-muted-foreground">{t("dashboard.noCompare")}</span>;
  const Icon = sign === 1 ? ArrowUpRight : sign === -1 ? ArrowDownRight : Minus;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-medium",
        sign === 1 && "text-success",
        sign === -1 && "text-destructive",
      )}
      title={t("dashboard.vsPrevious")}
    >
      <Icon className="size-3" aria-hidden />
      {text}
    </span>
  );
}

function Kpi({
  label,
  value,
  delta,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  delta?: string | null;
  hint?: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        <div className="flex flex-wrap items-center gap-2">
          {delta !== undefined ? <Delta value={delta} /> : null}
          {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
        </div>
      </CardContent>
    </Card>
  );
}

function TrendChart({ days }: { days: number }) {
  const { t, lang } = useI18n();
  const trend = useQuery({
    queryKey: ["analytics", "trend", days],
    queryFn: () => request<TrendPoint[]>("GET", "/analytics/trend", { query: { days } }),
  });
  const data = React.useMemo(
    () =>
      (trend.data ?? []).map((p) => ({
        day: p.day,
        // Faqat grafik uchun songa o'giriladi (hisob-kitob emas).
        revenue: Number(p.revenue),
        cash: Number(p.cash),
        leads: p.leads,
        won: p.won,
      })),
    [trend.data],
  );
  if (trend.isPending) return <Skeleton className="h-64 w-full" />;
  if (trend.isError) return <ErrorState error={trend.error} />;
  if (data.length === 0) return <EmptyState title={t("dashboard.noTrend")} />;
  return (
    <div className="h-64 w-full" role="img" aria-label={t("dashboard.trend")}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
          <XAxis
            dataKey="day"
            tickFormatter={(d: string) => formatDate(d, lang).slice(0, 5)}
            fontSize={11}
            tick={{ fill: "var(--color-muted-foreground)" }}
            stroke="var(--color-border)"
          />
          <YAxis
            yAxisId="money"
            fontSize={11}
            width={60}
            tick={{ fill: "var(--color-muted-foreground)" }}
            stroke="var(--color-border)"
            tickFormatter={(v: number) => formatNumber(v, lang, 0)}
          />
          <YAxis
            yAxisId="count"
            orientation="right"
            fontSize={11}
            width={30}
            tick={{ fill: "var(--color-muted-foreground)" }}
            stroke="var(--color-border)"
            allowDecimals={false}
          />
          <Tooltip
            contentStyle={{
              background: "var(--color-card)",
              border: "1px solid var(--color-border)",
              borderRadius: 8,
              color: "var(--color-foreground)",
              fontSize: 12,
            }}
            labelStyle={{ color: "var(--color-muted-foreground)" }}
            cursor={{ fill: "var(--color-muted)", opacity: 0.4 }}
            formatter={(value, name) =>
              name === t("dashboard.revenue") || name === t("dashboard.cashIn")
                ? formatNumber(value as number, lang, 2)
                : String(value)
            }
            labelFormatter={(d) => formatDate(String(d), lang)}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {/* Kunlik summalar — ustun (kunlar orasida "silliq" oraliq qiymat yo'q). */}
          <Bar
            yAxisId="money"
            dataKey="revenue"
            name={t("dashboard.revenue")}
            fill="var(--color-primary)"
            maxBarSize={14}
          />
          <Bar
            yAxisId="money"
            dataKey="cash"
            name={t("dashboard.cashIn")}
            fill="var(--color-success)"
            maxBarSize={14}
          />
          <Line
            yAxisId="count"
            type="linear"
            dataKey="leads"
            name={t("dashboard.leads")}
            stroke="var(--color-warning)"
            dot={false}
          />
          <Line
            yAxisId="count"
            type="linear"
            dataKey="won"
            name={t("dashboard.won")}
            stroke="var(--color-destructive)"
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function BucketCells({
  row,
  currency,
  margin,
}: {
  row: Bucket;
  currency: string;
  margin: boolean;
}) {
  return (
    <>
      <TD className="text-right tabular-nums">{row.leads}</TD>
      <TD className="text-right tabular-nums">{row.won}</TD>
      <TD className="text-right">
        <Ratio value={row.conversion} />
      </TD>
      <TD className="text-right">
        <Money value={row.revenue} currency={currency} />
      </TD>
      {margin ? (
        <TD className="text-right">
          <Money value={row.profit} currency={currency} />
        </TD>
      ) : null}
    </>
  );
}

function RecommendationItem({ rec, currency }: { rec: Recommendation; currency: string }) {
  const { tx, te, lang, t } = useI18n();
  const params = formatRecParams(rec, lang, currency, (v) => te("lostCategory", v));
  const tone =
    rec.severity === "high" ? "danger" : rec.severity === "medium" ? "warning" : "default";
  return (
    <li className="flex gap-3 border-b px-4 py-3 last:border-0">
      <Lightbulb
        className={cn(
          "mt-0.5 size-4 shrink-0",
          rec.severity === "high" ? "text-destructive" : "text-warning",
        )}
        aria-hidden
      />
      <div className="flex flex-col gap-1 text-sm">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {tx(`rec.${rec.code}.what`, params, rec.code)}
          <Badge tone={tone}>{te("severity", rec.severity)}</Badge>
        </p>
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">{t("dashboard.why")}: </span>
          {tx(`rec.${rec.code}.why`, params, "")}
        </p>
        <p>
          <span className="font-medium">{t("dashboard.todo")}: </span>
          {tx(`rec.${rec.code}.action`, params, "")}
        </p>
      </div>
    </li>
  );
}

export default function DashboardPage() {
  const { t, te, lang } = useI18n();
  const { canViewMargin, hasModule, can } = useAuth();
  const [period, setPeriod] = React.useState<Period>("month");
  const query = useQuery({
    queryKey: ["analytics", "director", period],
    queryFn: () => request<DirectorData>("GET", "/analytics/director", { query: { period } }),
  });

  const periods: { value: Period; label: string }[] = (
    ["today", "week", "month", "quarter", "year"] as const
  ).map((p) => ({ value: p, label: t(`dashboard.period.${p}` as MessageKey) }));

  const d = query.data;
  const cur = d?.currency ?? "";
  const margin = canViewMargin && d?.totals.profit !== undefined;
  const sourceMargin = margin && (d?.by_source ?? []).some((s) => s.profit !== undefined);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("nav.dashboard")}
        description={
          d
            ? `${formatDate(d.period.start, lang)} — ${formatDate(lastDay(d.period.end), lang)}`
            : undefined
        }
        actions={<Tabs value={period} onChange={setPeriod} items={periods} />}
      />
      {query.isPending ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : d ? (
        <>
          {d.fx_missing.length > 0 ? (
            <p
              className="flex items-center gap-2 rounded-md bg-warning/15 px-3 py-2 text-sm"
              role="status"
            >
              <AlertTriangle className="size-4" aria-hidden />
              {t("dashboard.fxMissing", { currencies: d.fx_missing.join(", ") })}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            <Kpi label={t("dashboard.leads")} value={d.totals.leads} delta={d.compare.leads} />
            <Kpi
              label={t("dashboard.won")}
              value={d.totals.won}
              delta={d.compare.won}
              hint={
                <>
                  {t("dashboard.conversion")}: <Ratio value={d.totals.conversion} />
                </>
              }
            />
            <Kpi
              label={t("dashboard.revenue")}
              value={<Money value={d.totals.revenue} currency={cur} />}
              delta={d.compare.revenue}
            />
            <Kpi
              label={t("dashboard.cashIn")}
              value={<Money value={d.cash_in} currency={cur} />}
              delta={d.compare.cash_in}
            />
            {margin ? (
              <Kpi
                label={t("dashboard.profit")}
                value={<Money value={d.totals.profit} currency={cur} />}
                delta={d.compare.profit}
                hint={
                  <>
                    {t("dashboard.margin")}: <Ratio value={d.totals.margin} />
                  </>
                }
              />
            ) : null}
            {d.net_profit !== undefined ? (
              <Kpi
                label={t("dashboard.netProfit")}
                value={<Money value={d.net_profit} currency={cur} />}
              />
            ) : null}
            <Kpi
              label={t("dashboard.avgDeal")}
              value={<Money value={d.totals.avg_deal} currency={cur} />}
            />
            <Kpi
              label={t("dashboard.adSpend")}
              value={<Money value={d.ad_spend} currency={cur} />}
              hint={
                <>
                  {t("dashboard.cac")}: {formatMoney(d.cac, cur, lang)}
                </>
              }
            />
            <Kpi
              label={t("dashboard.expenses")}
              value={<Money value={d.expenses} currency={cur} />}
            />
            <Kpi label={t("dashboard.newCustomers")} value={d.new_customers} />
            <Kpi
              label={t("dashboard.openPipeline")}
              value={<Money value={d.open_pipeline.amount} currency={cur} />}
              hint={t("dashboard.dealsCount", { count: d.open_pipeline.count })}
            />
            <Kpi
              label={t("dashboard.firstResponse")}
              value={
                d.avg_first_response_seconds !== null
                  ? t("dashboard.minutes", { n: Math.round(d.avg_first_response_seconds / 60) })
                  : "—"
              }
              hint={
                d.avg_speed_to_lead_minutes !== null ? (
                  <>
                    {t("dashboard.speedToLead")}:{" "}
                    {t("dashboard.minutes", { n: d.avg_speed_to_lead_minutes })}
                  </>
                ) : null
              }
            />
          </div>

          <div className="grid items-start gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle>{t("dashboard.trend")}</CardTitle>
              </CardHeader>
              <CardContent>
                <TrendChart days={TREND_DAYS[period]} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t("dashboard.recommendations")}</CardTitle>
              </CardHeader>
              {d.recommendations.length === 0 ? (
                <EmptyState title={t("dashboard.noRecommendations")} />
              ) : (
                <ul>
                  {d.recommendations.map((rec, i) => (
                    <RecommendationItem key={`${rec.code}-${i}`} rec={rec} currency={cur} />
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t("dashboard.sources")}</CardTitle>
            </CardHeader>
            {d.by_source.length === 0 ? (
              <EmptyState />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>{t("dashboard.source")}</TH>
                    <TH className="text-right">{t("dashboard.leads")}</TH>
                    <TH className="text-right">{t("dashboard.won")}</TH>
                    <TH className="text-right">{t("dashboard.conversion")}</TH>
                    <TH className="text-right">{t("dashboard.revenue")}</TH>
                    {sourceMargin ? <TH className="text-right">{t("dashboard.profit")}</TH> : null}
                    <TH className="text-right">{t("dashboard.spend")}</TH>
                    <TH className="text-right">{t("dashboard.cpl")}</TH>
                    {sourceMargin ? <TH className="text-right">{t("dashboard.roas")}</TH> : null}
                  </tr>
                </THead>
                <TBody>
                  {d.by_source.map((s) => (
                    <TR key={s.source_id ?? "none"}>
                      <TD>
                        <span className="font-medium">
                          {s.name || te("sourceChannel", "unknown")}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {te("sourceChannel", s.channel)}
                        </span>
                      </TD>
                      <BucketCells row={s} currency={cur} margin={Boolean(sourceMargin)} />
                      <TD className="text-right">
                        <Money value={s.spend} currency={cur} />
                      </TD>
                      <TD className="text-right">
                        <Money value={s.cpl} currency={cur} />
                      </TD>
                      {sourceMargin ? (
                        <TD
                          className={cn(
                            "text-right font-medium",
                            belowOne(s.roas) && "text-destructive",
                          )}
                        >
                          {s.roas ? <Num value={s.roas} /> : "—"}
                        </TD>
                      ) : null}
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>

          <div className="grid items-start gap-4 2xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t("dashboard.managers")}</CardTitle>
              </CardHeader>
              {d.by_owner.length === 0 ? (
                <EmptyState />
              ) : (
                <Table>
                  <THead>
                    <tr>
                      <TH>{t("dashboard.manager")}</TH>
                      <TH className="text-right">{t("dashboard.leads")}</TH>
                      <TH className="text-right">{t("dashboard.won")}</TH>
                      <TH className="text-right">{t("dashboard.conversion")}</TH>
                      <TH className="text-right">{t("dashboard.revenue")}</TH>
                      {margin ? <TH className="text-right">{t("dashboard.profit")}</TH> : null}
                    </tr>
                  </THead>
                  <TBody>
                    {d.by_owner.map((o) => (
                      <TR key={o.owner_id ?? "none"}>
                        <TD className="font-medium">{o.name ?? "—"}</TD>
                        <BucketCells row={o} currency={cur} margin={Boolean(margin)} />
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t("dashboard.debts")}</CardTitle>
                {hasModule("credit") && can("credit.read") ? (
                  <Link href="/money/debts" className="text-sm text-primary hover:underline">
                    {t("common.viewAll")}
                  </Link>
                ) : null}
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <AgingCards aging={d.debts.aging} currency={cur} />
                {d.debts.top.length > 0 ? (
                  <ul className="divide-y text-sm">
                    {d.debts.top.slice(0, 5).map((row) => (
                      <li
                        key={row.contact_id}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <Link
                          href={`/contacts/${row.contact_id}`}
                          className="truncate text-primary hover:underline"
                        >
                          {row.name}
                        </Link>
                        <span className="whitespace-nowrap text-right">
                          {row.days > 0 ? (
                            <>
                              <Money
                                value={row.overdue}
                                currency={cur}
                                className="font-medium text-destructive"
                              />
                              <span className="block text-xs text-muted-foreground">
                                {t("dashboard.daysOverdue", { n: row.days })}
                              </span>
                            </>
                          ) : (
                            <>
                              <Money
                                value={row.outstanding}
                                currency={cur}
                                className="font-medium"
                              />
                              <span className="block text-xs text-muted-foreground">
                                {t("dashboard.notDueYet")}
                              </span>
                            </>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** API davr oxirini ochiq chegara sifatida beradi (keyingi kun 00:00) — oxirgi kun ko'rsatiladi. */
function lastDay(endIso: string): string {
  return new Date(new Date(endIso).getTime() - 1).toISOString();
}
