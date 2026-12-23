"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Banknote,
  CircleCheck,
  Filter,
  Gavel,
  Lightbulb,
  Receipt,
  Rocket,
  Stamp,
  Target,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { api, request, unwrap } from "@/api/client";
import { useResourceAll, useResourceList } from "@/api/hooks";
import type { DirectorData, Page, TrendPoint } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Alert } from "@/components/ui/alert";
import { InfoTip } from "@/components/ui/info-tip";
import { useDocumentTitle } from "@/components/ui/misc";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { DirectorGuide, GuideButton } from "@/features/directorGuide";
import type { TrendGroup } from "@/features/directorChartKit";
import {
  activeOwners,
  CashflowTile,
  ChannelsTile,
  DebtsTile,
  FunnelTile,
  PlanTile,
  TeamTile,
} from "@/features/directorCharts";
import { DirectorHero, type HeroMetric } from "@/features/directorHero";
import { Tile, TileHeader } from "@/features/directorVisuals";
import { hasStats, StatStrip, type WaitingItem, WaitingTile } from "@/features/directorWaiting";
import {
  conversionFactor,
  convertDirector,
  convertTrend,
  DISPLAY_CURRENCIES,
  latestRates,
} from "@/features/currencyView";
import { ONBOARDING_STEP_HREF } from "@/features/onboarding";
import { useRecText } from "@/features/recommendations";
import { useTenderMinScore } from "@/features/tenders";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { formatDate, todayIso } from "@/lib/format";
import { formatMoney, formatNumber, formatRatio, type UiLang } from "@/lib/money";
import { cn } from "@/lib/utils";
import { NAV } from "@/nav/config";
import { findNavItem, isItemVisible } from "@/nav/filter";

/*
 * Direktor ekrani — faqat eng muhimi, yuqoridan pastga:
 *   1) "pult" (`features/directorHero.tsx`): 4 ta asosiy raqam, tanlanganining grafigi va
 *      tenderlar radari;
 *   2) chapda voronka, kanallar, kirim-chiqim; o'ngda "E'tibor bering" (nima → nima qilish),
 *      oylik reja, qarzlar, jamoa; 3) qolgan ko'rsatkichlar qatori.
 * Ma'lumoti yo'q plitka bo'sh turmaydi: "Keyingi grafiklar" ro'yxatiga tushadi va qolganlari
 * joyini to'ldiradi. Diagrammalar — `features/directorCharts.tsx`.
 */

type Period = "today" | "week" | "month" | "quarter" | "year";
const PERIODS: readonly Period[] = ["today", "week", "month", "quarter", "year"];
const TREND_DAYS: Record<Period, number> = {
  today: 14,
  week: 14,
  month: 30,
  quarter: 90,
  year: 365,
};
const TREND_GROUP: Record<Period, TrendGroup> = {
  today: "day",
  week: "day",
  month: "day",
  quarter: "week",
  year: "month",
};
/** Kirim-chiqim ustunlari: oyda 60 ta ingichka ustun o'rniga 8 ta hafta. */
const CASH_WINDOW: Record<Period, { days: number; group: TrendGroup }> = {
  today: { days: 14, group: "day" },
  week: { days: 14, group: "day" },
  month: { days: 56, group: "week" },
  quarter: { days: 90, group: "week" },
  year: { days: 365, group: "month" },
};
const OVERDUE_BUCKETS = ["0_30", "31_60", "60_plus"] as const;

function useTrend(days: number, group: TrendGroup) {
  return useQuery({
    queryKey: ["analytics", "trend", days, group],
    queryFn: () => request<TrendPoint[]>("GET", "/analytics/trend", { query: { days, group } }),
  });
}

/** Kutilayotgan tasdiqlar. Sahifa boshida ham chaqiriladi — direktor ma'lumoti bilan parallel. */
function usePendingApprovals() {
  const { can } = useAuth();
  return useQuery({
    queryKey: ["approvals", "pending-count"],
    queryFn: () =>
      request<Page<unknown>>("GET", "/approvals", { query: { status: "pending", limit: 50 } }),
    enabled: can("approvals.read"),
  });
}

/** Ulush (0..1): `a / b`, nolga bo'linmaydi. Faqat ko'rsatish uchun. */
function share(a: string | number | null | undefined, b: string | number | null | undefined) {
  const x = Number(a ?? 0);
  const y = Number(b ?? 0);
  return y > 0 ? x / y : 0;
}

function overdueTotal(d: DirectorData): number {
  return OVERDUE_BUCKETS.reduce((s, k) => s + Number(d.debts.aging[k] ?? 0), 0);
}

function hasDebts(d: DirectorData): boolean {
  return Object.values(d.debts.aging).some((v) => Number(v ?? 0) > 0);
}

// ═══ Sarlavha: salom, davr, valyuta ══════════════════════════════════════════════════════════

function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  render,
  kind,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  render: (v: T) => string;
  kind: "tab" | "radio";
}) {
  return (
    <div
      role={kind === "tab" ? "tablist" : "radiogroup"}
      aria-label={label}
      className="inline-flex rounded-full border border-white/10 bg-white/[0.06] p-1"
    >
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role={kind}
          aria-selected={kind === "tab" ? value === o : undefined}
          aria-checked={kind === "radio" ? value === o : undefined}
          onClick={() => onChange(o)}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
            value === o
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {render(o)}
        </button>
      ))}
    </div>
  );
}

function Header({
  d,
  period,
  onPeriod,
  currencies,
  onCurrency,
  rateNote,
  prevRange,
}: {
  d: DirectorData;
  period: Period;
  onPeriod: (p: Period) => void;
  /** Tanlash mumkin bo'lgan valyutalar (kursi bor); bitta bo'lsa almashtirgich chiqmaydi */
  currencies: string[];
  onCurrency: (c: string) => void;
  /** "1 USD = 12 750 so'm · 28.11.2026" — asosiy valyutadan boshqasi tanlanganda */
  rateNote: string | null;
  /** "01.11–30.11" — foizlar shu davrga nisbatan */
  prevRange: string | null;
}) {
  const { t, lang } = useI18n();
  const { me } = useAuth();
  const hour = new Date().getHours();
  const greet: MessageKey =
    hour < 12
      ? "dashboard.hero.morning"
      : hour < 18
        ? "dashboard.hero.day"
        : "dashboard.hero.evening";
  const range = `${formatDate(d.period.start, lang)} — ${formatDate(lastDay(d.period.end), lang)}`;
  return (
    <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
      <div className="min-w-0">
        <h1 className="truncate font-display text-2xl font-bold tracking-tight sm:text-3xl">
          {t(greet, { name: me?.display_name ?? "" })}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {range}
          {prevRange ? ` · ${t("dashboard.hero.compared", { range: prevRange })}` : ""}
          {rateNote ? ` · ${rateNote}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <GuideButton variant="hero" />
        <Segmented
          kind="tab"
          label={t("dashboard.periodLabel")}
          options={PERIODS}
          value={period}
          onChange={onPeriod}
          render={(p) => t(`dashboard.period.${p}` as MessageKey)}
        />
        {currencies.length > 1 ? (
          <Segmented
            kind="radio"
            label={t("dashboard.currency")}
            options={currencies}
            value={d.currency}
            onChange={onCurrency}
            render={(c) => c}
          />
        ) : null}
      </div>
    </header>
  );
}

// ═══ Ishga tushirish: bajarilmagan bosqichlar (faqat ega va admin) ═══════════════════════════

function OnboardingStrip() {
  const { t } = useI18n();
  const { me, can, access } = useAuth();
  const allowed =
    can("tenant.read") && (me?.roles ?? []).some((r) => r === "owner" || r === "admin");
  // `/settings/onboarding` sahifasi bilan bir xil manba va kesh kaliti.
  const status = useQuery({
    queryKey: ["onboarding"],
    queryFn: () => unwrap(api.GET("/api/v1/onboarding")),
    enabled: allowed,
    staleTime: 60_000,
  });
  const data = status.data;
  if (!allowed || !data || data.done >= data.total) return null;
  const pending = data.steps.filter((s) => !s.done);
  return (
    <section
      aria-label={t("nav.onboarding")}
      className="flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/[0.04] px-4 py-3 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 items-center gap-3 sm:w-72 sm:shrink-0">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <Rocket className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <Link
            href="/settings/onboarding"
            className="block truncate text-sm font-semibold hover:underline"
          >
            {t("dashboard.onboarding.title", { done: data.done, total: data.total })}
          </Link>
          <p className="text-xs leading-snug text-muted-foreground">
            {t("dashboard.onboarding.hint")}
          </p>
        </div>
      </div>
      <ul className="flex min-w-0 flex-wrap gap-2">
        {pending.map((step) => {
          const href = ONBOARDING_STEP_HREF[step.code];
          const item = findNavItem(NAV, href);
          const reachable = item ? isItemVisible(item, access) : false;
          const label = t(`onboarding.${step.code}` as const);
          const cls =
            "inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium";
          return (
            <li key={step.code}>
              {reachable ? (
                <Link href={href} className={cn(cls, "hover:border-primary/50 hover:text-primary")}>
                  {label}
                  <ArrowRight className="size-3" aria-hidden />
                </Link>
              ) : (
                <span className={cn(cls, "text-muted-foreground")}>{label}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ═══ E'tibor bering: qaror kutayotgan ishlar va tavsiyalar ═══════════════════════════════

const RANK = { high: 0, medium: 1, low: 2 } as const;
const MAX_ACTIONS = 5;

interface Action {
  key: string;
  severity: keyof typeof RANK;
  icon: LucideIcon;
  title: string;
  text?: string;
  href?: string;
}

function useActions(d: DirectorData): Action[] {
  const { t, lang } = useI18n();
  const recText = useRecText();
  const { can, hasModule } = useAuth();
  const approvals = usePendingApprovals();
  const radarOn = hasModule("radar") && can("radar.read");
  const minScore = useTenderMinScore();
  const tenders = useResourceList(
    "tenders",
    { status: "new", deadline_at__gte: todayIso(), score__gte: minScore },
    { enabled: radarOn, limit: 1, withTotal: true },
  );
  const items: Action[] = [];
  const pending = approvals.data?.items.length ?? 0;
  if (pending > 0)
    items.push({
      key: "approvals",
      severity: "high",
      icon: Stamp,
      title: t("dashboard.focus.approvals", {
        n: approvals.data?.next_cursor ? "50+" : String(pending),
      }),
      text: t("dashboard.focus.approvalsText"),
      href: "/approvals",
    });
  const overdue = overdueTotal(d);
  if (overdue > 0 && !d.recommendations.some((r) => r.code === "overdue_debts"))
    items.push({
      key: "overdue",
      severity: "high",
      icon: Receipt,
      title: t("dashboard.overdueTitle", {
        amount: formatMoney(String(overdue), d.currency, lang),
      }),
      text: t("dashboard.overdueHint"),
      href: "/money/debts",
    });
  // Tavsiyalar hisobotlar ekrani bilan bitta qoidadan (server) — matn ham bitta joydan.
  d.recommendations.forEach((rec, i) => {
    const text = recText(rec, d.currency);
    if (!text) return;
    items.push({
      key: `rec-${rec.code}-${i}`,
      severity: rec.severity,
      icon: rec.code === "overdue_debts" ? Receipt : Lightbulb,
      title: text.what,
      text: text.action,
      href: text.href,
    });
  });
  const tenderCount = tenders.total ?? tenders.items.length;
  if (radarOn && tenderCount > 0)
    items.push({
      key: "tenders",
      severity: "medium",
      icon: Gavel,
      title: t("dashboard.focus.tenders", { n: tenderCount }),
      text: t("dashboard.focus.tendersText"),
      href: `/tenders?status=new&score__gte=${minScore}`,
    });
  // Barqaror saralash: avval muhimlari, bir xil darajada — qo'shilgan tartibda
  return items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => RANK[a.it.severity] - RANK[b.it.severity] || a.i - b.i)
    .map((x) => x.it);
}

function FocusTile({ d }: { d: DirectorData }) {
  const { t } = useI18n();
  const actions = useActions(d);
  const [all, setAll] = React.useState(false);
  const shown = all ? actions : actions.slice(0, MAX_ACTIONS);
  const tone = {
    high: "bg-destructive/10 text-destructive",
    medium: "bg-warning/15 text-[oklch(0.55_0.13_75)] dark:text-warning",
    low: "bg-primary/10 text-primary",
  };
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.focus.title")}
        hint={t("dashboard.focus.hint")}
        help={<InfoTip text={t("dashboard.help.recs")} />}
      />
      {actions.length === 0 ? (
        <div className="m-5 mt-2 flex items-center gap-3 rounded-xl bg-success/10 px-4 py-4">
          <CircleCheck className="size-5 shrink-0 text-success" aria-hidden />
          <p className="text-sm font-medium">{t("dashboard.allClear")}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-1 px-3 pb-3">
          {shown.map((a) => {
            const body = (
              <>
                <span
                  className={cn(
                    "mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg",
                    tone[a.severity],
                  )}
                >
                  <a.icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium leading-snug">{a.title}</span>
                  {a.text ? (
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                      {a.text}
                    </span>
                  ) : null}
                </span>
                {a.href ? (
                  <ArrowRight
                    className="mt-2.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden
                  />
                ) : null}
              </>
            );
            const cls = "group flex items-start gap-3 rounded-xl px-2 py-2.5";
            return (
              <li key={a.key}>
                {a.href ? (
                  <Link href={a.href} className={cn(cls, "transition-colors hover:bg-muted/60")}>
                    {body}
                  </Link>
                ) : (
                  <div className={cls}>{body}</div>
                )}
              </li>
            );
          })}
          {actions.length > MAX_ACTIONS ? (
            <li>
              <button
                type="button"
                onClick={() => setAll(!all)}
                className="w-full rounded-xl px-2 py-2 text-left text-xs font-medium text-primary hover:bg-muted/60"
              >
                {all
                  ? t("dashboard.focus.less")
                  : t("dashboard.focus.more", { n: actions.length - MAX_ACTIONS })}
              </button>
            </li>
          ) : null}
        </ul>
      )}
    </Tile>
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
  const trend = useTrend(TREND_DAYS[period], TREND_GROUP[period]);
  const cash = useTrend(CASH_WINDOW[period].days, CASH_WINDOW[period].group);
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
  const cashPoints = convertTrend(cash.data ?? [], factor);
  const cur = d.currency;
  const margin = canViewMargin && d.totals.profit !== undefined && d.totals.profit !== null;
  // Oldingi davr sanalari — "+12%" nimaga nisbatan ekani sarlavhada bir marta yoziladi.
  const prev = d.compare.previous;
  const compared = Object.values(d.compare).some((v) => typeof v === "string");
  const prevRange =
    prev && compared
      ? `${formatDate(prev.start, lang).slice(0, 5)}–${formatDate(lastDay(prev.end), lang).slice(0, 5)}`
      : null;

  const metrics: HeroMetric[] = [
    {
      key: "revenue",
      label: t("dashboard.revenue"),
      help: t("dashboard.help.revenue"),
      value: d.totals.revenue,
      delta: d.compare.revenue,
      note: t("dashboard.wonDeals", { n: d.totals.won }),
    },
    {
      key: "cash",
      label: t("dashboard.cashIn"),
      help: t("dashboard.help.cash"),
      value: d.cash_in,
      delta: d.compare.cash_in,
      note: t("dashboard.hero.collectedShort", {
        v: formatRatio(String(share(d.cash_in, d.totals.revenue)), lang, 0),
      }),
    },
    ...(margin
      ? [
          {
            key: "profit" as const,
            label: t("dashboard.profit"),
            help: t("dashboard.help.profit"),
            value: d.totals.profit ?? "0",
            delta: d.compare.profit,
            note: `${t("dashboard.margin")}: ${formatRatio(d.totals.margin, lang)}`,
          },
        ]
      : []),
    {
      key: "leads",
      label: t("dashboard.leads"),
      help: t("dashboard.help.leads"),
      value: String(d.totals.leads),
      delta: d.compare.leads,
      note: `${t("dashboard.conversion")}: ${formatRatio(d.totals.conversion, lang, 0)}`,
    },
  ];

  const tiles: Record<string, Block> = {
    funnel: {
      wide: true,
      ready: d.totals.leads > 0 || d.open_pipeline.count > 0,
      node: <FunnelTile d={d} />,
      waiting: {
        icon: Filter,
        title: t("dashboard.focus.salesTitle"),
        hint: t("dashboard.empty.leadsHint"),
        href: "/deals",
      },
    },
    focus: { wide: false, ready: true, node: <FocusTile d={d} /> },
    channels: {
      wide: true,
      ready: d.by_source.some((r) => r.leads > 0 || r.won > 0 || Number(r.spend) > 0),
      node: <ChannelsTile rows={d.by_source} currency={cur} margin={Boolean(margin)} />,
    },
    plan: {
      wide: false,
      ready: Boolean(d.plan),
      node: d.plan ? <PlanTile plan={d.plan} currency={cur} /> : null,
      waiting: {
        icon: Target,
        title: t("dashboard.plan.title"),
        hint: t("dashboard.plan.noneHint"),
        href: can("kpi.manage") ? "/kpi/plans" : null,
      },
    },
    cashflow: {
      wide: true,
      ready: cash.isPending || cashPoints.some((p) => Number(p.cash) || Number(p.outflow)),
      node: (
        <CashflowTile
          days={CASH_WINDOW[period].days}
          group={CASH_WINDOW[period].group}
          trend={cashPoints}
          currency={cur}
          loading={cash.isPending}
        />
      ),
      waiting: {
        icon: Banknote,
        title: t("dashboard.cashflow.title"),
        hint: t("dashboard.empty.cashHint"),
        href: "/money/payments",
      },
    },
    debts: {
      wide: false,
      ready: hasDebts(d),
      node: <DebtsTile d={d} />,
      waiting: {
        icon: Receipt,
        title: t("dashboard.noDebts"),
        hint: t("dashboard.empty.debtsHint"),
        href: null,
      },
    },
    team: {
      wide: false,
      ready: activeOwners(d.by_owner).length > 0,
      node: <TeamTile rows={d.by_owner} currency={cur} />,
      waiting: {
        icon: UserPlus,
        title: t(d.sales_team === 0 ? "dashboard.team.noManagers" : "dashboard.team"),
        hint: t(
          d.sales_team === 0 ? "dashboard.team.noManagersHint" : "dashboard.waiting.teamHint",
        ),
        href: d.sales_team === 0 && can("members.manage") ? "/settings/members" : null,
      },
    },
  };
  const waiting: WaitingItem[] = Object.entries(tiles).flatMap(([key, b]) =>
    b.ready || !b.waiting ? [] : [{ key, ...b.waiting }],
  );
  if (waiting.length > 0)
    tiles.waiting = { wide: false, ready: true, node: <WaitingTile items={waiting} /> };
  const ready = Object.entries(tiles).filter(([, b]) => b.ready);
  const left = ready.filter(([, b]) => b.wide);
  const right = ready.filter(([, b]) => !b.wide);
  // Keng ekranda ikki mustaqil ustun (yonma-yon plitka balandligi bo'sh joy qoldirmaydi);
  // telefonda bitta ustun — `tiles` dagi muhimlik tartibida.
  const place = ([key, b]: (typeof ready)[number]) => (
    <div
      key={key}
      className="min-w-0 lg:flex-auto"
      style={{ order: Object.keys(tiles).indexOf(key) }}
    >
      {b.node}
    </div>
  );

  return (
    <div
      className={cn(
        "flex flex-col gap-5 pb-6 transition-opacity",
        query.isFetching && "opacity-70",
      )}
    >
      <DirectorHero
        header={
          <Header
            d={d}
            period={period}
            onPeriod={setPeriod}
            currencies={currencies}
            onCurrency={setCurrency}
            rateNote={rateNote}
            prevRange={prevRange}
          />
        }
        metrics={metrics}
        trend={points}
        days={TREND_DAYS[period]}
        group={TREND_GROUP[period]}
        currency={cur}
        loading={trend.isPending}
        radar={d.radar && d.radar.count > 0 ? d.radar : null}
      />

      <DirectorGuide />

      <OnboardingStrip />

      {d.fx_missing.length > 0 ? (
        <Alert variant="warning">
          {t("dashboard.fxMissing", { currencies: d.fx_missing.join(", ") })}
        </Alert>
      ) : null}

      {left.length > 0 ? (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12">
          <div className="contents min-w-0 gap-4 lg:col-span-7 lg:flex lg:flex-col">
            {left.map(place)}
          </div>
          <div className="contents min-w-0 gap-4 lg:col-span-5 lg:flex lg:flex-col">
            {right.map(place)}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">{right.map(place)}</div>
      )}

      {hasStats(d) ? <StatStrip d={d} /> : null}
    </div>
  );
}

/** Ekran plitkasi: ma'lumoti bo'lsa — `node`, bo'lmasa `waiting` ro'yxatga tushadi. */
interface Block {
  wide: boolean;
  ready: boolean;
  node: React.ReactNode;
  waiting?: Omit<WaitingItem, "key">;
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
    <div className="flex flex-col gap-5">
      <Skeleton className="h-[34rem] rounded-3xl" />
      <div className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-96 rounded-2xl lg:col-span-7" />
        <Skeleton className="h-96 rounded-2xl lg:col-span-5" />
      </div>
    </div>
  );
}

/** API davr oxirini ochiq chegara sifatida beradi (keyingi kun 00:00) — oxirgi kun ko'rsatiladi. */
function lastDay(endIso: string): string {
  return new Date(new Date(endIso).getTime() - 1).toISOString();
}
