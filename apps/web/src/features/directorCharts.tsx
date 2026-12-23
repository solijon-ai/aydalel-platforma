"use client";

/**
 * Direktor ekranining diagrammalari: voronka, kanallar (halqa), kirim-chiqim, qarz muddati,
 * oylik reja, jamoa. Faqat ko'rsatish: raqamlar serverdan tayyor keladi.
 * Umumiy bo'laklar va rang qoidalari — `directorChartKit.tsx`.
 */
import Link from "next/link";
import * as React from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import type { DirectorData, SourceRow, TrendPoint } from "@/api/types";
import { Money } from "@/components/data/display";
import { useMonthLabel } from "@/components/ui/calendar";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/states";
import { belowOne, compact } from "@/features/analyticsKit";
import { channelSlices, type Slice } from "@/features/directorChannels";
import {
  AGING_COLOR,
  agingRows,
  BarRow,
  ChartEmpty,
  Legend,
  type Series,
  SeriesTable,
  TableToggle,
  TileLink,
  Toggle,
  type TrendGroup,
  useGroupHint,
  useTrendLabels,
} from "@/features/directorChartKit";
import { Tile, TileHeader, useCountUp } from "@/features/directorVisuals";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { sumStrings } from "@/lib/decimal";
import { formatDuration } from "@/lib/duration";
import { formatMoney, formatNumber, formatRatio } from "@/lib/money";
import { cn, localized } from "@/lib/utils";

// ═══ Savdo voronkasi: davrdagi so'rovlar yo'li va ochiq bitimlar bosqichlari ════════════════

const FUNNEL_W = 1000;
const FUNNEL_H = 150;

/** Voronka "oqimi": har ustun markazida balandlik = soni, oraliq silliq torayadi. */
function funnelPath(shares: readonly number[], scale: number): string {
  const step = FUNNEL_W / shares.length;
  const mid = FUNNEL_H / 2;
  // Nol bosqich ham ingichka iz bo'lib ko'rinadi — oqim uzilib qolmaydi
  const half = shares.map((v) => Math.max(1.5, v * mid * scale));
  const flat = step * 0.22;
  const cx = (i: number) => step * (i + 0.5);
  const side = (dir: 1 | -1) => {
    const y = (i: number) => mid + dir * half[i]!;
    const order = dir === -1 ? half.map((_, i) => i) : half.map((_, i) => half.length - 1 - i);
    return order
      .map((i, n) => {
        const from =
          dir === -1
            ? i === 0
              ? 0
              : cx(i) - flat
            : i === half.length - 1
              ? FUNNEL_W
              : cx(i) + flat;
        const to =
          dir === -1
            ? i === half.length - 1
              ? FUNNEL_W
              : cx(i) + flat
            : i === 0
              ? 0
              : cx(i) - flat;
        if (n === 0) return `${dir === -1 ? "M" : "L"} ${from} ${y(i)} L ${to} ${y(i)}`;
        const prev = order[n - 1]!;
        const start = dir === -1 ? cx(prev) + flat : cx(prev) - flat;
        const bend = (start + from) / 2;
        return `C ${bend} ${y(prev)} ${bend} ${y(i)} ${from} ${y(i)} L ${to} ${y(i)}`;
      })
      .join(" ");
  };
  return `${side(-1)} ${side(1)} Z`;
}

export function FunnelTile({ d }: { d: DirectorData }) {
  const { t, te, lang } = useI18n();
  const speed =
    d.avg_speed_to_lead_minutes ??
    (d.avg_first_response_seconds !== null ? Math.round(d.avg_first_response_seconds / 60) : null);
  // Me'yor sozlamadan (hisobotlar ekrani bilan bir xil qoida): warn dan oshsa — sariq,
  // escalate dan oshsa — qizil.
  const norm = d.speed_norm ?? { warn: 5, escalate: 15 };
  const speedClass =
    speed === null || speed <= norm.warn
      ? "text-foreground"
      : speed > norm.escalate
        ? "text-destructive"
        : "text-[oklch(0.55_0.13_75)] dark:text-warning";
  const steps = d.funnel?.stages ?? [];
  const top = Math.max(1, ...steps.map((s) => s.count));
  const shares = steps.map((s) => s.count / top);
  const stages = (d.open_pipeline.stages ?? []).filter((s) => s.count > 0);
  const max = Math.max(1, ...stages.map((s) => s.count));
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.focus.salesTitle")}
        hint={t("dashboard.funnel.hint")}
        help={<InfoTip text={t("dashboard.funnel.help")} />}
        action={<TileLink href="/sales/funnel">{t("dashboard.allReports")}</TileLink>}
      />
      <div className="flex flex-1 flex-col gap-4 px-5 pb-5 pt-1">
        {steps.length > 0 ? (
          <div className="relative flex min-h-56 flex-1 flex-col">
            <ol
              className="relative z-10 grid flex-1 divide-x divide-border/70"
              style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
            >
              {steps.map((s) => {
                const narrow = s.code === d.funnel?.bottleneck;
                return (
                  <li key={s.code} className="flex min-w-0 flex-col justify-between px-1 sm:px-3">
                    <div>
                      <p className="font-display text-xl font-bold leading-tight sm:text-2xl">
                        {formatNumber(s.count, lang, 0)}
                      </p>
                      <p className="break-words text-[10.5px] leading-tight tracking-tight text-muted-foreground sm:text-xs sm:tracking-normal">
                        {te("funnelStage", s.code)}
                      </p>
                    </div>
                    <p className="flex min-h-5 flex-wrap items-center gap-1 text-xs">
                      {s.rate !== null ? (
                        <span
                          title={t("dashboard.funnel.rate")}
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-semibold tabular-nums",
                            narrow
                              ? "bg-destructive/12 text-destructive"
                              : "bg-muted text-foreground",
                          )}
                        >
                          {formatRatio(s.rate, lang, 0)}
                        </span>
                      ) : null}
                      {narrow ? (
                        <span className="text-destructive">{t("funnel.bottleneck")}</span>
                      ) : null}
                    </p>
                  </li>
                );
              })}
            </ol>
            <svg
              aria-hidden
              viewBox={`0 0 ${FUNNEL_W} ${FUNNEL_H}`}
              preserveAspectRatio="none"
              className="absolute inset-x-0 bottom-9 top-[4.5rem] h-[calc(100%-6.75rem)] w-full animate-grow-x"
            >
              {[1, 0.7, 0.4].map((scale, i) => (
                <path
                  key={scale}
                  d={funnelPath(shares, scale)}
                  fill="var(--color-viz-1)"
                  fillOpacity={[0.22, 0.38, 0.75][i]}
                />
              ))}
            </svg>
          </div>
        ) : null}
        {stages.length > 0 ? (
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              {t("dashboard.funnel.open")}
            </p>
            <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {stages.map((s, i) => (
                <li key={s.stage_id}>
                  <BarRow
                    label={localized(s.name, lang)}
                    value={s.count}
                    share={s.count / max}
                    color="var(--color-viz-1)"
                    delay={i * 60}
                    aside={
                      Number(s.amount) > 0
                        ? `${compact(Number(s.amount), lang)} ${d.currency}`
                        : undefined
                    }
                  />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-auto flex flex-wrap justify-between gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
          <span>
            {t("dashboard.openPipeline")}:{" "}
            <b className="font-semibold text-foreground">{d.open_pipeline.count}</b>
            {Number(d.open_pipeline.amount) > 0
              ? ` · ${formatMoney(d.open_pipeline.amount, d.currency, lang)}`
              : ""}
          </span>
          <span
            title={t("dashboard.speedNorm", {
              warn: formatDuration(norm.warn, lang),
              escalate: formatDuration(norm.escalate, lang),
            })}
          >
            {t("dashboard.speedToLead")}:{" "}
            <b className={cn("font-semibold", speedClass)}>
              {speed === null ? "—" : formatDuration(speed, lang)}
            </b>
          </span>
        </div>
      </div>
    </Tile>
  );
}

// ═══ Kanallar: so'rov va pul qayerdan keladi ════════════════════════════════════════════════

export function ChannelsTile({
  rows,
  currency,
  margin,
}: {
  rows: SourceRow[];
  currency: string;
  margin: boolean;
}) {
  const { t, te, lang } = useI18n();
  const [picked, setPicked] = React.useState<"revenue" | "leads" | null>(null);
  const slices = channelSlices(rows, {
    unknown: te("sourceChannel", "unknown"),
    other: te("sourceChannel", "other"),
  });
  const hasRevenue = slices.some((s) => Number(s.revenue) > 0);
  const mode = picked ?? (hasRevenue ? "revenue" : "leads");
  const byRevenue = mode === "revenue";
  const valueOf = (s: Slice) => (byRevenue ? Number(s.revenue) : s.leads);
  const total = slices.reduce((n, s) => n + valueOf(s), 0);
  const shareOf = (s: Slice) =>
    total > 0 ? formatRatio(String(valueOf(s) / total), lang, 0) : "—";
  const valueText = (s: Slice) =>
    byRevenue ? formatMoney(s.revenue, currency, lang) : formatNumber(s.leads, lang, 0);
  const config: ChartConfig = Object.fromEntries(
    slices.map((s) => [s.key, { label: s.name, color: s.color }]),
  );
  const pie = slices.filter((s) => valueOf(s) > 0).map((s) => ({ ...s, value: valueOf(s) }));
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.channels.title")}
        hint={t("dashboard.channels.hint")}
        help={<InfoTip text={t("dashboard.help.sources")} />}
        action={
          <Toggle
            label={t("dashboard.channels.title")}
            value={mode}
            onChange={setPicked}
            options={[
              { key: "leads", label: t("dashboard.leads") },
              { key: "revenue", label: t("dashboard.revenue") },
            ]}
          />
        }
      />
      <div className="flex flex-1 flex-col px-5 pb-5 pt-1">
        {slices.length === 0 ? (
          <ChartEmpty text={t("dashboard.empty.leads")} hint={t("dashboard.empty.leadsHint")} />
        ) : (
          <div className="flex flex-1 flex-col items-center gap-5 sm:flex-row sm:gap-6">
            <div className="relative size-48 shrink-0">
              <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                <span className="font-display text-xl font-bold leading-tight">
                  {byRevenue
                    ? compact(Number(sumStrings(slices.map((s) => s.revenue))), lang)
                    : formatNumber(total, lang, 0)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {byRevenue ? currency : t("dashboard.leads")}
                </span>
              </div>
              {pie.length > 0 ? (
                <ChartContainer
                  config={config}
                  className="h-48"
                  label={pie.map((s) => `${s.name}: ${shareOf(s)}`).join(", ")}
                >
                  <PieChart>
                    <ChartTooltip
                      content={<SliceTooltip valueText={valueText} shareText={shareOf} />}
                    />
                    <Pie
                      data={pie}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={64}
                      outerRadius={92}
                      startAngle={90}
                      endAngle={-270}
                      stroke="var(--color-card)"
                      strokeWidth={pie.length > 1 ? 2 : 0}
                      animationDuration={900}
                    >
                      {pie.map((s) => (
                        <Cell key={s.key} fill={s.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ChartContainer>
              ) : (
                <div aria-hidden className="size-48 p-1">
                  <div className="size-full rounded-full border-[28px] border-muted" />
                </div>
              )}
            </div>
            <ul className="w-full min-w-0 flex-1 divide-y">
              {slices.map((s) => (
                <li key={s.key} className="flex items-start gap-2.5 py-2 first:pt-0 last:pb-0">
                  <span
                    aria-hidden
                    className="mt-1.5 size-2.5 shrink-0 rounded-[3px]"
                    style={{ background: s.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm" title={s.name}>
                      {s.name}
                    </p>
                    <p className="flex flex-wrap gap-x-2.5 text-xs text-muted-foreground">
                      <span>{t("dashboard.channelLine", { leads: s.leads, won: s.won })}</span>
                      {Number(s.spend) > 0 ? (
                        <span>
                          {t("dashboard.adSpend")}: {formatMoney(s.spend, currency, lang)}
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
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="text-sm font-semibold">{valueText(s)}</p>
                    <p className="text-xs text-muted-foreground">{shareOf(s)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Tile>
  );
}

/** Halqa izohi: manba nomi, qiymati va ulushi. */
function SliceTooltip({
  active,
  payload,
  valueText,
  shareText,
}: {
  active?: boolean;
  payload?: readonly { payload?: Slice }[];
  valueText: (s: Slice) => string;
  shareText: (s: Slice) => string;
}) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div className="rounded-lg border bg-card px-3 py-2 text-xs shadow-xl">
      <p className="flex items-center gap-2 whitespace-nowrap text-muted-foreground">
        <span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: item.color }} />
        {item.name}
      </p>
      <p className="mt-0.5 whitespace-nowrap font-semibold">
        {valueText(item)} · {shareText(item)}
      </p>
    </div>
  );
}

// ═══ Kirim va chiqim ════════════════════════════════════════════════════════════════════════

interface TrendProps {
  days: number;
  group: TrendGroup;
  trend: TrendPoint[];
  currency: string;
  loading: boolean;
}

export function CashflowTile({ days, group, trend, currency, loading }: TrendProps) {
  const { t, lang } = useI18n();
  const hint = useGroupHint(days, group);
  const labels = useTrendLabels(group);
  const [table, setTable] = React.useState(false);
  const data = trend.map((p) => ({
    day: p.day,
    cash: Number(p.cash),
    out: -Number(p.outflow),
    net: Number(p.cash) - Number(p.outflow),
  }));
  const config = {
    cash: { label: t("dashboard.cashflow.in"), color: "var(--color-viz-2)" },
    out: { label: t("dashboard.cashflow.out"), color: "var(--color-viz-3)" },
    net: { label: t("dashboard.cashflow.net"), color: "var(--color-foreground)" },
  } satisfies ChartConfig;
  const total = (values: string[]) => formatMoney(sumStrings(values), currency, lang);
  const cashIn = sumStrings(trend.map((p) => p.cash));
  const outflow = sumStrings(trend.map((p) => p.outflow));
  const series: Series[] = [
    { ...config.cash, key: "cash", total: total([cashIn]) },
    { ...config.out, key: "out", total: total([outflow]) },
    { ...config.net, key: "net", total: total([cashIn, `-${outflow}`]) },
  ];
  // Chiqim grafikda pastga chizish uchun manfiy — izoh va jadvalda musbat son
  const format = (v: number, key?: string) =>
    formatNumber((key === "out" ? Math.abs(v) : v).toFixed(2), lang, 2);
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.cashflow.title")}
        hint={hint}
        help={<InfoTip text={t("dashboard.cashflow.help")} />}
        action={
          <div className="flex shrink-0 items-center gap-1">
            <TileLink href="/money/overview">{t("dashboard.allReports")}</TileLink>
            <TableToggle on={table} onChange={setTable} />
          </div>
        }
      />
      <Legend series={series} />
      <div className="flex flex-1 flex-col px-3 pb-4 pt-2 sm:px-5">
        {loading ? (
          <Skeleton className="h-[280px] w-full" />
        ) : table ? (
          <SeriesTable data={data} series={series} group={group} format={format} />
        ) : (
          <ChartContainer
            config={config}
            className="h-[280px]"
            label={t("dashboard.cashflow.title")}
          >
            <ComposedChart
              data={data}
              stackOffset="sign"
              barCategoryGap="34%"
              margin={{ top: 10, right: 10, bottom: 0, left: 0 }}
            >
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tickMargin={10}
                minTickGap={12}
                tickFormatter={labels.axis}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={66}
                tickCount={5}
                tickFormatter={(v: number) => compact(Math.abs(v), lang, 2)}
              />
              <ReferenceLine y={0} stroke="var(--color-muted-foreground)" strokeOpacity={0.6} />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(v) => labels.point(String(v))}
                    valueFormatter={format}
                  />
                }
              />
              <Bar
                dataKey="cash"
                stackId="flow"
                fill={config.cash.color}
                radius={[4, 4, 0, 0]}
                maxBarSize={34}
                animationDuration={900}
              />
              {/* Manfiy ustunda "yuqori" burchak — pastki uchi */}
              <Bar
                dataKey="out"
                stackId="flow"
                fill={config.out.color}
                radius={[4, 4, 0, 0]}
                maxBarSize={34}
                animationDuration={900}
              />
              <Line
                dataKey="net"
                type="monotone"
                stroke={config.net.color}
                strokeWidth={2}
                dot={{ r: 4, fill: "var(--color-card)", strokeWidth: 2 }}
                animationDuration={1100}
              />
            </ComposedChart>
          </ChartContainer>
        )}
      </div>
    </Tile>
  );
}

// ═══ Qarzlar: muddati bo'yicha ══════════════════════════════════════════════════════════════

export function DebtsTile({ d }: { d: DirectorData }) {
  const { t, te, lang } = useI18n();
  const rows = agingRows(d.debts.aging);
  const max = Math.max(...rows.map((r) => r.value));
  const late = d.debts.top.filter((r) => Number(r.overdue) > 0).slice(0, 3);
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.debts")}
        hint={t("dashboard.debtsHint")}
        help={<InfoTip text={t("dashboard.help.debts")} />}
        action={<TileLink href="/money/debts">{t("common.viewAll")}</TileLink>}
      />
      <div className="flex flex-1 flex-col gap-4 px-5 pb-5 pt-1">
        <ul className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <li key={r.key}>
              <BarRow
                label={te("aging", r.key)}
                value={formatMoney(r.raw, d.currency, lang)}
                share={r.value / max}
                color={AGING_COLOR[r.key]}
                delay={i * 60}
              />
            </li>
          ))}
        </ul>
        {late.length > 0 ? (
          <ul className="mt-auto divide-y border-t">
            {late.map((r) => (
              <li key={r.contact_id}>
                <Link
                  href={`/contacts/${r.contact_id}`}
                  className="flex items-baseline justify-between gap-3 py-2 text-sm hover:text-primary"
                >
                  <span className="min-w-0 truncate">{r.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {t("dashboard.daysOverdue", { n: r.days })} ·{" "}
                    <Money
                      value={r.overdue}
                      currency={d.currency}
                      className="font-semibold tabular-nums text-foreground"
                    />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Tile>
  );
}

// ═══ Oylik reja ═════════════════════════════════════════════════════════════════════════════

const ARC = { r: 82, w: 14, cx: 100, cy: 98 };

/** Yarim doira yoyi, 0..1 (chapdan o'ngga). */
function arcPath(to: number): string {
  const a = Math.PI * (1 - to);
  const end = `${ARC.cx + ARC.r * Math.cos(a)} ${ARC.cy - ARC.r * Math.sin(a)}`;
  return `M ${ARC.cx - ARC.r} ${ARC.cy} A ${ARC.r} ${ARC.r} 0 0 1 ${end}`;
}

export function PlanTile({
  plan,
  currency,
}: {
  plan: NonNullable<DirectorData["plan"]>;
  currency: string;
}) {
  const { t, lang } = useI18n();
  const monthLabel = useMonthLabel();
  const target = Number(plan.target);
  const done = target > 0 ? Number(plan.fact) / target : 0;
  const expected = target > 0 ? Number(plan.forecast) / target : 0;
  const shown = useCountUp(Math.min(1, done), 1200);
  const mark = Math.PI * (1 - Math.min(1, expected));
  const onTrack = expected >= 1;
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.plan.title")}
        hint={monthLabel(plan.period)}
        help={<InfoTip text={t("dashboard.plan.help")} />}
        action={<TileLink href="/kpi/plans">{t("common.viewAll")}</TileLink>}
      />
      <div className="flex flex-1 flex-col gap-4 px-5 pb-5 pt-1">
        <div className="relative mx-auto w-full max-w-64">
          <svg
            viewBox="0 0 200 110"
            role="img"
            aria-label={`${t("dashboard.plan.title")}: ${formatRatio(String(done), lang, 0)}`}
            className="w-full"
          >
            <path
              d={arcPath(1)}
              fill="none"
              stroke="color-mix(in oklch, var(--color-viz-1) 18%, var(--color-card))"
              strokeWidth={ARC.w}
              strokeLinecap="round"
            />
            {shown > 0.005 ? (
              <path
                d={arcPath(shown)}
                fill="none"
                stroke="var(--color-viz-1)"
                strokeWidth={ARC.w}
                strokeLinecap="round"
              />
            ) : null}
            {/* Prognoz belgisi: joriy sur'atda oy oxirida yoyning qayeriga yetamiz */}
            <line
              x1={ARC.cx + (ARC.r - 11) * Math.cos(mark)}
              y1={ARC.cy - (ARC.r - 11) * Math.sin(mark)}
              x2={ARC.cx + (ARC.r + 11) * Math.cos(mark)}
              y2={ARC.cy - (ARC.r + 11) * Math.sin(mark)}
              stroke="var(--color-foreground)"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          </svg>
          <div className="absolute inset-x-0 bottom-0 text-center">
            <p className="font-display text-3xl font-bold leading-none">
              {formatRatio(String(done), lang, 0)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{t("dashboard.plan.done")}</p>
          </div>
        </div>
        <dl className="mt-auto flex flex-col gap-1.5 text-sm">
          {(
            [
              ["dashboard.plan.fact", plan.fact],
              ["dashboard.plan.target", plan.target],
              ["dashboard.plan.forecast", plan.forecast],
            ] as [MessageKey, string][]
          ).map(([key, value]) => (
            <div key={key} className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">{t(key)}</dt>
              <dd>
                <Money value={value} currency={currency} className="font-semibold tabular-nums" />
              </dd>
            </div>
          ))}
        </dl>
        <p
          className={cn(
            "rounded-lg px-3 py-2 text-xs",
            onTrack ? "bg-success/12" : "bg-warning/15",
          )}
        >
          {t(onTrack ? "dashboard.plan.onTrack" : "dashboard.plan.behind", {
            v: formatRatio(String(expected), lang, 0),
          })}
        </p>
      </div>
    </Tile>
  );
}

// ═══ Menejerlar: kim qancha sotdi ═══════════════════════════════════════════════════════════

/** Sotuvi yo'q, lekin so'rovi bor menejer ham ko'rinadi: kimda nechta so'rov turgani ham muhim. */
export function activeOwners(rows: DirectorData["by_owner"]): DirectorData["by_owner"] {
  return rows.filter((o) => o.owner_id && (Number(o.revenue) > 0 || o.won > 0 || o.leads > 0));
}

export function TeamTile({ rows, currency }: { rows: DirectorData["by_owner"]; currency: string }) {
  const { t, lang } = useI18n();
  const sorted = activeOwners(rows)
    .sort((a, b) => Number(b.revenue) - Number(a.revenue) || b.won - a.won || b.leads - a.leads)
    .slice(0, 6);
  const byRevenue = sorted.some((o) => Number(o.revenue) > 0);
  const valueOf = (o: (typeof sorted)[number]) => (byRevenue ? Number(o.revenue) : o.leads);
  const max = Math.max(1, ...sorted.map(valueOf));
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.team")}
        hint={t(byRevenue ? "dashboard.teamHint" : "dashboard.teamLeadsHint")}
        help={<InfoTip text={t("dashboard.help.managers")} />}
        action={<TileLink href="/kpi">{t("common.viewAll")}</TileLink>}
      />
      <div className="flex flex-1 flex-col px-5 pb-5 pt-1">
        <ol className="flex flex-col gap-4">
          {sorted.map((o, i) => (
            <li key={o.owner_id}>
              <BarRow
                lead={
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center self-start rounded-full text-xs font-semibold tabular-nums",
                      i === 0
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {i + 1}
                  </span>
                }
                label={o.name ?? "—"}
                value={byRevenue ? formatMoney(o.revenue, currency, lang) : o.leads}
                share={valueOf(o) / max}
                color={byRevenue ? "var(--color-viz-1)" : "var(--color-viz-4)"}
                delay={i * 60}
                note={t("dashboard.managerLine", {
                  leads: o.leads,
                  won: o.won,
                  conv: formatRatio(o.conversion, lang, 0),
                })}
              />
            </li>
          ))}
        </ol>
      </div>
    </Tile>
  );
}
