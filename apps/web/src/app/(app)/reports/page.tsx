"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Banknote,
  BriefcaseBusiness,
  Clock,
  Filter,
  Globe2,
  Megaphone,
  PiggyBank,
  ThumbsDown,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import { api, unwrap } from "@/api/client";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Money, Ratio } from "@/components/data/display";
import { MemberName } from "@/components/data/refs";
import { Alert } from "@/components/ui/alert";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Card, CardContent, CardHeader, Tabs, useDocumentTitle } from "@/components/ui/misc";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import {
  belowOne,
  compact,
  HeroKpi,
  MiniStat,
  Reveal,
  SectionTitle,
} from "@/features/analyticsKit";
import { CountMoney } from "@/features/directorVisuals";
import { AdvicePanel } from "@/features/advice";
import { DateRangePicker, type DateRangeValue, useDateRange } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";
import { todayIso } from "@/lib/format";
import { formatMoney, formatNumber, formatRatio } from "@/lib/money";
import { cn } from "@/lib/utils";

type Bucket = S["BucketOut"];
type Metric = "revenue" | "leads" | "conversion" | "spend";

const PALETTE = ["var(--color-chart-1)", "var(--color-chart-2)", "var(--color-chart-4)"];

/** Tezkor davrlar: oxirgi 7 / 30 / 90 kun va shu oy. */
function Presets({
  value,
  onChange,
}: {
  value: DateRangeValue;
  onChange: (v: DateRangeValue) => void;
}) {
  const { t } = useI18n();
  const { me } = useAuth();
  const tz = me?.tenant.timezone;
  const today = todayIso(tz);
  const options = [
    { key: "7", label: t("reports.last7"), range: { start: todayIso(tz, -6), end: today } },
    { key: "30", label: t("reports.last30"), range: { start: todayIso(tz, -29), end: today } },
    { key: "90", label: t("reports.last90"), range: { start: todayIso(tz, -89), end: today } },
    {
      key: "month",
      label: t("reports.thisMonth"),
      range: { start: `${today.slice(0, 8)}01`, end: today },
    },
  ];
  const active =
    options.find((o) => o.range.start === value.start && o.range.end === value.end)?.key ?? "";
  return (
    <Tabs
      value={active}
      onChange={(key) => {
        const o = options.find((x) => x.key === key);
        if (o) onChange(o.range);
      }}
      items={options.map((o) => ({ value: o.key, label: o.label }))}
    />
  );
}

// ─── Voronka: so'rovdan bitimgacha ────────────────────────────────────────────────────────────

function FunnelCard({ totals, speed }: { totals: Bucket; speed: number | null | undefined }) {
  const { t, lang } = useI18n();
  const open = Math.max(0, totals.leads - totals.won - totals.lost);
  const parts = [
    { key: "won", label: t("reports.funnelWon"), value: totals.won, color: "var(--color-chart-2)" },
    { key: "open", label: t("reports.funnelOpen"), value: open, color: "var(--color-chart-1)" },
    {
      key: "lost",
      label: t("reports.funnelLost"),
      value: totals.lost,
      color: "var(--color-chart-5)",
    },
  ];
  const total = Math.max(1, totals.leads);
  const slow = speed !== null && speed !== undefined && speed > 15;
  return (
    <Card className="h-full">
      <CardHeader>
        <SectionTitle title={t("reports.funnel")} help={t("reports.help.funnel")} icon={Filter} />
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="font-display text-3xl font-bold tabular-nums">
              {formatNumber(totals.leads, lang, 0)}
            </p>
            <p className="text-sm text-muted-foreground">{t("reports.leadsCame")}</p>
          </div>
          <div className="text-right">
            <p className="font-display text-3xl font-bold tabular-nums text-success">
              {formatRatio(totals.conversion, lang)}
            </p>
            <p className="text-sm text-muted-foreground">{t("dashboard.conversion")}</p>
          </div>
        </div>
        {/* Bitta chiziq: so'rovlar qanday taqsimlangani */}
        <div
          className="flex h-3 overflow-hidden rounded-full bg-muted"
          role="img"
          aria-label={t("reports.funnel")}
        >
          {parts.map((p) =>
            p.value > 0 ? (
              <div
                key={p.key}
                className="h-full transition-[width] duration-700 first:rounded-l-full last:rounded-r-full"
                style={{ width: `${(p.value / total) * 100}%`, background: p.color }}
                title={`${p.label}: ${p.value}`}
              />
            ) : null,
          )}
        </div>
        <ul className="grid grid-cols-3 gap-2">
          {parts.map((p) => (
            <li key={p.key} className="rounded-lg border px-3 py-2">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span aria-hidden className="size-2 rounded-full" style={{ background: p.color }} />
                {p.label}
              </span>
              <span className="block text-lg font-semibold tabular-nums">{p.value}</span>
              <span className="text-xs text-muted-foreground">
                {formatRatio(String(p.value / total), lang)}
              </span>
            </li>
          ))}
        </ul>
        <div
          className={cn(
            "flex items-center gap-3 rounded-lg px-3 py-2 text-sm",
            slow ? "bg-warning/10" : "bg-muted/60",
          )}
        >
          <Clock
            className={cn(
              "size-4",
              slow ? "text-[oklch(0.55_0.13_75)] dark:text-warning" : "text-muted-foreground",
            )}
            aria-hidden
          />
          <span className="flex-1">
            {t("dashboard.speedToLead")}:{" "}
            <span className="font-semibold">
              {speed === null || speed === undefined ? "—" : t("dashboard.minutes", { n: speed })}
            </span>
          </span>
          <span className="text-xs text-muted-foreground">{t("reports.speedTarget")}</span>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Nega yo'qotdik: sabablar ─────────────────────────────────────────────────────────────────

function LostReasonsCard({ data }: { data: Record<string, number> }) {
  const { t, te } = useI18n();
  const rows = Object.entries(data)
    .map(([key, value]) => ({ key, name: te("lostCategory", key), value }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
  const config = {
    value: { label: t("reports.lostDeals"), color: "var(--color-chart-5)" },
  } satisfies ChartConfig;
  return (
    <Card className="h-full">
      <CardHeader>
        <SectionTitle
          title={t("reports.lostWhy")}
          help={t("reports.help.lost")}
          icon={ThumbsDown}
        />
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyState title={t("reports.noLost")} />
        ) : (
          <ChartContainer config={config} className="h-[220px]" label={t("reports.lostWhy")}>
            <BarChart
              data={rows}
              layout="vertical"
              margin={{ top: 0, right: 28, bottom: 0, left: 0 }}
            >
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={130} />
              <ChartTooltip
                cursor={{ fill: "var(--color-muted)", opacity: 0.5 }}
                content={<ChartTooltipContent />}
              />
              <Bar
                dataKey="value"
                fill="var(--color-value)"
                radius={[0, 6, 6, 0]}
                maxBarSize={22}
                animationDuration={900}
              >
                <LabelList
                  dataKey="value"
                  position="right"
                  className="fill-foreground"
                  fontSize={12}
                />
              </Bar>
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Kanallar: grafik (ko'rsatkich tanlanadi) + jadval ────────────────────────────────────────

function ChannelsCard({
  rows,
  currency,
  margin,
  showAds,
}: {
  rows: S["SourceBucketOut"][];
  currency: string;
  margin: boolean;
  showAds: boolean;
}) {
  const { t, te, lang } = useI18n();
  const [metric, setMetric] = React.useState<Metric>("revenue");
  const metrics: { value: Metric; label: string }[] = [
    { value: "revenue", label: t("dashboard.revenue") },
    { value: "leads", label: t("dashboard.leads") },
    { value: "conversion", label: t("dashboard.conversion") },
    ...(showAds ? [{ value: "spend" as const, label: t("dashboard.spend") }] : []),
  ];
  const value = (s: S["SourceBucketOut"]) =>
    metric === "leads"
      ? s.leads
      : metric === "conversion"
        ? Number(s.conversion ?? 0) * 100
        : Number(s[metric]);
  const data = rows
    .map((s) => ({ name: s.name || te("sourceChannel", "unknown"), value: value(s) }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
  const fmt = (v: number) =>
    metric === "leads"
      ? String(v)
      : metric === "conversion"
        ? `${formatNumber(v, lang, 1)}%`
        : formatMoney(String(v), currency, lang);
  const maxRevenue = Math.max(1, ...rows.map((s) => Number(s.revenue)));
  const config = {
    value: {
      label: metrics.find((m) => m.value === metric)?.label ?? "",
      color: "var(--color-chart-1)",
    },
  } satisfies ChartConfig;
  return (
    <Card>
      <CardHeader>
        <SectionTitle
          title={t("dashboard.sourcesTitle")}
          help={t("dashboard.help.sources")}
          icon={Megaphone}
        />
        <Tabs value={metric} onChange={setMetric} items={metrics} />
      </CardHeader>
      {rows.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          <CardContent>
            {data.length === 0 ? (
              <EmptyState title={t("reports.noValues")} />
            ) : (
              <ChartContainer
                config={config}
                className="h-[240px]"
                label={t("dashboard.sourcesTitle")}
              >
                <BarChart data={data} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="name"
                    tickLine={false}
                    axisLine={false}
                    interval={0}
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tickFormatter={(v: number) =>
                      metric === "conversion" ? `${v}%` : compact(v, lang)
                    }
                  />
                  <ChartTooltip
                    cursor={{ fill: "var(--color-muted)", opacity: 0.5 }}
                    content={<ChartTooltipContent valueFormatter={fmt} />}
                  />
                  <Bar
                    key={metric}
                    dataKey="value"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={44}
                    animationDuration={800}
                  >
                    {data.map((_, i) => (
                      <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
          <div className="overflow-x-auto border-t">
            <Table>
              <THead>
                <tr>
                  <TH>{t("dashboard.source")}</TH>
                  <TH className="text-right">{t("dashboard.leads")}</TH>
                  <TH className="text-right">{t("dashboard.won")}</TH>
                  <TH className="text-right">{t("dashboard.conversion")}</TH>
                  <TH className="min-w-44">{t("dashboard.revenue")}</TH>
                  {margin ? <TH className="text-right">{t("dashboard.profit")}</TH> : null}
                  {showAds ? <TH className="text-right">{t("dashboard.spend")}</TH> : null}
                  {showAds ? <TH className="text-right">{t("dashboard.cpl")}</TH> : null}
                  {showAds && margin ? <TH className="text-right">{t("dashboard.roas")}</TH> : null}
                </tr>
              </THead>
              <TBody>
                {[...rows]
                  .sort((a, b) => Number(b.revenue) - Number(a.revenue) || b.leads - a.leads)
                  .map((s) => (
                    <TR key={s.source_id ?? "none"}>
                      <TD>
                        <span className="font-medium">
                          {s.name || te("sourceChannel", "unknown")}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {te("sourceChannel", s.channel)}
                        </span>
                      </TD>
                      <TD className="text-right tabular-nums">{s.leads}</TD>
                      <TD className="text-right tabular-nums">{s.won}</TD>
                      <TD className="text-right">
                        <Ratio value={s.conversion} />
                      </TD>
                      <TD>
                        <ShareCell value={Number(s.revenue) / maxRevenue}>
                          <Money value={s.revenue} currency={currency} />
                        </ShareCell>
                      </TD>
                      {margin ? (
                        <TD className="text-right">
                          <Money value={s.profit} currency={currency} />
                        </TD>
                      ) : null}
                      {showAds ? (
                        <TD className="text-right">
                          <Money value={s.spend} currency={currency} />
                        </TD>
                      ) : null}
                      {showAds ? (
                        <TD className="text-right">
                          <Money value={s.cpl} currency={currency} />
                        </TD>
                      ) : null}
                      {showAds && margin ? (
                        <TD className="text-right">
                          <RoasBadge value={s.roas} />
                        </TD>
                      ) : null}
                    </TR>
                  ))}
              </TBody>
            </Table>
          </div>
        </>
      )}
    </Card>
  );
}

/** Jadval katagidagi summa + ulush chizig'i (eng kattasiga nisbatan). */
function ShareCell({ value, children }: { value: number; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-right tabular-nums">{children}</span>
      <span className="h-1 overflow-hidden rounded-full bg-muted">
        <span
          className="block h-full rounded-full bg-[var(--color-chart-1)] transition-[width] duration-700"
          style={{ width: `${Math.max(value > 0 ? 3 : 0, value * 100)}%` }}
        />
      </span>
    </div>
  );
}

function RoasBadge({ value }: { value: string | null | undefined }) {
  const { lang } = useI18n();
  if (value === null || value === undefined) return <>—</>;
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
        belowOne(value) ? "bg-destructive/10 text-destructive" : "bg-success/12 text-success",
      )}
    >
      {formatNumber(value, lang, 2)}
    </span>
  );
}

// ─── Menejerlar ───────────────────────────────────────────────────────────────────────────────

function ManagersCard({
  rows,
  currency,
  margin,
}: {
  rows: S["DirectorOwnerOut"][] | S["OwnerBucketOut"][];
  currency: string;
  margin: boolean;
}) {
  const { t, lang } = useI18n();
  const sorted = [...rows].sort((a, b) => Number(b.revenue) - Number(a.revenue));
  const max = Math.max(1, ...sorted.map((r) => Number(r.revenue)));
  return (
    <Card className="h-full">
      <CardHeader>
        <SectionTitle
          title={t("dashboard.managers")}
          help={t("dashboard.help.managers")}
          icon={Users}
        />
      </CardHeader>
      {sorted.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <THead>
              <tr>
                <TH>{t("dashboard.manager")}</TH>
                <TH className="text-right">{t("dashboard.leads")}</TH>
                <TH className="text-right">{t("dashboard.won")}</TH>
                <TH className="text-right">{t("dashboard.conversion")}</TH>
                <TH className="min-w-40">{t("dashboard.revenue")}</TH>
                {margin ? <TH className="text-right">{t("dashboard.profit")}</TH> : null}
              </tr>
            </THead>
            <TBody>
              {sorted.map((o, i) => (
                <TR key={o.owner_id ?? "none"}>
                  <TD className="whitespace-nowrap">
                    <span className="flex items-center gap-2 font-medium">
                      <span
                        className={cn(
                          "grid size-6 place-items-center rounded-full text-[11px] font-semibold",
                          i === 0
                            ? "bg-[oklch(0.85_0.12_85)] text-[oklch(0.35_0.08_70)]"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {i + 1}
                      </span>
                      <MemberName id={o.owner_id} />
                    </span>
                  </TD>
                  <TD className="text-right tabular-nums">{o.leads}</TD>
                  <TD className="text-right tabular-nums">{o.won}</TD>
                  <TD className="text-right">{formatRatio(o.conversion, lang)}</TD>
                  <TD>
                    <ShareCell value={Number(o.revenue) / max}>
                      <Money value={o.revenue} currency={currency} />
                    </ShareCell>
                  </TD>
                  {margin ? (
                    <TD className="text-right">
                      <Money value={o.profit} currency={currency} />
                    </TD>
                  ) : null}
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </Card>
  );
}

// ─── Bozorlar (ichki / eksport) ───────────────────────────────────────────────────────────────

function MarketsCard({ rows, currency }: { rows: S["MarketBucketOut"][]; currency: string }) {
  const { t, te, lang } = useI18n();
  const data = rows
    .map((m, i) => ({
      key: m.market,
      name: te("market", m.market),
      value: Number(m.revenue),
      leads: m.leads,
      color: PALETTE[i % PALETTE.length],
    }))
    .filter((m) => m.value > 0 || m.leads > 0);
  const total = data.reduce((s, d) => s + d.value, 0);
  const config = Object.fromEntries(
    data.map((d) => [d.key, { label: d.name, color: d.color }]),
  ) as ChartConfig;
  return (
    <Card className="h-full">
      <CardHeader>
        <SectionTitle
          title={t("page.reports.markets")}
          help={t("reports.help.markets")}
          icon={Globe2}
        />
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <div className="relative size-40 shrink-0">
              <ChartContainer
                config={config}
                className="size-full"
                label={t("page.reports.markets")}
              >
                <PieChart>
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        valueFormatter={(v) => formatMoney(String(v), currency, lang)}
                      />
                    }
                  />
                  <Pie
                    data={data.filter((d) => d.value > 0)}
                    dataKey="value"
                    nameKey="key"
                    innerRadius={48}
                    outerRadius={72}
                    paddingAngle={2}
                    strokeWidth={3}
                    stroke="var(--color-card)"
                    animationDuration={900}
                  >
                    {data
                      .filter((d) => d.value > 0)
                      .map((d) => (
                        <Cell key={d.key} fill={d.color} />
                      ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="text-[11px] text-muted-foreground">{t("dashboard.revenue")}</p>
                  <p className="text-sm font-semibold tabular-nums">{compact(total, lang)}</p>
                </div>
              </div>
            </div>
            <ul className="flex w-full flex-col gap-2 text-sm sm:max-w-md">
              {data.map((d) => (
                <li key={d.key} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className="size-2.5 rounded-[3px]"
                      style={{ background: d.color }}
                    />
                    {d.name}
                  </span>
                  <span className="text-right">
                    <Money value={String(d.value)} currency={currency} className="font-medium" />
                    <span className="block text-xs text-muted-foreground">
                      {t("reports.marketLine", {
                        leads: d.leads,
                        share: formatRatio(String(total ? d.value / total : 0), lang),
                      })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Sahifa ──────────────────────────────────────────────────────────────────────────────────

/**
 * Ixtiyoriy davr bo'yicha chuqur tahlil: voronka, yo'qotish sabablari, kanallar va reklama
 * (CPL, ROAS), menejerlar, bozorlar. Direktor ekranidan farqi — `analytics.read` yetarli
 * (savdo rahbari, marketolog, buxgalter); foyda va ROAS faqat `finance.view_margin` bilan keladi.
 */
export default function ReportsPage() {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const [range, setRange] = useDateRange(30);
  const money = (v: string, c: string) => formatMoney(v, c, lang);
  const report = useQuery({
    queryKey: ["analytics", "report", range],
    queryFn: () => unwrap(api.GET("/api/v1/analytics/report", { params: { query: range } })),
    placeholderData: (previous) => previous,
  });
  useDocumentTitle(t("nav.reports"));
  const d = report.data;
  const cur = d?.currency ?? "";
  const margin = Boolean(d && d.totals.profit !== undefined && d.totals.profit !== null);
  const showAds = can("ads.read") || can("analytics.director");
  // Sotuvdan qancha pul kassaga tushgani (0..1; faqat ko'rsatish uchun)
  const revenueNum = Number(d?.totals.revenue ?? 0);
  const collected = revenueNum > 0 ? Math.min(1, Number(d?.cash_in ?? 0) / revenueNum) : 0;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{t("nav.reports")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("reports.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Presets value={range} onChange={setRange} />
          <DateRangePicker value={range} onChange={setRange} />
        </div>
      </header>

      {report.isPending ? (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-32 rounded-xl" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-72 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </div>
      ) : report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : d ? (
        <div
          className={cn(
            "flex flex-col gap-6 transition-opacity",
            report.isFetching && "opacity-60",
          )}
        >
          {d.fx_missing.length > 0 ? (
            <Alert variant="warning">
              {t("dashboard.fxMissing", { currencies: d.fx_missing.join(", ") })}
            </Alert>
          ) : null}

          <AdvicePanel screen="reports" query={{ ...range }} />

          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Reveal className="h-full" i={0}>
              <HeroKpi
                icon={Wallet}
                tone="chart-1"
                label={t("dashboard.revenue")}
                help={t("dashboard.help.revenue")}
                value={<CountMoney value={d.totals.revenue} currency={cur} format={money} />}
                footer={
                  <>
                    {t("dashboard.avgDeal")}:{" "}
                    <span className="font-medium text-foreground">
                      <Money value={d.totals.avg_deal} currency={cur} />
                    </span>
                  </>
                }
              />
            </Reveal>
            <Reveal className="h-full" i={1}>
              <HeroKpi
                icon={Banknote}
                tone="chart-2"
                label={t("dashboard.cashIn")}
                help={t("dashboard.help.cash")}
                value={<CountMoney value={d.cash_in} currency={cur} format={money} />}
                progress={collected}
                footer={
                  <>
                    {t("dashboard.hero.collected")}:{" "}
                    <span className="font-medium text-foreground">
                      {formatRatio(String(collected), lang, 0)}
                    </span>
                  </>
                }
              />
            </Reveal>
            <Reveal className="h-full" i={2}>
              {margin ? (
                <HeroKpi
                  icon={PiggyBank}
                  tone="chart-4"
                  label={t("dashboard.profit")}
                  help={t("dashboard.help.profit")}
                  value={<CountMoney value={d.totals.profit} currency={cur} format={money} />}
                  progress={d.totals.margin == null ? null : Number(d.totals.margin)}
                  footer={
                    <>
                      {t("dashboard.margin")}:{" "}
                      <span className="font-medium text-foreground">
                        <Ratio value={d.totals.margin} />
                      </span>
                    </>
                  }
                />
              ) : (
                <HeroKpi
                  icon={BriefcaseBusiness}
                  tone="chart-4"
                  label={t("dashboard.won")}
                  help={t("dashboard.help.won")}
                  value={d.totals.won}
                />
              )}
            </Reveal>
            <Reveal className="h-full" i={3}>
              <HeroKpi
                icon={Megaphone}
                tone="chart-3"
                label={t("dashboard.adSpend")}
                help={t("dashboard.help.adSpend")}
                value={<CountMoney value={d.ad_spend} currency={cur} format={money} />}
                footer={
                  <>
                    {t("dashboard.cac")}:{" "}
                    <span className="font-medium text-foreground">
                      <Money value={d.cac} currency={cur} />
                    </span>
                  </>
                }
              />
            </Reveal>
          </section>

          <div className="grid items-stretch gap-4 lg:grid-cols-2">
            <Reveal i={4}>
              <FunnelCard totals={d.totals} speed={d.avg_speed_to_lead_minutes} />
            </Reveal>
            <Reveal i={5}>
              <LostReasonsCard data={d.lost_by_category} />
            </Reveal>
          </div>

          <Reveal i={6}>
            <ChannelsCard rows={d.by_source} currency={cur} margin={margin} showAds={showAds} />
          </Reveal>
          {showAds ? <AdvicePanel screen="campaigns" query={{ ...range }} /> : null}

          <div className="grid items-stretch gap-4 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Reveal i={7}>
              <ManagersCard rows={d.by_owner} currency={cur} margin={margin} />
            </Reveal>
            <Reveal i={8}>
              <MarketsCard rows={d.by_market} currency={cur} />
            </Reveal>
          </div>

          <Reveal i={9}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <MiniStat
                icon={UserPlus}
                label={t("dashboard.newCustomers")}
                help={t("reports.help.newCustomers")}
                value={d.new_customers}
              />
              <MiniStat
                icon={Banknote}
                label={t("reports.refunds")}
                help={t("reports.help.refunds")}
                value={<Money value={d.refunds} currency={cur} />}
              />
              <MiniStat
                icon={Wallet}
                label={t("dashboard.expenses")}
                help={t("dashboard.help.expenses")}
                value={<Money value={d.expenses} currency={cur} />}
              />
            </div>
          </Reveal>
        </div>
      ) : null}
    </div>
  );
}
