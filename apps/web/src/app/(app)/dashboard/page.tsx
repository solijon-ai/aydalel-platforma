"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Banknote,
  BriefcaseBusiness,
  ChevronDown,
  CircleCheck,
  Gavel,
  HandCoins,
  Lightbulb,
  Receipt,
  Rocket,
  Stamp,
  TrendingUp,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { api, request, unwrap } from "@/api/client";
import { useResourceAll, useResourceList } from "@/api/hooks";
import type { DirectorData, Page, SourceRow, TrendPoint } from "@/api/types";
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
  ChannelMark,
  CountMoney,
  channelColor,
  Tile,
  TileHeader,
} from "@/features/directorVisuals";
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
import { formatDuration } from "@/lib/duration";
import { formatDate, todayIso } from "@/lib/format";
import { formatMoney, formatNumber, formatRatio, type UiLang } from "@/lib/money";
import { cn } from "@/lib/utils";
import { NAV } from "@/nav/config";
import { findNavItem, isItemVisible } from "@/nav/filter";

/*
 * Direktor ekrani — faqat eng muhimi, yuqoridan pastga:
 *   1) 4 ta asosiy raqam: sotuv, kassa, foyda, muddati o'tgan qarz;
 *   2) "E'tibor bering": qaroringizni kutayotgan ishlar va tavsiyalar (nima → nima qilish);
 *   3) savdo voronkasi va grafik; 4) menejerlar va kanallar;
 *   5) qolgan ko'rsatkichlar yig'ilgan holda (bosilsa ochiladi).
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
/** Grafik guruhlanishi: chorakda — haftalar, yilda — oylar (365 nuqta o'qib bo'lmaydi). */
type TrendGroup = "day" | "week" | "month";
const TREND_GROUP: Record<Period, TrendGroup> = {
  today: "day",
  week: "day",
  month: "day",
  quarter: "week",
  year: "month",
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

function debtTotal(d: DirectorData): number {
  return Object.values(d.debts.aging).reduce<number>((s, v) => s + Number(v ?? 0), 0);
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
      className="inline-flex rounded-full border bg-card p-1 shadow-sm"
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
}: {
  d: DirectorData;
  period: Period;
  onPeriod: (p: Period) => void;
  /** Tanlash mumkin bo'lgan valyutalar (kursi bor); bitta bo'lsa almashtirgich chiqmaydi */
  currencies: string[];
  onCurrency: (c: string) => void;
  /** "1 USD = 12 750 so'm · 28.11.2026" — asosiy valyutadan boshqasi tanlanganda */
  rateNote: string | null;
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
          {rateNote ? ` · ${rateNote}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <GuideButton />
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

// ═══ 1. Asosiy raqamlar ═════════════════════════════════════════════════════════════════════

function KpiCard({
  icon: Icon,
  label,
  help,
  value,
  title,
  delta,
  compare,
  hint,
  link,
  tone = "neutral",
}: {
  icon: LucideIcon;
  label: string;
  help: string;
  value: React.ReactNode;
  /** To'liq qiymat (son uzun bo'lsa kesiladi — sichqoncha bilan ko'rinadi) */
  title?: string;
  delta?: string | null;
  /** Foiz yonida: oldingi davr qiymati yoki "taqqoslash uchun ma'lumot yo'q" */
  compare?: string | null;
  hint?: React.ReactNode;
  link?: { href: string; label: string };
  tone?: "neutral" | "danger" | "success";
}) {
  const tones = {
    neutral: "bg-primary/10 text-primary",
    danger: "bg-destructive/10 text-destructive",
    success: "bg-success/12 text-success",
  };
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground sm:gap-2 sm:text-sm">
          <span
            className={cn(
              "hidden size-8 shrink-0 place-items-center rounded-lg sm:grid",
              tones[tone],
            )}
          >
            <Icon className="size-4" aria-hidden />
          </span>
          <span className="leading-tight">{label}</span>
          <InfoTip text={help} />
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p
          title={title}
          className={cn(
            "min-w-0 truncate font-display text-xl font-bold leading-tight tracking-tight tabular-nums sm:text-2xl 2xl:text-[1.75rem]",
            tone === "danger" && "text-destructive",
          )}
        >
          {value}
        </p>
        {delta !== undefined && delta !== null ? <DeltaPill value={delta} /> : null}
      </div>
      {compare ? (
        <p title={compare} className="-mt-2 truncate text-xs tabular-nums text-muted-foreground">
          {compare}
        </p>
      ) : null}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">{hint}</span>
        {link ? (
          <Link
            href={link.href}
            className="inline-flex shrink-0 items-center gap-1 font-medium text-primary hover:underline"
          >
            {link.label}
            <ArrowRight className="size-3" aria-hidden />
          </Link>
        ) : null}
      </div>
    </section>
  );
}

// ═══ 2. E'tibor bering: qaror kutayotgan ishlar va tavsiyalar ═══════════════════════════════

const RANK = { high: 0, medium: 1, low: 2 } as const;
const MAX_ACTIONS = 6;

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

// ═══ 3. Savdo voronkasi: so'rov → bitim ═══════════════════════════════════════════════════════

function SalesTile({ d }: { d: DirectorData }) {
  const { t, lang } = useI18n();
  const speed =
    d.avg_speed_to_lead_minutes ??
    (d.avg_first_response_seconds !== null ? Math.round(d.avg_first_response_seconds / 60) : null);
  // Me'yor sozlamadan (hisobotlar ekrani bilan bir xil qoida): warn dan oshsa — sariq,
  // escalate dan oshsa — qizil.
  const norm = d.speed_norm ?? { warn: 5, escalate: 15 };
  const speedTone: "warn" | "danger" | undefined =
    speed === null
      ? undefined
      : speed > norm.escalate
        ? "danger"
        : speed > norm.warn
          ? "warn"
          : undefined;
  const stats: {
    label: string;
    help: string;
    value: string;
    tone?: "warn" | "danger";
    title?: string;
  }[] = [
    {
      label: t("dashboard.avgDeal"),
      help: t("dashboard.help.won"),
      value: d.totals.avg_deal ? compact(Number(d.totals.avg_deal), lang) : "—",
    },
    {
      label: t("dashboard.openPipeline"),
      help: t("dashboard.help.openPipeline"),
      value: compact(Number(d.open_pipeline.amount), lang),
    },
    {
      label: t("dashboard.speedToLead"),
      help: t("dashboard.help.response"),
      value: speed === null ? "—" : formatDuration(speed, lang),
      tone: speedTone,
      title: t("dashboard.speedNorm", {
        warn: formatDuration(norm.warn, lang),
        escalate: formatDuration(norm.escalate, lang),
      }),
    },
  ];
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.focus.salesTitle")}
        hint={t("dashboard.focus.salesHint")}
        action={
          <Link
            href="/deals"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            {t("common.viewAll")}
            <ArrowRight className="size-3" aria-hidden />
          </Link>
        }
      />
      <div className="flex flex-1 flex-col gap-4 px-5 pb-5">
        <div className="flex items-center gap-2">
          <div className="flex-1 rounded-xl bg-muted/60 px-4 py-3">
            <p className="truncate text-xs text-muted-foreground">{t("dashboard.leads")}</p>
            <p className="mt-0.5 font-display text-2xl font-bold tabular-nums">
              {formatNumber(d.totals.leads, lang, 0)}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-0.5 px-1">
            <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
              {formatRatio(d.totals.conversion, lang, 0)}
            </span>
          </div>
          <div className="flex-1 rounded-xl bg-success/10 px-4 py-3">
            <p className="truncate text-xs text-muted-foreground">{t("dashboard.won")}</p>
            <p className="mt-0.5 font-display text-2xl font-bold tabular-nums">
              {formatNumber(d.totals.won, lang, 0)}
            </p>
          </div>
        </div>
        {d.totals.conversion !== null && d.totals.conversion !== undefined ? (
          <p className="text-xs text-muted-foreground">
            {t("dashboard.focus.conversionLine", { v: formatRatio(d.totals.conversion, lang, 0) })}
          </p>
        ) : null}
        <dl className="mt-auto grid grid-cols-3 gap-2">
          {stats.map((s) => (
            <div key={s.label} className="min-w-0 rounded-xl border px-3 py-2.5">
              <dt className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <span className="truncate">{s.label}</span>
                <InfoTip text={s.help} />
              </dt>
              <dd
                title={s.title ? `${s.value} · ${s.title}` : s.value}
                className={cn(
                  "mt-0.5 truncate font-semibold tabular-nums",
                  s.tone === "warn" && "text-[oklch(0.55_0.13_75)] dark:text-warning",
                  s.tone === "danger" && "text-destructive",
                )}
              >
                {s.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Tile>
  );
}

// ═══ Grafik: sotuv va kassa (yoki so'rovlar va bitimlar) ═══════════════════════════════════════════════════

const UI_LOCALE: Record<UiLang, string> = {
  uz: "uz-Latn-UZ",
  ru: "ru-RU",
  en: "en-GB",
  zh: "zh-CN",
};

/** Oy nomi: "dek 2026" (o'q) yoki "dekabr 2026" (izoh). Sana — "YYYY-MM-DD" (oy boshi). */
function monthLabel(day: string, lang: UiLang, long: boolean): string {
  const [y, m] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, 1));
  try {
    return new Intl.DateTimeFormat(UI_LOCALE[lang], {
      month: long ? "long" : "short",
      year: long ? "numeric" : "2-digit",
      timeZone: "UTC",
    }).format(date);
  } catch {
    return `${String(m).padStart(2, "0")}.${y}`;
  }
}

/** "YYYY-MM-DD" + n kun (UTC, vaqt zonasisiz). */
function addDaysIso(day: string, n: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

function TrendTile({
  days,
  group,
  trend,
  loading,
}: {
  days: number;
  group: TrendGroup;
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
  const title = t(
    group === "week"
      ? "dashboard.trendWeekly"
      : group === "month"
        ? "dashboard.trendMonthly"
        : "dashboard.trend",
  );
  const hint =
    group === "week"
      ? t("dashboard.trendHintWeek", { n: days })
      : group === "month"
        ? t("dashboard.trendHintMonth", { n: Math.round(days / 30.4) })
        : t("dashboard.trendHint2", { n: days });
  const tick = (v: string) =>
    group === "month" ? monthLabel(v, lang, false) : formatDate(v, lang).slice(0, 5);
  const tooltipLabel = (v: string) =>
    group === "month"
      ? monthLabel(v, lang, true)
      : group === "week"
        ? `${formatDate(v, lang).slice(0, 5)} — ${formatDate(addDaysIso(v, 6), lang).slice(0, 5)}`
        : formatDate(v, lang);
  const config = {
    revenue: { label: t("dashboard.revenue"), color: "var(--color-chart-1)" },
    cash: { label: t("dashboard.cashIn"), color: "var(--color-chart-2)" },
    leads: { label: t("dashboard.leads"), color: "var(--color-chart-3)" },
    won: { label: t("dashboard.won"), color: "var(--color-chart-4)" },
  } satisfies ChartConfig;
  const keys = mode === "money" ? (["revenue", "cash"] as const) : (["leads", "won"] as const);
  // Hamma nuqta nol bo'lsa — tekis chiziq o'rniga "ma'lumot yo'q".
  const empty = data.every((p) => keys.every((k) => !p[k]));
  return (
    <Tile className="h-full">
      <TileHeader
        title={title}
        hint={hint}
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
          <Skeleton className="h-[240px] w-full" />
        ) : data.length === 0 ? (
          <EmptyState title={t("dashboard.noTrend")} />
        ) : empty ? (
          <EmptyState title={t("dashboard.focus.noData")} />
        ) : (
          <ChartContainer config={config} className="h-[240px]" label={t("dashboard.trend")}>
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
                minTickGap={group === "day" ? 32 : 16}
                tickFormatter={tick}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={mode === "money" ? 50 : 32}
                allowDecimals={false}
                // Pastki chegara doim 0; kichik sonlarda ham kamida 0–4 shkala (butun sonlar).
                domain={[0, (max: number) => Math.max(mode === "money" ? 1 : 4, Math.ceil(max))]}
                tickCount={5}
                tickFormatter={(v: number) => (mode === "money" ? compact(v, lang) : String(v))}
              />
              <ChartTooltip
                cursor={{ stroke: "var(--color-border)", strokeWidth: 1.5 }}
                content={
                  <ChartTooltipContent
                    labelFormatter={(v) => tooltipLabel(String(v))}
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

// ═══ Kanallar: pul qayerdan keladi ═══════════════════════════════════════════════════════════════════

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
    .slice(0, 5);
  const max = Math.max(1, ...sorted.map((s) => Math.max(Number(s.revenue), Number(s.spend))));
  return (
    <Tile className="h-full">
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
        <p className="mx-5 mb-5 mt-2 rounded-xl bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
          {t("dashboard.focus.noData")}
        </p>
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

// ═══ Menejerlar: kim qancha sotdi ═════════════════════════════════════════════════════════════

function TeamTile({
  rows,
  currency,
  salesTeam,
}: {
  rows: DirectorData["by_owner"];
  currency: string;
  /** Bitim yuritadigan xodimlar soni (server); 0 — menejer yo'q */
  salesTeam: number | null | undefined;
}) {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const sorted = [...rows]
    .filter((o) => Number(o.revenue) > 0 || o.won > 0)
    .sort((a, b) => Number(b.revenue) - Number(a.revenue))
    .slice(0, 5);
  const max = Math.max(1, ...sorted.map((o) => Number(o.revenue)));
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.team")}
        hint={t("dashboard.teamHint")}
        help={<InfoTip text={t("dashboard.help.managers")} />}
        action={
          <Link
            href="/kpi"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            {t("common.viewAll")}
            <ArrowRight className="size-3" aria-hidden />
          </Link>
        }
      />
      {sorted.length === 0 && salesTeam === 0 ? (
        // Menejer yo'q — umumiy "ma'lumot yo'q" emas, nima qilish kerakligi.
        <div className="mx-5 mb-5 mt-2 flex flex-col items-center gap-2 rounded-xl bg-muted/50 px-4 py-6 text-center">
          <UserPlus className="size-6 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium">{t("dashboard.team.noManagers")}</p>
          <p className="text-xs text-muted-foreground">{t("dashboard.team.noManagersHint")}</p>
          {can("members.manage") ? (
            <Link
              href="/settings/members"
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              {t("dashboard.team.addMember")}
              <ArrowRight className="size-3" aria-hidden />
            </Link>
          ) : null}
        </div>
      ) : sorted.length === 0 ? (
        <p className="mx-5 mb-5 mt-2 rounded-xl bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
          {t("dashboard.focus.noData")}
        </p>
      ) : (
        <ol className="flex flex-col gap-4 px-5 pb-5 pt-2">
          {sorted.map((o, i) => (
            <li key={o.owner_id ?? `o-${i}`} className="flex items-center gap-3">
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums",
                  i === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-sm font-medium">{o.name ?? "—"}</span>
                  <Money
                    value={o.revenue}
                    currency={currency}
                    className="shrink-0 text-sm font-semibold"
                  />
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${(Number(o.revenue) / max) * 100}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("dashboard.wonDeals", { n: o.won })} ·{" "}
                  {t("dashboard.convShort", { v: formatRatio(o.conversion, lang, 0) })}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Tile>
  );
}

// ═══ Boshqa ko'rsatkichlar (yig'ilgan) ══════════════════════════════════════════════════════

function MoreMetrics({ d }: { d: DirectorData }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  const cur = d.currency;
  const items: { label: string; help: string; value: React.ReactNode }[] = [
    ...(d.net_profit !== undefined && d.net_profit !== null
      ? [
          {
            label: t("dashboard.netProfit"),
            help: t("dashboard.help.netProfit"),
            value: <Money value={d.net_profit} currency={cur} />,
          },
        ]
      : []),
    {
      label: t("dashboard.expenses"),
      help: t("dashboard.help.expenses"),
      value: <Money value={d.expenses} currency={cur} />,
    },
    {
      label: t("dashboard.adSpend"),
      help: t("dashboard.help.adSpend"),
      value: <Money value={d.ad_spend} currency={cur} />,
    },
    {
      label: t("dashboard.cac"),
      help: t("dashboard.help.adSpend"),
      value: formatMoney(d.cac, cur, lang),
    },
    {
      label: t("dashboard.newCustomers"),
      help: t("reports.help.newCustomers"),
      value: formatNumber(d.new_customers, lang, 0),
    },
  ];
  return (
    <section className="rounded-2xl border bg-card shadow-card">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
      >
        <span>
          <span className="block text-[15px] font-semibold tracking-tight">
            {t("dashboard.otherMetrics")}
          </span>
          <span className="block text-xs text-muted-foreground">
            {t("dashboard.focus.moreHint")}
          </span>
        </span>
        <ChevronDown
          className={cn("size-5 text-muted-foreground transition-transform", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {open ? (
        <dl
          id={id}
          className="grid grid-cols-2 gap-3 border-t px-5 py-4 md:grid-cols-3 xl:grid-cols-5"
        >
          {items.map((it) => (
            <div key={it.label} className="min-w-0">
              <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className="truncate">{it.label}</span>
                <InfoTip text={it.help} />
              </dt>
              <dd className="mt-1 truncate font-display text-lg font-bold tabular-nums">
                {it.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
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
  const cur = d.currency;
  const margin = canViewMargin && d.totals.profit !== undefined && d.totals.profit !== null;
  const money = (v: string, c: string) => formatMoney(v, c, lang);
  const overdue = overdueTotal(d);
  // "+12%" yonida: oldingi davr qiymati; oldingi davr nol bo'lsa — taqqoslab bo'lmaydi.
  const prev = d.compare.previous;
  const prevRange = prev
    ? `${formatDate(prev.start, lang).slice(0, 5)}–${formatDate(lastDay(prev.end), lang).slice(0, 5)}`
    : "";
  const compareText = (delta: string | null | undefined, value: string | null | undefined) =>
    !prev
      ? null
      : delta === null || delta === undefined || value === null || value === undefined
        ? t("dashboard.compare.none")
        : t("dashboard.compare.prev", { range: prevRange, value: money(value, cur) });

  return (
    <div
      className={cn(
        "flex flex-col gap-5 pb-6 transition-opacity",
        query.isFetching && "opacity-70",
      )}
    >
      <Header
        d={d}
        period={period}
        onPeriod={setPeriod}
        currencies={currencies}
        onCurrency={setCurrency}
        rateNote={rateNote}
      />

      <OnboardingStrip />

      <DirectorGuide />

      {d.fx_missing.length > 0 ? (
        <Alert variant="warning">
          {t("dashboard.fxMissing", { currencies: d.fx_missing.join(", ") })}
        </Alert>
      ) : null}

      {/* 1. Asosiy raqamlar */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          icon={TrendingUp}
          label={t("dashboard.revenue")}
          help={t("dashboard.help.revenue")}
          value={<CountMoney value={d.totals.revenue} currency={cur} format={money} />}
          title={money(d.totals.revenue, cur)}
          delta={d.compare.revenue}
          compare={compareText(d.compare.revenue, prev?.revenue)}
          hint={t("dashboard.wonDeals", { n: d.totals.won })}
        />
        <KpiCard
          icon={Banknote}
          label={t("dashboard.cashIn")}
          help={t("dashboard.help.cash")}
          value={<CountMoney value={d.cash_in} currency={cur} format={money} />}
          title={money(d.cash_in, cur)}
          delta={d.compare.cash_in}
          compare={compareText(d.compare.cash_in, prev?.cash_in)}
          hint={t("dashboard.focus.collected", {
            v: formatRatio(String(share(d.cash_in, d.totals.revenue)), lang, 0),
          })}
        />
        {margin ? (
          <KpiCard
            icon={HandCoins}
            label={t("dashboard.profit")}
            help={t("dashboard.help.profit")}
            value={<CountMoney value={d.totals.profit} currency={cur} format={money} />}
            title={money(d.totals.profit ?? "0", cur)}
            delta={d.compare.profit}
            compare={compareText(d.compare.profit, prev?.profit)}
            hint={`${t("dashboard.margin")}: ${formatRatio(d.totals.margin, lang)}`}
            tone="success"
          />
        ) : (
          <KpiCard
            icon={BriefcaseBusiness}
            label={t("dashboard.openPipeline")}
            help={t("dashboard.help.openPipeline")}
            value={<CountMoney value={d.open_pipeline.amount} currency={cur} format={money} />}
            title={money(d.open_pipeline.amount, cur)}
            hint={t("dashboard.focus.openDeals", { n: d.open_pipeline.count })}
          />
        )}
        <KpiCard
          icon={Receipt}
          label={t("dashboard.overdueDebt")}
          help={t("dashboard.help.debts")}
          value={<CountMoney value={String(overdue)} currency={cur} format={money} />}
          title={money(String(overdue), cur)}
          hint={t("dashboard.focus.debtTotal", {
            amount: compact(debtTotal(d), lang),
          })}
          link={{ href: "/money/debts", label: t("common.viewAll") }}
          tone={overdue > 0 ? "danger" : "neutral"}
        />
      </div>

      {/* 2. Nima qilish kerak + savdo voronkasi */}
      <div className="grid items-stretch gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <FocusTile d={d} />
        </div>
        <div className="lg:col-span-5">
          <SalesTile d={d} />
        </div>
      </div>

      {/* 3. Grafik */}
      <TrendTile
        days={TREND_DAYS[period]}
        group={TREND_GROUP[period]}
        trend={points}
        loading={trend.isPending}
      />

      {/* 4. Menejerlar va kanallar */}
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <TeamTile rows={d.by_owner} currency={cur} salesTeam={d.sales_team} />
        <ChannelsTile rows={d.by_source} currency={cur} margin={Boolean(margin)} />
      </div>

      {/* 5. Qolgani — bosilsa ochiladi */}
      <MoreMetrics d={d} />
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
    <div className="flex flex-col gap-5">
      <Skeleton className="h-16 rounded-2xl" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-80 rounded-2xl lg:col-span-7" />
        <Skeleton className="h-80 rounded-2xl lg:col-span-5" />
      </div>
    </div>
  );
}

/** API davr oxirini ochiq chegara sifatida beradi (keyingi kun 00:00) — oxirgi kun ko'rsatiladi. */
function lastDay(endIso: string): string {
  return new Date(new Date(endIso).getTime() - 1).toISOString();
}
