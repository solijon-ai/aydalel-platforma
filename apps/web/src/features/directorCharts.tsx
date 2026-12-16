"use client";

/**
 * Direktor ekranining diagrammalari: trend, voronka bosqichlari, kanallar (halqa), kirim-chiqim,
 * qarz muddati, oylik reja, jamoa. Faqat ko'rsatish: raqamlar serverdan tayyor keladi.
 * Umumiy bo'laklar va rang qoidalari — `directorChartKit.tsx`.
 */
import { Target, UserPlus } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import type { DirectorData, SourceRow, TrendPoint } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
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

// ═══ Katta grafik: sotuv va tushum (yoki so'rovlar va bitimlar) ═════════════════════════════

type Mode = "money" | "people";

interface TrendProps {
  days: number;
  group: TrendGroup;
  trend: TrendPoint[];
  currency: string;
  loading: boolean;
}

export function TrendTile({ days, group, trend, currency, loading }: TrendProps) {
  const { t, lang } = useI18n();
  const hint = useGroupHint(days, group);
  const labels = useTrendLabels(group);
  const [picked, setPicked] = React.useState<Mode | null>(null);
  const [table, setTable] = React.useState(false);
  const data = trend.map((p) => ({
    day: p.day,
    revenue: Number(p.revenue),
    cash: Number(p.cash),
    leads: p.leads,
    won: p.won,
  }));
  const hasMoney = data.some((p) => p.revenue || p.cash);
  const hasPeople = data.some((p) => p.leads || p.won);
  // Hali sotuv bo'lmasa, bo'sh pul grafigi o'rniga so'rovlar ochiladi (o'zi tanlamaguncha).
  const mode: Mode = picked ?? (!hasMoney && hasPeople ? "people" : "money");
  const isMoney = mode === "money";
  const empty = isMoney ? !hasMoney : !hasPeople;
  const config = {
    revenue: { label: t("dashboard.revenue"), color: "var(--color-viz-1)" },
    cash: { label: t("dashboard.cashIn"), color: "var(--color-viz-2)" },
    leads: { label: t("dashboard.leads"), color: "var(--color-viz-4)" },
    won: { label: t("dashboard.won"), color: "var(--color-viz-5)" },
  } satisfies ChartConfig;
  const moneyTotal = (k: "revenue" | "cash") =>
    formatMoney(sumStrings(trend.map((p) => p[k])), currency, lang);
  const countTotal = (k: "leads" | "won") =>
    formatNumber(
      trend.reduce((s, p) => s + p[k], 0),
      lang,
      0,
    );
  const series: Series[] = isMoney
    ? [
        { ...config.revenue, key: "revenue", total: moneyTotal("revenue") },
        { ...config.cash, key: "cash", total: moneyTotal("cash") },
      ]
    : [
        { ...config.leads, key: "leads", total: countTotal("leads") },
        { ...config.won, key: "won", total: countTotal("won") },
      ];
  const format = (v: number) => (isMoney ? formatNumber(v, lang, 2) : String(v));
  const title = t(
    group === "week"
      ? "dashboard.trendWeekly"
      : group === "month"
        ? "dashboard.trendMonthly"
        : "dashboard.trend",
  );
  return (
    <Tile className="h-full">
      <TileHeader
        title={title}
        hint={hint}
        help={<InfoTip text={t("dashboard.help.trend")} />}
        action={
          <div className="flex shrink-0 items-center gap-1">
            <Toggle
              label={title}
              value={mode}
              onChange={setPicked}
              options={[
                { key: "money", label: t("dashboard.modeMoney") },
                { key: "people", label: t("dashboard.modePeople") },
              ]}
            />
            <TableToggle on={table} onChange={setTable} />
          </div>
        }
      />
      <Legend series={series} />
      <div className="flex flex-1 flex-col px-3 pb-4 pt-2 sm:px-5">
        {loading ? (
          <Skeleton className="h-[300px] w-full" />
        ) : empty ? (
          <ChartEmpty
            className="min-h-[240px]"
            text={t(isMoney ? "dashboard.empty.sales" : "dashboard.empty.leads")}
            hint={t(isMoney ? "dashboard.empty.salesHint" : "dashboard.empty.leadsHint")}
            link={{ href: "/deals", label: t("nav.deals") }}
          />
        ) : table ? (
          <SeriesTable data={data} series={series} group={group} format={format} />
        ) : (
          <ChartContainer config={config} className="h-[300px]" label={title}>
            <AreaChart data={data} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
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
                width={isMoney ? 60 : 32}
                allowDecimals={false}
                // Pastki chegara doim 0; sonlarda kamida 0–4 shkala (butun sonlar).
                domain={[0, isMoney ? "auto" : (max: number) => Math.max(4, Math.ceil(max))]}
                tickCount={5}
                tickFormatter={(v: number) => (isMoney ? compact(v, lang) : String(v))}
              />
              <ChartTooltip
                cursor={{ stroke: "var(--color-border)", strokeWidth: 1.5 }}
                content={
                  <ChartTooltipContent
                    labelFormatter={(v) => labels.point(String(v))}
                    valueFormatter={format}
                  />
                }
              />
              {series.map((s) => (
                <Area
                  key={s.key}
                  dataKey={s.key}
                  type="monotone"
                  stroke={s.color}
                  strokeWidth={2}
                  fill={s.color}
                  fillOpacity={0.1}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--color-card)" }}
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

// ═══ Savdo voronkasi: davr natijasi va ochiq bitimlar bosqichlari ═══════════════════════════

export function PipelineTile({ d }: { d: DirectorData }) {
  const { t, lang } = useI18n();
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
  const stages = d.open_pipeline.stages ?? [];
  const max = Math.max(1, ...stages.map((s) => s.count));
  const cells = [
    { label: t("dashboard.leads"), value: formatNumber(d.totals.leads, lang, 0) },
    { label: t("dashboard.conversion"), value: formatRatio(d.totals.conversion, lang, 0) },
    { label: t("dashboard.won"), value: formatNumber(d.totals.won, lang, 0) },
  ];
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.focus.salesTitle")}
        hint={t("dashboard.stages.hint")}
        help={<InfoTip text={t("dashboard.stages.help")} />}
        action={<TileLink href="/deals">{t("common.viewAll")}</TileLink>}
      />
      <div className="flex flex-1 flex-col gap-4 px-5 pb-5 pt-1">
        <dl className="grid grid-cols-3 divide-x rounded-xl bg-muted/50 py-3">
          {cells.map((c) => (
            <div key={c.label} className="min-w-0 px-3 text-center">
              <dt className="truncate text-xs text-muted-foreground">{c.label}</dt>
              <dd className="mt-0.5 font-display text-xl font-bold">{c.value}</dd>
            </div>
          ))}
        </dl>
        {stages.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {stages.map((s, i) => (
              <li key={s.stage_id}>
                <BarRow
                  label={localized(s.name, lang)}
                  value={s.count}
                  share={s.count / max}
                  color="var(--color-viz-1)"
                  delay={i * 60}
                  aside={Number(s.amount) > 0 ? formatMoney(s.amount, d.currency, lang) : undefined}
                />
              </li>
            ))}
          </ul>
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
                <span className="font-display text-2xl font-bold leading-tight">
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

export function CashflowTile({ days, group, trend, currency, loading }: TrendProps) {
  const { t, lang } = useI18n();
  const hint = useGroupHint(days, group);
  const labels = useTrendLabels(group);
  const [table, setTable] = React.useState(false);
  const data = trend.map((p) => ({ day: p.day, cash: Number(p.cash), out: Number(p.outflow) }));
  const empty = data.every((p) => !p.cash && !p.out);
  const config = {
    cash: { label: t("dashboard.cashflow.in"), color: "var(--color-viz-2)" },
    out: { label: t("dashboard.cashflow.out"), color: "var(--color-viz-3)" },
  } satisfies ChartConfig;
  const total = (values: string[]) => formatMoney(sumStrings(values), currency, lang);
  const series: Series[] = [
    { ...config.cash, key: "cash", total: total(trend.map((p) => p.cash)) },
    { ...config.out, key: "out", total: total(trend.map((p) => p.outflow)) },
  ];
  const format = (v: number) => formatNumber(v, lang, 2);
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
          <Skeleton className="h-[240px] w-full" />
        ) : empty ? (
          <ChartEmpty
            className="min-h-[200px]"
            text={t("dashboard.empty.cash")}
            hint={t("dashboard.empty.cashHint")}
            link={{ href: "/money/payments", label: t("nav.payments") }}
          />
        ) : table ? (
          <SeriesTable data={data} series={series} group={group} format={format} />
        ) : (
          <ChartContainer
            config={config}
            className="h-[240px]"
            label={t("dashboard.cashflow.title")}
          >
            <BarChart
              data={data}
              barGap={2}
              barCategoryGap="28%"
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
                width={60}
                tickCount={5}
                domain={[0, "auto"]}
                tickFormatter={(v: number) => compact(v, lang)}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(v) => labels.point(String(v))}
                    valueFormatter={format}
                  />
                }
              />
              {series.map((s) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  fill={s.color}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  animationDuration={900}
                />
              ))}
            </BarChart>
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
        {max <= 0 ? (
          <ChartEmpty text={t("dashboard.noDebts")} hint={t("dashboard.empty.debtsHint")} />
        ) : (
          <>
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
          </>
        )}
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

export function PlanTile({ plan, currency }: { plan: DirectorData["plan"]; currency: string }) {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const monthLabel = useMonthLabel();
  const target = Number(plan?.target ?? 0);
  const done = target > 0 ? Number(plan?.fact ?? 0) / target : 0;
  const expected = target > 0 ? Number(plan?.forecast ?? 0) / target : 0;
  const shown = useCountUp(Math.min(1, done), 1200);
  const mark = Math.PI * (1 - Math.min(1, expected));
  const onTrack = expected >= 1;
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.plan.title")}
        hint={plan ? monthLabel(plan.period) : t("dashboard.plan.hint")}
        help={<InfoTip text={t("dashboard.plan.help")} />}
        action={<TileLink href="/kpi/plans">{t("common.viewAll")}</TileLink>}
      />
      <div className="flex flex-1 flex-col gap-4 px-5 pb-5 pt-1">
        {!plan ? (
          <ChartEmpty
            icon={Target}
            text={t("dashboard.plan.none")}
            hint={t("dashboard.plan.noneHint")}
            link={can("kpi.manage") ? { href: "/kpi/plans", label: t("dashboard.plan.set") } : null}
          />
        ) : (
          <>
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
                    <Money
                      value={value}
                      currency={currency}
                      className="font-semibold tabular-nums"
                    />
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
          </>
        )}
      </div>
    </Tile>
  );
}

// ═══ Menejerlar: kim qancha sotdi ═══════════════════════════════════════════════════════════

export function TeamTile({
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
  // Sotuvi yo'q, lekin so'rovi bor menejer ham ko'rinadi: kimda nechta so'rov turgani ham muhim.
  const sorted = rows
    .filter((o) => o.owner_id && (Number(o.revenue) > 0 || o.won > 0 || o.leads > 0))
    .sort((a, b) => Number(b.revenue) - Number(a.revenue) || b.won - a.won || b.leads - a.leads)
    .slice(0, 6);
  const byRevenue = sorted.some((o) => Number(o.revenue) > 0);
  const valueOf = (o: (typeof sorted)[number]) => (byRevenue ? Number(o.revenue) : o.leads);
  const max = Math.max(1, ...sorted.map(valueOf));
  return (
    <Tile className="h-full">
      <TileHeader
        title={t("dashboard.team")}
        hint={t(
          byRevenue || sorted.length === 0 ? "dashboard.teamHint" : "dashboard.teamLeadsHint",
        )}
        help={<InfoTip text={t("dashboard.help.managers")} />}
        action={<TileLink href="/kpi">{t("common.viewAll")}</TileLink>}
      />
      <div className="flex flex-1 flex-col px-5 pb-5 pt-1">
        {sorted.length === 0 && salesTeam === 0 ? (
          // Menejer yo'q — umumiy "ma'lumot yo'q" emas, nima qilish kerakligi.
          <ChartEmpty
            icon={UserPlus}
            text={t("dashboard.team.noManagers")}
            hint={t("dashboard.team.noManagersHint")}
            link={
              can("members.manage")
                ? { href: "/settings/members", label: t("dashboard.team.addMember") }
                : null
            }
          />
        ) : sorted.length === 0 ? (
          <ChartEmpty text={t("dashboard.focus.noData")} />
        ) : (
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
        )}
      </div>
    </Tile>
  );
}
