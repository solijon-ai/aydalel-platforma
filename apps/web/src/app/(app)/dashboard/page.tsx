"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BriefcaseBusiness,
  CircleCheck,
  Clock,
  Coins,
  Crown,
  HandCoins,
  Lightbulb,
  Megaphone,
  PiggyBank,
  Receipt,
  Sparkles,
  Stamp,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { request } from "@/api/client";
import type { DirectorData, Page, Recommendation, SourceRow, TrendPoint } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Money } from "@/components/data/display";
import { Alert } from "@/components/ui/alert";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { InfoTip } from "@/components/ui/info-tip";
import { useDocumentTitle } from "@/components/ui/misc";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { belowOne, compact, DeltaPill } from "@/features/analyticsKit";
import { DirectorGuide, GuideButton } from "@/features/directorGuide";
import {
  Avatar,
  ChannelMark,
  CountMoney,
  channelColor,
  Ring,
  Tile,
  TileHeader,
  useCountUp,
} from "@/features/directorVisuals";
import {
  conversionFactor,
  convertDirector,
  convertTrend,
  DISPLAY_CURRENCIES,
  latestRates,
} from "@/features/currencyView";
import { RadarTile } from "@/features/radarTile";
import { formatRecParams } from "@/features/recommendations";
import { useResourceAll } from "@/api/hooks";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { formatDate, todayIso } from "@/lib/format";
import { formatMoney, formatNumber, formatRatio, signOf, type UiLang } from "@/lib/money";
import { cn } from "@/lib/utils";

type Period = "today" | "week" | "month" | "quarter" | "year";
const PERIODS: readonly Period[] = ["today", "week", "month", "quarter", "year"];
const TREND_DAYS: Record<Period, number> = {
  today: 14,
  week: 14,
  month: 30,
  quarter: 90,
  year: 365,
};
const AGING = ["current", "0_30", "31_60", "60_plus"] as const;

function useTrend(days: number) {
  return useQuery({
    queryKey: ["analytics", "trend", days],
    queryFn: () => request<TrendPoint[]>("GET", "/analytics/trend", { query: { days } }),
  });
}

/** Jamlangan yig'indi: [1, 2, 3] → [1, 3, 6] (davr boshidan beri o'sish). */
function runningTotal(values: number[]): number[] {
  return values.reduce<number[]>((acc, v) => [...acc, (acc.at(-1) ?? 0) + v], []);
}

/** Ulush (0..1): `a / b`, nolga bo'linmaydi. Faqat ko'rsatish uchun. */
function share(
  a: string | number | null | undefined,
  b: string | number | null | undefined,
): number {
  const x = Number(a ?? 0);
  const y = Number(b ?? 0);
  return y > 0 ? x / y : 0;
}

// ═══ 1. Qahramon bloki ════════════════════════════════════════════════════════════════════════

function Hero({
  d,
  period,
  onPeriod,
  trend,
  currencies,
  onCurrency,
  rateNote,
}: {
  d: DirectorData;
  period: Period;
  onPeriod: (p: Period) => void;
  trend: TrendPoint[];
  /** Tanlash mumkin bo'lgan valyutalar (kursi bor); bitta bo'lsa almashtirgich chiqmaydi */
  currencies: string[];
  onCurrency: (c: string) => void;
  /** "1 USD = 12 750 so'm · 28.11.2026" — asosiy valyutadan boshqasi tanlanganda */
  rateNote: string | null;
}) {
  const { t, lang } = useI18n();
  const { me, canViewMargin } = useAuth();
  const cur = d.currency;
  const revenue = useCountUp(Number(d.totals.revenue));
  const cumulative = React.useMemo(() => {
    const totals = runningTotal(trend.map((p) => Number(p.revenue)));
    return trend.map((p, i) => ({ day: p.day, value: totals[i] ?? 0 }));
  }, [trend]);
  const margin = canViewMargin && d.totals.margin !== undefined && d.totals.margin !== null;
  const hour = new Date().getHours();
  const greet: MessageKey =
    hour < 12
      ? "dashboard.hero.morning"
      : hour < 18
        ? "dashboard.hero.day"
        : "dashboard.hero.evening";
  const sign = signOf(d.compare.revenue);
  const collected = share(d.cash_in, d.totals.revenue);
  // So'mda son uzun (288 405 000) — shrift kichrayadi, blokdan chiqib ketmaydi
  const bigNumber = formatNumber(Number(d.totals.revenue), lang, 0);

  return (
    <section className="relative isolate overflow-clip rounded-3xl bg-[var(--color-ink)] text-white shadow-2xl">
      {/* Fon: nurlar, to'r, o'sish grafigi */}
      <div
        aria-hidden
        className="pointer-events-none absolute -left-32 -top-40 size-[34rem] rounded-full bg-[var(--color-brand)]/30 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-48 right-[-6rem] size-[30rem] rounded-full bg-[var(--color-tone-violet)]/20 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute right-1/3 top-10 size-64 rounded-full bg-[var(--color-tone-teal)]/12 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:linear-gradient(rgb(255_255_255/0.5)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.5)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_75%)]"
      />
      {cumulative.length > 1 ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] opacity-90"
        >
          <ChartContainer
            config={{ value: { label: "", color: "var(--color-brand-soft)" } }}
            className="h-full"
          >
            <AreaChart data={cumulative} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="hero-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-brand-soft)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--color-brand-soft)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area
                dataKey="value"
                type="monotone"
                stroke="var(--color-brand-soft)"
                strokeWidth={2.5}
                fill="url(#hero-fill)"
                animationDuration={1600}
                style={{ filter: "drop-shadow(0 0 8px var(--color-brand-soft))" }}
              />
            </AreaChart>
          </ChartContainer>
        </div>
      ) : null}

      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-sweep bg-gradient-to-r from-transparent via-white/[0.07] to-transparent"
      />
      <div className="relative flex flex-col gap-8 p-6 pb-14 sm:p-8 sm:pb-16 lg:p-10 lg:pb-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--color-brand-soft)] opacity-60" />
              <span className="relative inline-flex size-2.5 rounded-full bg-[var(--color-brand-soft)]" />
            </span>
            <p className="text-sm text-white/70">
              {t(greet, { name: me?.display_name ?? "" })} ·{" "}
              {`${formatDate(d.period.start, lang)} — ${formatDate(lastDay(d.period.end), lang)}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <GuideButton variant="hero" />
            <div
              role="tablist"
              className="inline-flex rounded-full bg-white/10 p-1 ring-1 ring-white/15"
            >
              {PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="tab"
                  aria-selected={period === p}
                  onClick={() => onPeriod(p)}
                  className={cn(
                    "rounded-full px-3.5 py-1.5 text-xs font-medium transition-all",
                    period === p
                      ? "bg-white text-[var(--color-ink)] shadow"
                      : "text-white/70 hover:text-white",
                  )}
                >
                  {t(`dashboard.period.${p}` as MessageKey)}
                </button>
              ))}
            </div>
            {currencies.length > 1 ? (
              <div
                role="radiogroup"
                aria-label={t("dashboard.currency")}
                className="inline-flex rounded-full bg-white/10 p-1 ring-1 ring-white/15"
              >
                {currencies.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={d.currency === c}
                    onClick={() => onCurrency(c)}
                    className={cn(
                      "rounded-full px-3 py-1.5 text-xs font-semibold tracking-wide transition-all",
                      d.currency === c
                        ? "bg-[var(--color-brand)] text-[var(--color-ink)] shadow"
                        : "text-white/70 hover:text-white",
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="grid items-end gap-10 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-medium uppercase tracking-[0.18em] text-white/60">
              {t("dashboard.hero.salesLabel")}
              <InfoTip
                text={t("dashboard.help.revenue")}
                className="text-white/60 hover:text-white"
              />
            </p>
            <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span
                className={cn(
                  "bg-gradient-to-br from-white via-white to-[var(--color-brand-soft)] bg-clip-text font-display font-bold leading-none tracking-tight text-transparent tabular-nums",
                  bigNumber.length > 9
                    ? "text-4xl sm:text-5xl lg:text-6xl"
                    : "text-5xl sm:text-6xl lg:text-7xl",
                )}
              >
                {formatNumber(revenue, lang, 0)}
              </span>
              <span className="text-2xl font-medium text-white/60">{cur}</span>
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
              {d.compare.revenue !== null && d.compare.revenue !== undefined ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1 font-semibold ring-1",
                    sign === -1
                      ? "bg-[oklch(0.6_0.2_25)]/20 text-[oklch(0.85_0.1_25)] ring-[oklch(0.7_0.2_25)]/40"
                      : "bg-[oklch(0.75_0.17_150)]/20 text-[oklch(0.88_0.13_150)] ring-[oklch(0.75_0.17_150)]/40",
                  )}
                >
                  <ArrowUpRight className={cn("size-4", sign === -1 && "rotate-90")} aria-hidden />
                  {formatRatio(d.compare.revenue, lang)}
                </span>
              ) : null}
              <span className="text-white/60">{t("dashboard.hero.vsPrev")}</span>
              {rateNote ? (
                <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-white/70 ring-1 ring-white/10">
                  {rateNote}
                </span>
              ) : null}
            </div>
            <dl className="mt-8 grid max-w-xl grid-cols-3 gap-3">
              {[
                { k: t("dashboard.leads"), v: formatNumber(d.totals.leads, lang, 0) },
                { k: t("dashboard.won"), v: formatNumber(d.totals.won, lang, 0) },
                {
                  k: t("dashboard.avgDeal"),
                  v: d.totals.avg_deal ? compact(Number(d.totals.avg_deal), lang) : "—",
                },
              ].map((x) => (
                <div
                  key={x.k}
                  className="rounded-2xl bg-white/[0.07] px-4 py-3 ring-1 ring-white/10"
                >
                  <dt className="truncate text-xs text-white/60">{x.k}</dt>
                  <dd className="mt-1 font-display text-xl font-bold tabular-nums">{x.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="grid grid-flow-col justify-center gap-3 rounded-3xl bg-white/[0.06] px-4 py-5 ring-1 ring-white/10 sm:gap-8 sm:px-6">
            <Ring
              value={Number(d.totals.conversion ?? 0)}
              display={formatRatio(d.totals.conversion, lang, 0)}
              label={t("dashboard.conversion")}
              color="var(--color-tone-amber)"
              labelClassName="text-white/70"
            />
            {margin ? (
              <Ring
                value={Number(d.totals.margin ?? 0)}
                display={formatRatio(d.totals.margin, lang, 0)}
                label={t("dashboard.margin")}
                color="var(--color-tone-violet)"
                labelClassName="text-white/70"
              />
            ) : null}
            <Ring
              value={collected}
              display={formatRatio(String(collected), lang, 0)}
              label={t("dashboard.hero.collected")}
              color="var(--color-tone-teal)"
              labelClassName="text-white/70"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

// ═══ 2. Suzuvchi e'tibor kartalari ═══════════════════════════════════════════════════════════

/** Kutilayotgan tasdiqlar soni. Sahifa boshida ham chaqiriladi — direktor ma'lumoti bilan parallel
 *  yuklanadi (avval ketma-ket edi: kartalar ~0,5 s kechikib chiqardi). */
function usePendingApprovals() {
  const { can } = useAuth();
  return useQuery({
    queryKey: ["approvals", "pending-count"],
    queryFn: () =>
      request<Page<unknown>>("GET", "/approvals", { query: { status: "pending", limit: 50 } }),
    enabled: can("approvals.read"),
  });
}

function Attention({ d }: { d: DirectorData }) {
  const { t, lang } = useI18n();
  const approvals = usePendingApprovals();
  const overdue = AGING.filter((k) => k !== "current").reduce(
    (s, k) => s + Number(d.debts.aging[k] ?? 0),
    0,
  );
  const urgent = d.recommendations.filter((r) => r.severity === "high").length;
  const pending = approvals.data?.items.length ?? 0;
  const items: {
    icon: LucideIcon;
    label: string;
    value: string;
    href: string;
    tone: "amber" | "rose" | "violet";
  }[] = [];
  if (pending > 0)
    items.push({
      icon: Stamp,
      label: t("dashboard.pendingApprovals"),
      value: approvals.data?.next_cursor ? "50+" : String(pending),
      href: "/approvals",
      tone: "amber",
    });
  if (overdue > 0)
    items.push({
      icon: Receipt,
      label: t("dashboard.overdueDebt"),
      value: formatMoney(String(overdue), d.currency, lang),
      href: "/money/debts",
      tone: "rose",
    });
  if (urgent > 0)
    items.push({
      icon: Lightbulb,
      label: t("dashboard.urgentRecs"),
      value: String(urgent),
      href: "#insights",
      tone: "violet",
    });

  const tones = {
    amber:
      "from-[var(--color-tone-amber)] to-[color-mix(in_oklch,var(--color-tone-amber)_70%,black)]",
    rose: "from-[var(--color-tone-rose)] to-[color-mix(in_oklch,var(--color-tone-rose)_70%,black)]",
    violet:
      "from-[var(--color-tone-violet)] to-[color-mix(in_oklch,var(--color-tone-violet)_70%,black)]",
  };
  if (items.length === 0) {
    return (
      <div className="relative z-10 mx-4 -mt-8 sm:mx-8">
        <div className="flex items-center gap-3 rounded-2xl border bg-card/95 px-5 py-4 shadow-xl">
          <span className="grid size-10 place-items-center rounded-xl bg-success/15 text-success">
            <CircleCheck className="size-5" aria-hidden />
          </span>
          <p className="text-sm font-medium">{t("dashboard.allClear")}</p>
        </div>
      </div>
    );
  }
  return (
    <div
      className="relative z-10 mx-4 -mt-9 grid gap-3 sm:mx-8 sm:grid-cols-2 lg:grid-cols-3"
      aria-label={t("dashboard.attention")}
    >
      {items.map((it, i) => (
        <Link
          key={it.label}
          href={it.href}
          className="group flex animate-fade-up items-center gap-4 rounded-2xl border bg-card/95 p-4 shadow-xl transition-all hover:-translate-y-1 hover:shadow-2xl"
          style={{ animationDelay: `${300 + i * 90}ms` }}
        >
          <span
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-lg",
              tones[it.tone],
            )}
          >
            <it.icon className="size-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs text-muted-foreground">{it.label}</span>
            <span className="block truncate font-display text-lg font-bold tabular-nums">
              {it.value}
            </span>
          </span>
          <span className="grid size-8 place-items-center rounded-full bg-muted transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
            <ArrowRight className="size-4" aria-hidden />
          </span>
        </Link>
      ))}
    </div>
  );
}

// ═══ 3. Pul kartalari (rangli, sparkline bilan) ═══════════════════════════════════════════════

function MoneyTile({
  icon: Icon,
  label,
  help,
  value,
  delta,
  hint,
  color,
  data,
  delay,
}: {
  icon: LucideIcon;
  label: string;
  help: string;
  value: React.ReactNode;
  delta?: string | null;
  hint?: React.ReactNode;
  color: string;
  data?: number[];
  delay?: number;
}) {
  const id = React.useId().replace(/:/g, "");
  const series = (data ?? []).map((v, i) => ({ i, v }));
  return (
    <Tile className="group" delay={delay}>
      <div
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full opacity-20 blur-2xl transition-opacity group-hover:opacity-35"
        style={{ background: color }}
      />
      <div className="relative flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-center justify-between">
          <span
            className="grid size-10 place-items-center rounded-xl text-white shadow-md group-hover:animate-[pop_0.5s_ease]"
            style={{
              background: `linear-gradient(135deg, ${color}, color-mix(in oklch, ${color} 65%, black))`,
            }}
          >
            <Icon className="size-5" aria-hidden />
          </span>
          {delta !== undefined ? <DeltaPill value={delta} /> : null}
        </div>
        <div>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            {label}
            <InfoTip text={help} />
          </p>
          <p className="mt-1 whitespace-nowrap font-display text-2xl font-bold tracking-tight tabular-nums">
            {value}
          </p>
          {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        {series.length > 1 ? (
          <div className="-mx-5 -mb-5 mt-auto h-14">
            <ChartContainer config={{ v: { label, color } }} className="h-full">
              <AreaChart data={series} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id={`mt-${id}`} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.4} />
                    <stop offset="100%" stopColor={color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area
                  dataKey="v"
                  type="monotone"
                  stroke={color}
                  strokeWidth={2}
                  fill={`url(#mt-${id})`}
                  animationDuration={1100}
                />
              </AreaChart>
            </ChartContainer>
          </div>
        ) : null}
      </div>
    </Tile>
  );
}

// ═══ 4. Trend: sotuv va kassa bir grafikda ═══════════════════════════════════════════════════

function TrendTile({
  days,
  trend,
  loading,
}: {
  days: number;
  trend: TrendPoint[];
  loading: boolean;
}) {
  const { t, lang } = useI18n();
  const [mode, setMode] = React.useState<"money" | "people">("money");
  const data = trend.map((p) => ({
    day: p.day,
    revenue: Number(p.revenue),
    cash: Number(p.cash),
    leads: p.leads,
    won: p.won,
  }));
  const config = {
    revenue: { label: t("dashboard.revenue"), color: "var(--color-chart-1)" },
    cash: { label: t("dashboard.cashIn"), color: "var(--color-chart-2)" },
    leads: { label: t("dashboard.leads"), color: "var(--color-chart-3)" },
    won: { label: t("dashboard.won"), color: "var(--color-chart-4)" },
  } satisfies ChartConfig;
  const keys = mode === "money" ? (["revenue", "cash"] as const) : (["leads", "won"] as const);
  return (
    <Tile className="h-full" delay={320}>
      <TileHeader
        title={t("dashboard.trend")}
        hint={t("dashboard.trendHint2", { n: days })}
        help={<InfoTip text={t("dashboard.help.trend")} />}
        action={
          <div role="tablist" className="inline-flex rounded-full bg-muted p-1">
            {(["money", "people"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-all",
                  mode === m ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(m === "money" ? "dashboard.modeMoney" : "dashboard.modePeople")}
              </button>
            ))}
          </div>
        }
      />
      <div className="flex gap-5 px-5 pb-1">
        {keys.map((k, i) => (
          <span key={k} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span
              aria-hidden
              className={cn("h-1 w-4 rounded-full", i === 1 && "[background-size:6px_4px]")}
              style={{ background: config[k].color, opacity: i === 1 ? 0.7 : 1 }}
            />
            {config[k].label}
          </span>
        ))}
      </div>
      <div className="flex-1 px-2 pb-4 pt-2 sm:px-4">
        {loading ? (
          <Skeleton className="h-[280px] w-full" />
        ) : data.length === 0 ? (
          <EmptyState title={t("dashboard.noTrend")} />
        ) : (
          <ChartContainer config={config} className="h-[280px]" label={t("dashboard.trend")}>
            <AreaChart data={data} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
              <defs>
                {keys.map((k) => (
                  <linearGradient key={k} id={`tr-${k}`} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor={`var(--color-${k})`} stopOpacity={0.45} />
                    <stop offset="100%" stopColor={`var(--color-${k})`} stopOpacity={0.02} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="4 6" />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tickMargin={10}
                minTickGap={32}
                tickFormatter={(v: string) => formatDate(v, lang).slice(0, 5)}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={mode === "money" ? 50 : 28}
                allowDecimals={mode === "money"}
                tickFormatter={(v: number) => (mode === "money" ? compact(v, lang) : String(v))}
              />
              <ChartTooltip
                cursor={{ stroke: "var(--color-border)", strokeWidth: 1.5 }}
                content={
                  <ChartTooltipContent
                    labelFormatter={(v) => formatDate(v, lang)}
                    valueFormatter={(v) =>
                      mode === "money" ? formatNumber(v, lang, 2) : String(v)
                    }
                  />
                }
              />
              {keys.map((k, i) => (
                <Area
                  key={`${mode}-${k}`}
                  dataKey={k}
                  type="monotone"
                  stroke={`var(--color-${k})`}
                  strokeWidth={i === 0 ? 2.75 : 2}
                  fill={i === 0 ? `url(#tr-${k})` : "transparent"}
                  strokeDasharray={i === 0 ? undefined : "6 4"}
                  activeDot={{ r: 5, strokeWidth: 3, stroke: "var(--color-card)" }}
                  animationDuration={900}
                />
              ))}
            </AreaChart>
          </ChartContainer>
        )}
      </div>
    </Tile>
  );
}

// ═══ 5. AI tavsiyalar ═══════════════════════════════════════════════════════════════════════

const REC_LINKS: Record<string, string> = {
  conversion_drop: "/sales/funnel",
  ads_no_sales: "/marketing/campaigns",
  ads_low_roas: "/marketing/campaigns",
  ads_scale_up: "/marketing/campaigns",
  no_sales: "/deals",
  overdue_debts: "/money/debts",
  slow_response: "/inbox",
  top_objection: "/sales/objections",
};

function InsightsTile({ recs, currency }: { recs: Recommendation[]; currency: string }) {
  const { t } = useI18n();
  const [active, setActive] = React.useState(0);
  return (
    <Tile id="insights" className="h-full scroll-mt-24" delay={400}>
      <div
        aria-hidden
        className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-primary/10 blur-3xl"
      />
      <TileHeader
        title={
          <>
            <Sparkles className="size-4 text-primary" aria-hidden />
            {t("dashboard.insights")}
          </>
        }
        hint={t("dashboard.insightsHint")}
        help={<InfoTip text={t("dashboard.help.recs")} />}
      />
      {recs.length === 0 ? (
        <EmptyState title={t("dashboard.noRecommendations")} />
      ) : (
        <ul className="relative flex flex-col gap-2 px-3 pb-4">
          {recs.map((rec, i) => (
            <InsightItem
              key={`${rec.code}-${i}`}
              rec={rec}
              currency={currency}
              open={active === i}
              onToggle={() => setActive(active === i ? -1 : i)}
            />
          ))}
        </ul>
      )}
    </Tile>
  );
}

function InsightItem({
  rec,
  currency,
  open,
  onToggle,
}: {
  rec: Recommendation;
  currency: string;
  open: boolean;
  onToggle: () => void;
}) {
  const { tx, te, lang, t } = useI18n();
  const params = formatRecParams(rec, lang, currency, (v) => te("lostCategory", v));
  const href = REC_LINKS[rec.code];
  const tone =
    rec.severity === "high"
      ? {
          dot: "bg-destructive",
          badge: "bg-destructive/10 text-destructive",
          ring: "ring-destructive/20",
        }
      : rec.severity === "medium"
        ? {
            dot: "bg-warning",
            badge: "bg-warning/15 text-[oklch(0.5_0.12_70)] dark:text-warning",
            ring: "ring-warning/30",
          }
        : { dot: "bg-success", badge: "bg-success/12 text-success", ring: "ring-success/25" };
  return (
    <li
      className={cn(
        "rounded-xl transition-all",
        open ? `bg-muted/60 ring-1 ${tone.ring}` : "hover:bg-muted/40",
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-start gap-3 px-3 py-3 text-left"
      >
        <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", tone.dot)} aria-hidden />
        <span className="flex-1 text-sm font-medium leading-snug">
          {tx(`rec.${rec.code}.what`, params, rec.code)}
        </span>
        <span
          className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", tone.badge)}
        >
          {te("severity", rec.severity)}
        </span>
      </button>
      {open ? (
        <div className="flex animate-fade-up flex-col gap-2 px-3 pb-3 pl-8 text-sm">
          <p className="text-muted-foreground">{tx(`rec.${rec.code}.why`, params, "")}</p>
          <p className="rounded-lg bg-card px-3 py-2 ring-1 ring-border">
            <span className="font-medium text-primary">{t("dashboard.todo")}: </span>
            {tx(`rec.${rec.code}.action`, params, "")}
          </p>
          {href ? (
            <Link
              href={href}
              className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              {t("dashboard.goFix")}
              <ArrowRight className="size-3" aria-hidden />
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

// ═══ 6. Kanallar reytingi ═══════════════════════════════════════════════════════════════════

function ChannelsTile({
  rows,
  currency,
  margin,
}: {
  rows: SourceRow[];
  currency: string;
  margin: boolean;
}) {
  const { t, te, lang } = useI18n();
  const sorted = [...rows]
    .filter((s) => Number(s.revenue) > 0 || Number(s.spend) > 0 || s.leads > 0)
    .sort((a, b) => Number(b.revenue) - Number(a.revenue) || b.leads - a.leads)
    .slice(0, 6);
  const max = Math.max(1, ...sorted.map((s) => Math.max(Number(s.revenue), Number(s.spend))));
  return (
    <Tile className="h-full" delay={320}>
      <TileHeader
        title={t("dashboard.sourcesTitle")}
        hint={t("dashboard.channelsHint")}
        help={<InfoTip text={t("dashboard.help.sources")} />}
        action={
          <Link
            href="/reports"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            {t("dashboard.allReports")}
            <ArrowRight className="size-3" aria-hidden />
          </Link>
        }
      />
      {sorted.length === 0 ? (
        <EmptyState />
      ) : (
        <ul className="flex flex-col gap-4 px-5 pb-5 pt-2">
          {sorted.map((s, i) => {
            const name = s.name || te("sourceChannel", "unknown");
            const color = channelColor(i);
            return (
              <li
                key={s.source_id ?? `none-${i}`}
                className="flex animate-fade-up items-center gap-3"
                style={{ animationDelay: `${i * 70}ms` }}
              >
                <ChannelMark label={te("sourceChannel", s.channel)} index={i} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-medium">{name}</span>
                    <Money
                      value={s.revenue}
                      currency={currency}
                      className="shrink-0 text-sm font-semibold"
                    />
                  </div>
                  <div className="relative mt-1.5 h-2 rounded-full bg-muted">
                    <span
                      className="absolute inset-y-0 left-0 animate-grow-x rounded-full"
                      style={{
                        width: `${(Number(s.revenue) / max) * 100}%`,
                        background: `linear-gradient(90deg, ${color}, color-mix(in oklch, ${color} 60%, white))`,
                      }}
                    />
                    {Number(s.spend) > 0 ? (
                      <span
                        className="absolute -top-0.5 h-3 w-0.5 rounded bg-foreground/60"
                        style={{ left: `${(Number(s.spend) / max) * 100}%` }}
                        title={`${t("dashboard.spend")}: ${formatMoney(s.spend, currency, lang)}`}
                      />
                    ) : null}
                  </div>
                  <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    <span>{t("dashboard.channelLine", { leads: s.leads, won: s.won })}</span>
                    {Number(s.spend) > 0 ? (
                      <span>
                        {t("dashboard.spend")}: {formatMoney(s.spend, currency, lang)}
                      </span>
                    ) : null}
                    {margin && s.roas ? (
                      <span
                        className={cn(
                          "font-semibold",
                          belowOne(s.roas) ? "text-destructive" : "text-success",
                        )}
                      >
                        ROAS {formatNumber(s.roas, lang, 1)}
                      </span>
                    ) : null}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Tile>
  );
}

// ═══ 7. Jamoa: podium ══════════════════════════════════════════════════════════════════════

function TeamTile({ rows, currency }: { rows: DirectorData["by_owner"]; currency: string }) {
  const { t, lang } = useI18n();
  const sorted = [...rows].sort((a, b) => Number(b.revenue) - Number(a.revenue));
  // Podium tartibi: 2-o'rin, 1-o'rin, 3-o'rin
  const podium = [1, 0, 2].filter((i) => i < sorted.length);
  const heights = ["h-28", "h-20", "h-14"];
  const bars = [
    "bg-gradient-to-b from-primary to-[var(--color-brand-deep)]",
    "bg-gradient-to-b from-[var(--color-brand)] to-[var(--color-brand)]",
    "bg-gradient-to-b from-[var(--color-brand-soft)] to-[var(--color-brand)]",
  ];
  return (
    <Tile className="h-full" delay={320}>
      <TileHeader
        title={t("dashboard.team")}
        hint={t("dashboard.teamHint")}
        help={<InfoTip text={t("dashboard.help.managers")} />}
      />
      {sorted.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="flex flex-1 flex-col justify-end gap-4 px-5 pb-5">
          <div className="flex items-end justify-center gap-3 pt-6">
            {podium.map((place) => {
              const o = sorted[place]!;
              const name = o.name ?? "—";
              return (
                <div
                  key={o.owner_id ?? name}
                  className="flex w-1/3 max-w-40 flex-col items-center gap-2"
                >
                  <div className="relative">
                    {place === 0 ? (
                      <Crown
                        className="absolute -top-5 left-1/2 size-5 -translate-x-1/2 text-primary"
                        aria-hidden
                      />
                    ) : null}
                    <Avatar
                      name={name}
                      index={place}
                      className={place === 0 ? "size-14 text-base" : "size-11 text-sm"}
                    />
                  </div>
                  <p className="w-full truncate text-center text-xs font-medium">{name}</p>
                  <p className="text-xs font-semibold tabular-nums">
                    {compact(Number(o.revenue), lang)}
                  </p>
                  <div
                    className={cn(
                      "flex w-full animate-grow-y items-start justify-center rounded-t-xl pt-2 text-lg font-bold text-white/90",
                      heights[place],
                      bars[place],
                    )}
                  >
                    {place + 1}
                  </div>
                </div>
              );
            })}
          </div>
          <ul className="divide-y rounded-xl border">
            {sorted.map((o, i) => (
              <li
                key={o.owner_id ?? `o-${i}`}
                className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-4 text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                  <span className="truncate">{o.name ?? "—"}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                  <span>{t("dashboard.convShort", { v: formatRatio(o.conversion, lang, 0) })}</span>
                  <Money
                    value={o.revenue}
                    currency={currency}
                    className="font-semibold text-foreground"
                  />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Tile>
  );
}

// ═══ 8. Qarzdorlik ═════════════════════════════════════════════════════════════════════════

function DebtsTile({ debts, currency }: { debts: DirectorData["debts"]; currency: string }) {
  const { t, te, lang } = useI18n();
  const config = {
    current: { label: te("aging", "current"), color: "var(--color-chart-1)" },
    "0_30": { label: te("aging", "0_30"), color: "oklch(0.8 0.16 75)" },
    "31_60": { label: te("aging", "31_60"), color: "oklch(0.7 0.19 45)" },
    "60_plus": { label: te("aging", "60_plus"), color: "oklch(0.6 0.22 25)" },
  } satisfies ChartConfig;
  const data = AGING.map((k) => ({ key: k, value: Number(debts.aging[k] ?? 0) })).filter(
    (x) => x.value > 0,
  );
  const total = data.reduce((s, x) => s + x.value, 0);
  const overdue = data.filter((x) => x.key !== "current").reduce((s, x) => s + x.value, 0);
  return (
    <Tile className="h-full" delay={320}>
      <TileHeader
        title={t("dashboard.debts")}
        hint={t("dashboard.debtsHint")}
        help={<InfoTip text={t("dashboard.help.debts")} />}
        action={
          <Link
            href="/money/debts"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            {t("common.viewAll")}
            <ArrowRight className="size-3" aria-hidden />
          </Link>
        }
      />
      {total === 0 ? (
        <EmptyState title={t("dashboard.noDebts")} />
      ) : (
        <div className="flex flex-col gap-4 px-5 pb-5">
          <div className="flex flex-col items-center gap-4">
            <div className="relative size-40 shrink-0">
              <ChartContainer config={config} className="size-full" label={t("dashboard.debts")}>
                <PieChart>
                  <Pie
                    data={data}
                    dataKey="value"
                    nameKey="key"
                    innerRadius={54}
                    outerRadius={76}
                    strokeWidth={4}
                    stroke="var(--color-card)"
                    cornerRadius={6}
                    paddingAngle={3}
                    animationDuration={1000}
                  >
                    {data.map((x) => (
                      <Cell key={x.key} fill={`var(--color-${x.key})`} />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    {t("dashboard.debtTotal")}
                  </p>
                  <p className="text-base font-semibold tabular-nums">{compact(total, lang)}</p>
                </div>
              </div>
            </div>
            <ul className="grid w-full grid-cols-2 gap-2 text-sm">
              {AGING.map((k) => (
                <li
                  key={k}
                  className="flex min-w-0 flex-col gap-0.5 rounded-xl border px-3 py-2"
                  style={{
                    background: `color-mix(in oklch, ${config[k].color} 10%, transparent)`,
                    borderColor: `color-mix(in oklch, ${config[k].color} 30%, transparent)`,
                  }}
                >
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full"
                      style={{ background: config[k].color }}
                    />
                    <span className="truncate">{config[k].label}</span>
                  </span>
                  <span
                    className="truncate font-semibold tabular-nums"
                    title={formatMoney(String(debts.aging[k] ?? 0), currency, lang)}
                  >
                    {compact(Number(debts.aging[k] ?? 0), lang)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          {overdue > 0 ? (
            <div className="rounded-xl bg-gradient-to-r from-destructive/10 to-transparent px-4 py-3">
              <p className="text-sm font-semibold text-destructive">
                {t("dashboard.overdueTitle", {
                  amount: formatMoney(String(overdue), currency, lang),
                })}
              </p>
              <p className="text-xs text-muted-foreground">{t("dashboard.overdueHint")}</p>
            </div>
          ) : null}
          <ul className="flex flex-col gap-1">
            {debts.top.slice(0, 3).map((row, i) => (
              <li key={row.contact_id}>
                <Link
                  href={`/contacts/${row.contact_id}`}
                  className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted/60"
                >
                  <Avatar name={row.name} index={i + 1} className="size-9 text-xs" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium" title={row.name}>
                      {row.name}
                    </span>
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <Money
                        value={row.days > 0 ? row.overdue : row.outstanding}
                        currency={currency}
                        className={cn("text-sm font-semibold", row.days > 0 && "text-destructive")}
                      />
                      <span
                        className={cn(
                          "text-[11px]",
                          row.days > 0 ? "text-destructive/80" : "text-muted-foreground",
                        )}
                      >
                        {row.days > 0
                          ? t("dashboard.daysOverdue", { n: row.days })
                          : t("dashboard.notDueYet")}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Tile>
  );
}

// ═══ 9. Tezkor ko'rsatkichlar ═══════════════════════════════════════════════════════════════

function Pulse({ d }: { d: DirectorData }) {
  const { t, lang } = useI18n();
  const cur = d.currency;
  const speed =
    d.avg_speed_to_lead_minutes ??
    (d.avg_first_response_seconds !== null ? Math.round(d.avg_first_response_seconds / 60) : null);
  const items: {
    icon: LucideIcon;
    label: string;
    help: string;
    value: React.ReactNode;
    warn?: boolean;
  }[] = [
    {
      icon: BriefcaseBusiness,
      label: t("dashboard.openPipeline"),
      help: t("dashboard.help.openPipeline"),
      value: compact(Number(d.open_pipeline.amount), lang),
    },
    {
      icon: Megaphone,
      label: t("dashboard.adSpend"),
      help: t("dashboard.help.adSpend"),
      value: <Money value={d.ad_spend} currency={cur} />,
    },
    {
      icon: Coins,
      label: t("dashboard.cac"),
      help: t("dashboard.help.adSpend"),
      value: formatMoney(d.cac, cur, lang),
    },
    {
      icon: Receipt,
      label: t("dashboard.expenses"),
      help: t("dashboard.help.expenses"),
      value: <Money value={d.expenses} currency={cur} />,
    },
    {
      icon: UserPlus,
      label: t("dashboard.newCustomers"),
      help: t("reports.help.newCustomers"),
      value: formatNumber(d.new_customers, lang, 0),
    },
    {
      icon: Clock,
      label: t("dashboard.speedToLead"),
      help: t("dashboard.help.response"),
      value: speed === null ? "—" : t("dashboard.minutes", { n: speed }),
      warn: speed !== null && speed > 15,
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {items.map((it, i) => (
        <div
          key={it.label}
          className="flex animate-fade-up flex-col gap-2 rounded-2xl border bg-card p-4 shadow-card"
          style={{ animationDelay: `${i * 50}ms` }}
        >
          <span
            className={cn(
              "grid size-8 place-items-center rounded-lg",
              it.warn
                ? "bg-warning/15 text-[oklch(0.55_0.13_75)] dark:text-warning"
                : "bg-muted text-muted-foreground",
            )}
          >
            <it.icon className="size-4" aria-hidden />
          </span>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <span className="truncate">{it.label}</span>
            <InfoTip text={it.help} />
          </p>
          <p className="truncate font-display text-lg font-bold tabular-nums">{it.value}</p>
        </div>
      ))}
    </div>
  );
}

// ═══ Sahifa ═══════════════════════════════════════════════════════════════════════════════

export default function DashboardPage() {
  const { t, lang } = useI18n();
  const { canViewMargin, can } = useAuth();
  const [period, setPeriod] = React.useState<Period>("month");
  const [currency, setCurrency] = React.useState<string | null>(null);
  // Kurslar: so'nggi 2 hafta (har valyutaning eng yangisi olinadi). Kursni ko'rish huquqi bo'lmasa —
  // faqat asosiy valyuta.
  const fx = useResourceAll(
    "fx-rates",
    { day__gte: todayIso(undefined, -14) },
    { enabled: can("finance.read") },
  );
  const query = useQuery({
    queryKey: ["analytics", "director", period],
    queryFn: () => request<DirectorData>("GET", "/analytics/director", { query: { period } }),
    placeholderData: (prev) => prev,
  });
  const trend = useTrend(TREND_DAYS[period]);
  usePendingApprovals();
  useDocumentTitle(t("nav.dashboard"));

  if (query.isPending) return <DashboardSkeleton />;
  const raw = query.data;
  if (query.isError || !raw)
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  // Ko'rsatish valyutasi: ma'lumot asosiy valyutada keladi, tanlanganga aylantiriladi (decimal).
  const rates = latestRates(fx.data ?? []);
  const base = raw.currency;
  const currencies = DISPLAY_CURRENCIES.filter(
    (c) => c === base || conversionFactor(base, c, rates) !== null,
  ) as string[];
  const target = currency && currencies.includes(currency) ? currency : base;
  const factor = conversionFactor(base, target, rates) ?? "1";
  const d = convertDirector(raw, target, factor);
  const rateNote = target === base ? null : formatRateNote(base, target, rates, lang);

  const points = convertTrend(trend.data ?? [], factor);
  const cumulative = (key: "revenue" | "cash" | "won" | "leads") =>
    runningTotal(points.map((p) => Number(p[key])));
  const cur = d.currency;
  const margin = canViewMargin && d.totals.profit !== undefined && d.totals.profit !== null;
  const money = (v: string, c: string) => formatMoney(v, c, lang);

  return (
    <div
      className={cn(
        "flex flex-col gap-6 pb-6 transition-opacity",
        query.isFetching && "opacity-70",
      )}
    >
      <div className="flex flex-col">
        <Hero
          d={d}
          period={period}
          onPeriod={setPeriod}
          trend={points}
          currencies={currencies}
          onCurrency={setCurrency}
          rateNote={rateNote}
        />
        <Attention d={d} />
      </div>

      <DirectorGuide />

      {d.fx_missing.length > 0 ? (
        <Alert variant="warning">
          {t("dashboard.fxMissing", { currencies: d.fx_missing.join(", ") })}
        </Alert>
      ) : null}

      {/* Pul: kassa, foyda, sof foyda, bitimlar */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MoneyTile
          icon={Banknote}
          color="var(--color-tone-teal)"
          label={t("dashboard.cashIn")}
          help={t("dashboard.help.cash")}
          value={<CountMoney value={d.cash_in} currency={cur} format={money} />}
          delta={d.compare.cash_in}
          data={cumulative("cash")}
          delay={0}
        />
        {margin ? (
          <MoneyTile
            icon={PiggyBank}
            color="var(--color-tone-violet)"
            label={t("dashboard.profit")}
            help={t("dashboard.help.profit")}
            value={<CountMoney value={d.totals.profit} currency={cur} format={money} />}
            delta={d.compare.profit}
            delay={80}
            hint={
              <>
                {t("dashboard.margin")}: {formatRatio(d.totals.margin, lang)}
              </>
            }
          />
        ) : null}
        {d.net_profit !== undefined ? (
          <MoneyTile
            icon={HandCoins}
            color="var(--color-tone-amber)"
            label={t("dashboard.netProfit")}
            help={t("dashboard.help.netProfit")}
            value={<CountMoney value={d.net_profit} currency={cur} format={money} />}
            hint={t("dashboard.netHint")}
            delay={160}
          />
        ) : null}
        <MoneyTile
          icon={BriefcaseBusiness}
          color="var(--color-primary)"
          label={t("dashboard.won")}
          help={t("dashboard.help.won")}
          value={d.totals.won}
          delta={d.compare.won}
          data={cumulative("won")}
          hint={t("dashboard.fromLeads", { n: d.totals.leads })}
          delay={240}
        />
      </div>

      {/* Trend + AI tavsiyalar */}
      <div className="grid items-stretch gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <TrendTile days={TREND_DAYS[period]} trend={points} loading={trend.isPending} />
        </div>
        <div className="xl:col-span-4">
          <InsightsTile recs={d.recommendations} currency={cur} />
        </div>
      </div>

      {/* Tenderlar va ko'rgazmalar (radar moduli yoqilgan bo'lsa) */}
      <RadarTile />

      {/* Kanallar + jamoa + qarz */}
      <div className="grid items-stretch gap-4 lg:grid-cols-2 2xl:grid-cols-12">
        <div className="lg:col-span-2 2xl:col-span-5">
          <ChannelsTile rows={d.by_source} currency={cur} margin={Boolean(margin)} />
        </div>
        <div className="2xl:col-span-4">
          <TeamTile rows={d.by_owner} currency={cur} />
        </div>
        <div className="2xl:col-span-3">
          <DebtsTile debts={d.debts} currency={cur} />
        </div>
      </div>

      <section aria-label={t("dashboard.otherMetrics")} className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold tracking-tight text-muted-foreground">
          {t("dashboard.pulse")}
        </h2>
        <Pulse d={d} />
      </section>
    </div>
  );
}

/** "1 USD = 12 750 so'm · 28.11.2026" (ikkala valyuta so'mga nisbatan bazadagi kurs bilan). */
function formatRateNote(
  base: string,
  target: string,
  rates: ReturnType<typeof latestRates>,
  lang: UiLang,
): string | null {
  const factor = conversionFactor(base, target, rates);
  if (!factor) return null;
  const day = [rates.get(base)?.day, rates.get(target)?.day].filter(Boolean).sort().at(-1);
  const value = formatNumber(factor, lang, target === "UZS" ? 0 : 4);
  return `1 ${base} = ${value} ${target}${day ? ` · ${formatDate(day, lang)}` : ""}`;
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-[380px] rounded-3xl" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-44 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-12">
        <Skeleton className="h-[380px] rounded-2xl xl:col-span-8" />
        <Skeleton className="h-[380px] rounded-2xl xl:col-span-4" />
      </div>
    </div>
  );
}

/** API davr oxirini ochiq chegara sifatida beradi (keyingi kun 00:00) — oxirgi kun ko'rsatiladi. */
function lastDay(endIso: string): string {
  return new Date(new Date(endIso).getTime() - 1).toISOString();
}
