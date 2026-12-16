"use client";

/**
 * Direktor ekrani diagrammalarining umumiy bo'laklari: sana yozuvlari, legenda, jadval ko'rinishi,
 * gorizontal ustun, kichik chiziq (KPI), qarz muddati chizig'i. Faqat ko'rsatish uchun.
 *
 * Ranglar (`--color-viz-*`, globals.css) tekshirilgan tartibda: yonma-yon ranglar rang ajratishi
 * sust odamga ham farqlanadi. Bitta narsa hamma grafikda bitta rangda: sotuv — 1, kirim — 2,
 * chiqim — 3, so'rovlar — 4, yopilgan bitimlar — 5.
 */
import { ArrowRight, ChartColumn, Table2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Area, AreaChart } from "recharts";
import { useMonthLabel } from "@/components/ui/calendar";
import { ChartContainer } from "@/components/ui/chart";
import { useI18n } from "@/i18n/I18nProvider";
import { splitNames } from "@/lib/calendar";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

/** Grafik guruhlanishi: chorakda — haftalar, yilda — oylar (365 nuqta o'qib bo'lmaydi). */
export type TrendGroup = "day" | "week" | "month";

// ═══ Sana yozuvlari ═════════════════════════════════════════════════════════════════════════

/** "YYYY-MM-DD" + n kun (UTC, vaqt zonasisiz). */
function plusDays(day: string, n: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

/**
 * Grafik sanalari: o'qda qisqa ("16.12", "Dek ’26"), izoh va jadvalda to'liq ("Dekabr 2026").
 * Oy nomlari lug'atdan: brauzerlar `uz` oy nomlarini bilmaydi ("2026 M12").
 */
export function useTrendLabels(group: TrendGroup): {
  axis: (day: string) => string;
  point: (day: string) => string;
} {
  const { t, lang } = useI18n();
  const monthLabel = useMonthLabel();
  const short = splitNames(t("calendar.monthsShort"), 12);
  const dayMonth = (day: string) => formatDate(day, lang).slice(0, 5);
  return {
    axis: (day) =>
      group === "month"
        ? `${short[Number(day.slice(5, 7)) - 1] ?? ""} ’${day.slice(2, 4)}`
        : dayMonth(day),
    point: (day) =>
      group === "month"
        ? monthLabel(day)
        : group === "week"
          ? `${dayMonth(day)} — ${dayMonth(plusDays(day, 6))}`
          : formatDate(day, lang),
  };
}

export function useGroupHint(days: number, group: TrendGroup): string {
  const { t } = useI18n();
  if (group === "week") return t("dashboard.trendHintWeek", { n: days });
  if (group === "month") return t("dashboard.trendHintMonth", { n: Math.round(days / 30.4) });
  return t("dashboard.trendHint2", { n: days });
}

// ═══ Kichik bo'laklar ═══════════════════════════════════════════════════════════════════════

export function TileLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
    >
      {children}
      <ArrowRight className="size-3" aria-hidden />
    </Link>
  );
}

/** Bo'sh grafik o'rniga: nega bo'sh va qayerdan to'ldiriladi. Soxta ustunlar chizilmaydi. */
export function ChartEmpty({
  icon: Icon = ChartColumn,
  text,
  hint,
  link,
  className,
}: {
  icon?: LucideIcon;
  text: string;
  hint?: string;
  link?: { href: string; label: string } | null;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl bg-muted/50 px-4 py-8 text-center",
        className,
      )}
    >
      <Icon className="size-6 text-muted-foreground/70" aria-hidden />
      <p className="text-sm font-medium">{text}</p>
      {hint ? <p className="max-w-sm text-xs text-muted-foreground">{hint}</p> : null}
      {link ? <TileLink href={link.href}>{link.label}</TileLink> : null}
    </div>
  );
}

/** Kichik almashtirgich (grafik ko'rsatkichi). */
export function Toggle<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex shrink-0 rounded-full bg-muted p-1"
    >
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="tab"
          aria-selected={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn(
            "rounded-full px-3 py-1 text-xs font-medium transition-all",
            value === o.key ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Grafik ↔ jadval: sichqonchasiz yoki ekran o'quvchi bilan ham har bir qiymat o'qiladi. */
export function TableToggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  const { t } = useI18n();
  const label = t(on ? "dashboard.showChart" : "dashboard.showTable");
  const Icon = on ? ChartColumn : Table2;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

export interface Series {
  key: string;
  label: string;
  color: string;
  /** Grafikdagi davr jami — legenda qatorida */
  total: string;
}

/** Legenda: rang belgisi, nom va shu oynadagi jami. */
export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 px-5 pb-1 pt-1">
      {series.map((s) => (
        <li key={s.key} className="flex items-start gap-2">
          <span
            aria-hidden
            className="mt-1 size-2.5 shrink-0 rounded-[3px]"
            style={{ background: s.color }}
          />
          <span className="leading-tight">
            <span className="block text-xs text-muted-foreground">{s.label}</span>
            <span className="block text-sm font-semibold">{s.total}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function SeriesTable({
  data,
  series,
  group,
  format,
}: {
  data: { day: string; [key: string]: string | number }[];
  series: Series[];
  group: TrendGroup;
  format: (v: number) => string;
}) {
  const { t } = useI18n();
  const labels = useTrendLabels(group);
  return (
    <div className="max-h-[300px] overflow-auto rounded-xl border">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-card">
          <tr className="border-b text-left text-muted-foreground">
            <th className="px-3 py-2 font-medium">{t("dashboard.periodLabel")}</th>
            {series.map((s) => (
              <th key={s.key} className="px-3 py-2 text-right font-medium">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...data].reverse().map((row) => (
            <tr key={row.day} className="border-b last:border-0">
              <td className="whitespace-nowrap px-3 py-1.5">{labels.point(row.day)}</td>
              {series.map((s) => (
                <td key={s.key} className="px-3 py-1.5 text-right">
                  {format(Number(row[s.key] ?? 0))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Gorizontal ustun: o'ngda bitta son, pastida qo'shimcha izoh. Boshi tekis, uchi yumaloq. */
export function BarRow({
  label,
  value,
  share,
  color,
  aside,
  note,
  lead,
  delay = 0,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  /** 0..1 — eng katta qatorga nisbatan */
  share: number;
  color: string;
  /** Nom yonidagi kulrang izoh (qator balandligini oshirmaydi) */
  aside?: React.ReactNode;
  note?: React.ReactNode;
  lead?: React.ReactNode;
  delay?: number;
}) {
  const pct = Math.max(0, Math.min(1, share)) * 100;
  return (
    <div className="flex items-center gap-3">
      {lead}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-sm">
            {label}
            {aside ? <span className="ml-2 text-xs text-muted-foreground">{aside}</span> : null}
          </span>
          <span className="shrink-0 text-sm font-semibold tabular-nums">{value}</span>
        </div>
        <div className="mt-1 h-2.5 rounded-r-[4px] bg-muted">
          {pct > 0 ? (
            <span
              className="block h-full min-w-1 animate-grow-x rounded-r-[4px]"
              style={{ width: `${pct}%`, background: color, animationDelay: `${delay}ms` }}
            />
          ) : null}
        </div>
        {note ? <p className="mt-1 text-xs text-muted-foreground">{note}</p> : null}
      </div>
    </div>
  );
}

// ═══ KPI kartasi ichidagi kichik grafiklar ══════════════════════════════════════════════════

/** O'qsiz kichik chiziq: yo'nalish ko'rinadi, aniq qiymat — katta grafikda. */
export function Spark({
  data,
  color,
  label,
}: {
  data: { day: string; value: number }[];
  color: string;
  label: string;
}) {
  const id = React.useId();
  if (data.length < 2 || data.every((p) => !p.value))
    return <div aria-hidden className="h-12 border-b" />;
  return (
    <ChartContainer config={{ value: { label, color } }} className="h-12" label={label}>
      <AreaChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.22} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area
          dataKey="value"
          type="monotone"
          stroke={color}
          strokeWidth={2}
          fill={`url(#${id})`}
          animationDuration={900}
        />
      </AreaChart>
    </ChartContainer>
  );
}

const AGING = ["current", "0_30", "31_60", "60_plus"] as const;
type AgingKey = (typeof AGING)[number];

/** Muddat bo'yicha tartibli: muddati kelmagani — kulrang, kechikkani sari qizil to'qlashadi. */
export const AGING_COLOR: Record<AgingKey, string> = {
  current: "var(--color-viz-neutral)",
  "0_30": "var(--color-viz-late-1)",
  "31_60": "var(--color-viz-late-2)",
  "60_plus": "var(--color-viz-late-3)",
};

export function agingRows(
  aging: Record<string, string>,
): { key: AgingKey; raw: string; value: number }[] {
  return AGING.map((key) => ({ key, raw: aging[key] ?? "0", value: Number(aging[key] ?? 0) }));
}

/** Qarz kartasi ostidagi bitta bo'lingan chiziq: muddati kelmagan va kechikkanlar ulushi. */
export function AgingStrip({
  aging,
  currency,
}: {
  aging: Record<string, string>;
  currency: string;
}) {
  const { te, lang } = useI18n();
  const rows = agingRows(aging).filter((r) => r.value > 0);
  const total = rows.reduce((s, r) => s + r.value, 0);
  const text = rows
    .map((r) => `${te("aging", r.key)}: ${formatMoney(r.raw, currency, lang)}`)
    .join(" · ");
  return (
    <div className="flex h-12 items-end pb-1">
      <div
        role="img"
        aria-label={text}
        title={text || undefined}
        className="flex h-2 w-full gap-0.5"
      >
        {total > 0 ? (
          rows.map((r) => (
            <span
              key={r.key}
              className="h-full first:rounded-l-full last:rounded-r-full"
              style={{ width: `${(r.value / total) * 100}%`, background: AGING_COLOR[r.key] }}
            />
          ))
        ) : (
          <span className="h-full w-full rounded-full bg-muted" />
        )}
      </div>
    </div>
  );
}
