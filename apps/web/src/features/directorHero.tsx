"use client";

/**
 * Direktor ekranining "pulti": to'q panelda asosiy to'rtta raqam, tanlangan raqam grafigi va
 * tenderlar radari. Panel `dark` sinfi ichida — ranglar tungi rejimda tekshirilgan tokenlardan.
 */
import { Radar as RadarIcon } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Area, Bar, CartesianGrid, ComposedChart, ReferenceDot, XAxis, YAxis } from "recharts";
import type { DirectorRadar, TrendPoint } from "@/api/types";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/states";
import { compact, DeltaPill } from "@/features/analyticsKit";
import {
  ChartEmpty,
  SeriesTable,
  TableToggle,
  TileLink,
  type TrendGroup,
  useGroupHint,
  useTrendLabels,
} from "@/features/directorChartKit";
import {
  RADAR_RINGS,
  type RadarKind,
  type RadarPoint,
  radarPoints,
} from "@/features/directorRadar";
import { CountMoney, useCountUp } from "@/features/directorVisuals";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney, formatNumber } from "@/lib/money";
import { cn } from "@/lib/utils";
import { uzDisplay } from "@/lib/uzTranslit";

export type HeroKey = "revenue" | "cash" | "profit" | "leads";

export interface HeroMetric {
  key: HeroKey;
  label: string;
  help: string;
  /** Davr jami (pul — decimal satr, so'rovlar — son) */
  value: string;
  delta: string | null | undefined;
  /** Raqam ostidagi izoh: "50 ta yopilgan bitim", "Marja: 27%" */
  note: string;
}

const COLOR: Record<HeroKey, string> = {
  revenue: "var(--color-viz-1)",
  cash: "var(--color-viz-2)",
  profit: "var(--color-viz-5)",
  leads: "var(--color-viz-4)",
};

/** Birinchi ochilganda ma'lumoti bor ko'rsatkich tanlanadi (sotuv yo'q bo'lsa — so'rovlar). */
export function firstWithData(keys: readonly HeroKey[], trend: readonly TrendPoint[]): HeroKey {
  return keys.find((k) => trend.some((p) => Number(p[k] ?? 0) !== 0)) ?? keys[0]!;
}

export function DirectorHero({
  header,
  metrics,
  trend,
  days,
  group,
  currency,
  loading,
  radar,
}: {
  header: React.ReactNode;
  metrics: HeroMetric[];
  trend: TrendPoint[];
  days: number;
  group: TrendGroup;
  currency: string;
  loading: boolean;
  radar: DirectorRadar | null;
}) {
  const [picked, setPicked] = React.useState<HeroKey | null>(null);
  const keys = metrics.map((m) => m.key);
  const active = picked && keys.includes(picked) ? picked : firstWithData(keys, trend);
  const metric = metrics.find((m) => m.key === active)!;
  return (
    <section className="dark hero-surface relative overflow-hidden rounded-3xl text-foreground shadow-xl">
      <div className="relative flex flex-col gap-5 p-4 sm:p-6">
        {header}
        <div className={cn("grid gap-6", radar && "xl:grid-cols-[minmax(0,1fr)_22rem]")}>
          <div className="flex min-w-0 flex-col gap-4">
            <MetricTabs
              metrics={metrics}
              active={active}
              onPick={setPicked}
              currency={currency}
              panelId="hero-chart"
            />
            <HeroChart
              id="hero-chart"
              metric={metric}
              trend={trend}
              days={days}
              group={group}
              currency={currency}
              loading={loading}
            />
          </div>
          {radar ? <TenderRadar radar={radar} currency={currency} /> : null}
        </div>
      </div>
    </section>
  );
}

// ═══ To'rtta asosiy raqam — bosilsa, pastdagi grafik almashadi ══════════════════════════════

function MetricTabs({
  metrics,
  active,
  onPick,
  currency,
  panelId,
}: {
  metrics: HeroMetric[];
  active: HeroKey;
  onPick: (k: HeroKey) => void;
  currency: string;
  panelId: string;
}) {
  const { t, lang } = useI18n();
  return (
    // Ustunlar soni ekranga emas, blok kengligiga qarab: radar yonida raqam kesilib qolmasin
    <div className="@container">
      <div
        role="tablist"
        aria-label={t("dashboard.mainResults")}
        className="grid grid-cols-2 gap-2 sm:gap-3 @3xl:grid-cols-4"
      >
        {metrics.map((m) => {
          const on = m.key === active;
          const isMoney = m.key !== "leads";
          return (
            // Izoh belgisi (tugma) tab ichiga kirmaydi: tugma ichida tugma bo'lmaydi
            <div key={m.key} className="relative min-w-0">
              <button
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={panelId}
                onClick={() => onPick(m.key)}
                className={cn(
                  "relative flex size-full min-w-0 flex-col items-start gap-1 overflow-hidden rounded-2xl border px-3 py-3 text-left transition-colors sm:px-4",
                  on
                    ? "border-white/20 bg-white/[0.11]"
                    : "border-white/[0.07] bg-white/[0.04] hover:bg-white/[0.08]",
                )}
              >
                <span className="flex max-w-full items-center gap-2 pr-6 text-xs text-muted-foreground sm:text-sm">
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: COLOR[m.key] }}
                  />
                  <span className="truncate">{m.label}</span>
                </span>
                <span
                  title={isMoney ? formatMoney(m.value, currency, lang) : undefined}
                  className="flex max-w-full items-baseline gap-1.5"
                >
                  <span className="truncate font-display text-2xl font-bold leading-tight tracking-tight 2xl:text-3xl">
                    {isMoney ? (
                      <CountMoney
                        value={m.value}
                        currency={currency}
                        format={(v) => formatNumber(v, lang, 0)}
                      />
                    ) : (
                      <CountInt value={Number(m.value)} />
                    )}
                  </span>
                  {isMoney ? (
                    <span className="text-xs font-medium text-muted-foreground">{currency}</span>
                  ) : null}
                </span>
                <span className="flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {m.delta ? <DeltaPill value={m.delta} /> : null}
                  <span className="truncate">{m.note}</span>
                </span>
                {on ? (
                  <span
                    aria-hidden
                    className="absolute inset-x-0 bottom-0 h-[3px] animate-grow-x"
                    style={{ background: COLOR[m.key] }}
                  />
                ) : null}
              </button>
              <InfoTip text={m.help} className="absolute right-2 top-2.5" />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CountInt({ value }: { value: number }) {
  const { lang } = useI18n();
  return <>{formatNumber(Math.round(useCountUp(value, 1200)), lang, 0)}</>;
}

// ═══ Tanlangan raqam grafigi ════════════════════════════════════════════════════════════════

function HeroChart({
  id,
  metric,
  trend,
  days,
  group,
  currency,
  loading,
}: {
  id: string;
  metric: HeroMetric;
  trend: TrendPoint[];
  days: number;
  group: TrendGroup;
  currency: string;
  loading: boolean;
}) {
  const { t, lang } = useI18n();
  const hint = useGroupHint(days, group);
  const labels = useTrendLabels(group);
  const [table, setTable] = React.useState(false);
  const gradient = React.useId();
  const isMoney = metric.key !== "leads";
  const color = COLOR[metric.key];
  const data = trend.map((p) => ({ day: p.day, value: Number(p[metric.key] ?? 0) }));
  const peak = data.reduce((a, b) => (b.value > a.value ? b : a), { day: "", value: 0 });
  const empty = data.every((p) => !p.value);
  const format = (v: number) =>
    isMoney ? formatMoney(v.toFixed(2), currency, lang) : formatNumber(v, lang, 0);
  const config = { value: { label: metric.label, color } };
  return (
    <div id={id} role="tabpanel" aria-label={metric.label} className="flex flex-1 flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{metric.label}</span> · {hint}
          {!empty ? (
            <>
              {" · "}
              {t("dashboard.hero.peak", {
                v: `${formatNumber(peak.value.toFixed(0), lang, 0)}${isMoney ? ` ${currency}` : ""}`,
                day: labels.point(peak.day),
              })}
            </>
          ) : null}
        </p>
        <TableToggle on={table} onChange={setTable} />
      </div>
      {loading ? (
        <Skeleton className="min-h-64 w-full flex-1" />
      ) : empty ? (
        <ChartEmpty
          className="min-h-64 bg-white/[0.04]"
          text={t(isMoney ? "dashboard.empty.sales" : "dashboard.empty.leads")}
          hint={t(isMoney ? "dashboard.empty.salesHint" : "dashboard.empty.leadsHint")}
          link={{ href: "/deals", label: t("nav.deals") }}
        />
      ) : table ? (
        <SeriesTable
          data={data}
          series={[{ key: "value", label: metric.label, color, total: "" }]}
          group={group}
          format={format}
        />
      ) : (
        // Recharts balandligi ota-element balandligiga teng: o'ng ustun (radar) bilan tekislanadi
        <div className="relative min-h-64 flex-1">
          <div className="absolute inset-0">
            <ChartContainer config={config} className="h-full" label={`${metric.label}. ${hint}`}>
              <ComposedChart data={data} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.7} />
                    <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="day"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={10}
                  minTickGap={group === "day" ? 32 : 16}
                  tickFormatter={labels.axis}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={isMoney ? 72 : 32}
                  allowDecimals={false}
                  // Pastki chegara doim 0; sonlarda kamida 0–4 shkala (butun sonlar).
                  domain={[0, isMoney ? "auto" : (max: number) => Math.max(4, Math.ceil(max))]}
                  tickCount={5}
                  tickFormatter={(v: number) => (isMoney ? compact(v, lang, 2) : String(v))}
                />
                <ChartTooltip
                  cursor={isMoney ? { stroke: "var(--color-ring)", strokeWidth: 1.5 } : undefined}
                  content={
                    <ChartTooltipContent
                      labelFormatter={(v) => labels.point(String(v))}
                      valueFormatter={format}
                    />
                  }
                />
                {isMoney ? (
                  <Area
                    key={metric.key}
                    dataKey="value"
                    type="monotone"
                    stroke={color}
                    strokeWidth={2.5}
                    fill={`url(#${gradient})`}
                    activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--color-card)" }}
                    animationDuration={1100}
                  />
                ) : (
                  // So'rovlar — donali son: chiziq oraliqda yo'q qiymatni ko'rsatib qo'yadi
                  <Bar
                    key={metric.key}
                    dataKey="value"
                    fill={color}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={26}
                    animationDuration={1100}
                  />
                )}
                {isMoney ? (
                  <ReferenceDot
                    x={peak.day}
                    y={peak.value}
                    r={5}
                    fill={color}
                    stroke="var(--color-foreground)"
                    strokeWidth={2}
                  />
                ) : null}
              </ComposedChart>
            </ChartContainer>
          </div>
        </div>
      )}
    </div>
  );
}

// ═══ Tenderlar radari ═══════════════════════════════════════════════════════════════════════

const KIND: Record<RadarKind, { color: string; label: MessageKey }> = {
  best: { color: "var(--color-viz-3)", label: "dashboard.radar.best" },
  participating: { color: "var(--color-viz-2)", label: "dashboard.radar.participating" },
  new: { color: "var(--color-viz-1)", label: "dashboard.radar.new" },
};

function TenderRadar({ radar, currency }: { radar: DirectorRadar; currency: string }) {
  const { t, lang } = useI18n();
  const [active, setActive] = React.useState<RadarPoint | null>(null);
  const points = React.useMemo(() => radarPoints(radar.lots), [radar.lots]);
  const kinds = (Object.keys(KIND) as RadarKind[]).filter((k) => points.some((p) => p.kind === k));
  const daysText = (n: number) =>
    n === 0 ? t("dashboard.radar.today") : t("dashboard.radar.daysLeft", { n });
  const amountText = (v: string | null) =>
    v === null ? t("dashboard.radar.noAmount") : `${compact(Number(v), lang)} ${currency}`;
  // Radarning yozma ko'rinishi: qatnashayotgan va eng mos lotlar (server tartibida)
  const top = radar.lots.slice(0, 3);
  return (
    <div className="flex min-w-0 flex-col gap-4 border-white/10 xl:border-l xl:pl-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
            <RadarIcon className="size-4 text-primary" aria-hidden />
            {t("dashboard.radar.name")}
            <InfoTip text={t("dashboard.radar.nameHelp")} />
          </h2>
          <p className="mt-1 font-display text-2xl font-bold leading-tight tracking-tight">
            {compact(Number(radar.amount), lang)}{" "}
            <span className="text-sm font-medium text-muted-foreground">{currency}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {t("dashboard.radar.openLots", { n: radar.count })}
          </p>
        </div>
        <TileLink href="/tenders">{t("common.viewAll")}</TileLink>
      </div>

      <div className="relative mx-auto aspect-square w-full max-w-72">
        <div aria-hidden className="radar-disc absolute inset-0 rounded-full">
          {RADAR_RINGS.map((ring) => (
            <span
              key={ring.days}
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/12"
              style={{ width: `${ring.r * 100}%`, height: `${ring.r * 100}%` }}
            />
          ))}
          <span className="absolute inset-y-0 left-1/2 w-px bg-white/[0.07]" />
          <span className="absolute inset-x-0 top-1/2 h-px bg-white/[0.07]" />
          <span className="radar-sweep absolute inset-0 rounded-full" />
          <span className="absolute left-1/2 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground" />
        </div>
        {RADAR_RINGS.map((ring) => (
          <span
            key={ring.days}
            aria-hidden
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded bg-[var(--color-ink-deep)]/80 px-1 text-[10px] leading-tight text-muted-foreground"
            style={{ top: `${50 + ring.r * 50}%` }}
          >
            {t("dashboard.radar.daysLeft", { n: ring.days === 30 ? "30+" : ring.days })}
          </span>
        ))}
        {points.map((p) => (
          <Link
            key={p.lot.id}
            href={`/tenders/${p.lot.id}`}
            // Klaviatura uchun pastdagi ro'yxat va "Hammasi" havolasi bor
            tabIndex={-1}
            aria-hidden
            onPointerEnter={() => setActive(p)}
            onPointerLeave={() => setActive(null)}
            className="absolute z-10 grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center hover:z-20"
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
          >
            <span
              className={cn(
                "radar-dot rounded-full transition-transform",
                active?.lot.id === p.lot.id && "scale-125 ring-2 ring-foreground",
              )}
              style={{
                width: p.size,
                height: p.size,
                background: KIND[p.kind].color,
                // Nur birinchi aylanishda nuqtadan o'tganda yonadi
                animationDelay: `${Math.round((p.angle / 360) * 1600)}ms`,
              }}
            />
          </Link>
        ))}
        {active ? (
          <div
            role="status"
            className="pointer-events-none absolute z-30 w-52 rounded-lg border bg-card px-3 py-2 text-xs shadow-xl"
            style={{
              [active.y > 50 ? "bottom" : "top"]:
                `calc(${active.y > 50 ? 100 - active.y : active.y}% + 16px)`,
              left: `clamp(0%, calc(${active.x}% - 6.5rem), calc(100% - 13rem))`,
            }}
          >
            <p className="line-clamp-2 font-medium">{uzDisplay(active.lot.title, lang)}</p>
            <p className="mt-1 text-muted-foreground">
              {amountText(active.lot.amount)} · {daysText(active.lot.days_left)} ·{" "}
              {active.lot.score}/10
            </p>
          </div>
        ) : null}
      </div>

      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {kinds.map((k) => (
          <li key={k} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="size-2.5 rounded-full"
              style={{ background: KIND[k].color }}
            />
            {t(KIND[k].label)}
          </li>
        ))}
      </ul>

      <ul className="divide-y divide-white/10 border-t border-white/10">
        {top.map((lot) => (
          <li key={lot.id}>
            <Link
              href={`/tenders/${lot.id}`}
              className="flex flex-col gap-0.5 py-2 text-sm transition-colors hover:text-primary"
            >
              <span className="truncate" title={uzDisplay(lot.title, lang)}>
                {uzDisplay(lot.title, lang)}
              </span>
              <span className="flex justify-between gap-3 text-xs text-muted-foreground">
                <span className="truncate">{amountText(lot.amount)}</span>
                <span className="shrink-0">
                  {daysText(lot.days_left)} · {lot.score}/10
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
