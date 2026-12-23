"use client";

/**
 * Tahlil sahifalari (direktor ekrani, ko'rsatkichlar) uchun umumiy qismlar: KPI kartasi
 * sparkline bilan, o'zgarish belgisi, "?" izohli sarlavha, ketma-ket paydo bo'lish.
 */
import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from "lucide-react";
import * as React from "react";
import { Area, AreaChart } from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { InfoTip } from "@/components/ui/info-tip";
import { Card, CardContent, CardTitle } from "@/components/ui/misc";
import { useI18n } from "@/i18n/I18nProvider";
import { cmp, parseDec } from "@/lib/decimal";
import { formatDelta, formatNumber, signOf, type UiLang } from "@/lib/money";
import { cn } from "@/lib/utils";

/** Brauzerlar o'zbekcha qisqa sonni bilmaydi ("68.7K" chiqaradi) — birliklar shu yerda. */
const UZ_UNITS = [
  { from: 1e12, unit: "trln" },
  { from: 1e9, unit: "mlrd" },
  { from: 1e6, unit: "mln" },
  { from: 1e3, unit: "ming" },
] as const;

/** Grafik o'qi uchun qisqa son: 12 400 → "12,4 ming" (faqat ko'rsatish; hisob-kitob emas). */
export function compact(value: number, lang: UiLang, digits = 1): string {
  if (lang === "uz") {
    // 999 950 dan boshlab "1000 ming" emas, "1 mln" (bir xonagacha yaxlitlash hisobga olinadi)
    const size = Math.round(Math.abs(value) * 100) / 100;
    const step = UZ_UNITS.find((u) => size >= u.from * (u.from > 1e3 ? 0.99995 : 1));
    const scaled = step ? value / step.from : value;
    const text = formatNumber(scaled.toFixed(digits), lang, digits)
      .replace(/(,\d*?)0+$/, "$1")
      .replace(/,$/, "");
    // Uzilmas bo'shliq: grafik o'qida son va birlik ikki qatorga bo'linmaydi
    return step ? `${text}\u00a0${step.unit}` : text;
  }
  try {
    return new Intl.NumberFormat(lang, {
      notation: "compact",
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    return formatNumber(value, lang, 0);
  }
}

export function belowOne(value: string | null | undefined): boolean {
  const d = parseDec(value);
  return d !== null && cmp(d, { units: 1n, scale: 0 }) < 0;
}

// ─── Kichik qismlar ────────────────────────────────────────────────────────────────────────────

export function DeltaPill({ value }: { value: string | null | undefined }) {
  const { lang, t } = useI18n();
  const text = formatDelta(value, lang);
  const sign = signOf(value);
  if (text === null)
    return <span className="text-xs text-muted-foreground">{t("dashboard.noCompare")}</span>;
  const Icon = sign === 1 ? ArrowUpRight : sign === -1 ? ArrowDownRight : Minus;
  return (
    <span
      title={t("dashboard.vsPrevious")}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-medium tabular-nums",
        sign === 1 && "bg-success/12 text-success",
        sign === -1 && "bg-destructive/10 text-destructive",
        sign === 0 && "bg-muted text-muted-foreground",
      )}
    >
      <Icon className="size-3" aria-hidden />
      {text}
    </span>
  );
}

export function SectionTitle({
  title,
  help,
  icon: Icon,
}: {
  title: string;
  help: string;
  icon?: LucideIcon;
}) {
  return (
    <CardTitle className="flex items-center gap-1.5">
      {Icon ? <Icon className="size-4 text-muted-foreground" aria-hidden /> : null}
      {title}
      <InfoTip text={help} />
    </CardTitle>
  );
}

/** Kartalar ketma-ket paydo bo'ladi — ko'z qaysi blokdan boshlashni biladi. */
export function Reveal({
  i,
  className,
  children,
}: {
  i: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("animate-fade-up", className)} style={{ animationDelay: `${i * 60}ms` }}>
      {children}
    </div>
  );
}

// ─── Asosiy ko'rsatkich kartasi (sparkline bilan) ─────────────────────────────────────────────

export type SparkKey = "revenue" | "cash" | "leads" | "won";

export function HeroKpi({
  icon: Icon,
  tone,
  label,
  help,
  value,
  delta,
  footer,
  progress,
  spark,
  sparkKey,
}: {
  icon: LucideIcon;
  tone: "chart-1" | "chart-2" | "chart-3" | "chart-4";
  label: string;
  help: string;
  value: React.ReactNode;
  delta?: string | null;
  footer?: React.ReactNode;
  /** 0..1 — pastdagi ingichka chiziq (masalan, yig'ilgan pul ulushi yoki marja) */
  progress?: number | null;
  spark?: { day: string; value: number }[];
  sparkKey?: SparkKey;
}) {
  const color = `var(--color-${tone})`;
  const gradientId = `spark-${sparkKey ?? tone}`;
  const pct = progress == null ? null : Math.max(0, Math.min(1, progress));
  return (
    <Card className="group relative flex h-full flex-col overflow-hidden rounded-2xl transition-all duration-300 hover:-translate-y-1 hover:shadow-xl">
      {/* Yuqoridagi rangli chiziq va burchakdagi yumshoq nur */}
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-1"
        style={{
          background: `linear-gradient(90deg, ${color}, color-mix(in oklch, ${color} 30%, transparent))`,
        }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute -right-12 -top-14 size-40 rounded-full opacity-70 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: `color-mix(in oklch, ${color} 20%, transparent)` }}
      />
      <Icon
        aria-hidden
        className="pointer-events-none absolute -bottom-5 -right-4 size-28 -rotate-12 opacity-[0.06] transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110"
        style={{ color }}
      />
      <CardContent className="relative flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2.5">
            <span
              className="grid size-10 shrink-0 place-items-center rounded-xl text-white shadow-md transition-transform duration-300 group-hover:scale-105"
              style={{
                background: `linear-gradient(140deg, color-mix(in oklch, ${color} 88%, white), color-mix(in oklch, ${color} 78%, black))`,
                boxShadow: `0 8px 18px -10px ${color}`,
              }}
            >
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
              {label}
              <InfoTip text={help} />
            </span>
          </span>
          {delta !== undefined ? <DeltaPill value={delta} /> : null}
        </div>
        <p className="whitespace-nowrap font-display text-[1.75rem] font-bold leading-none tracking-tight tabular-nums">
          {value}
        </p>
        {spark && spark.length > 1 ? (
          <div className="-mx-1 h-12">
            <ChartContainer config={{ value: { label, color } }} className="h-full">
              <AreaChart data={spark} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area
                  dataKey="value"
                  type="monotone"
                  stroke={color}
                  strokeWidth={2}
                  fill={`url(#${gradientId})`}
                  isAnimationActive
                  animationDuration={900}
                />
              </AreaChart>
            </ChartContainer>
          </div>
        ) : null}
        {footer || pct !== null ? (
          <div className="mt-auto flex flex-col gap-2 border-t border-dashed pt-3">
            {pct !== null ? (
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full animate-grow-x rounded-full"
                  style={{
                    width: `${pct * 100}%`,
                    background: `linear-gradient(90deg, color-mix(in oklch, ${color} 55%, transparent), ${color})`,
                  }}
                />
              </div>
            ) : null}
            {footer ? <div className="text-xs text-muted-foreground">{footer}</div> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ─── Boshqa ko'rsatkichlar ───────────────────────────────────────────────────────────────────

export function MiniStat({
  icon: Icon,
  label,
  help,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  help: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border bg-card px-4 py-3 shadow-card">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          {label}
          <InfoTip text={help} />
        </p>
        <p className="truncate font-semibold tabular-nums">{value}</p>
        {hint ? <p className="truncate text-xs text-muted-foreground">{hint}</p> : null}
      </div>
    </div>
  );
}
