"use client";

import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/misc";
import { useI18n } from "@/i18n/I18nProvider";
import { todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Ko'rsatkich kartasi (raqam + izoh). */
export function StatCard({
  label,
  value,
  hint,
  tone,
  extra,
  compact,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "danger" | "success" | "warning";
  /** Izoh oldidan chiqadigan belgi (masalan, oldingi davrga nisbatan o'zgarish) */
  extra?: React.ReactNode;
  /** Kichik karta (bir qatorda ko'p ko'rsatkich bo'lganda) */
  compact?: boolean;
}) {
  return (
    <Card
      className={cn(
        tone === "danger" && "border-destructive/40",
        tone === "warning" && "border-warning/50",
        tone === "success" && "border-success/40",
      )}
    >
      <CardContent className={cn("flex flex-col gap-1", compact ? "p-3" : "p-4")}>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p
          className={cn(
            "whitespace-nowrap font-semibold tabular-nums",
            compact ? "text-base" : "text-xl",
          )}
        >
          {value}
        </p>
        {extra || hint ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {extra}
            {hint ? <span>{hint}</span> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export interface DateRangeValue {
  start: string;
  end: string;
}

/** Davr (standart — oxirgi `days` kun, tenant vaqt zonasida). */
export function useDateRange(days = 30): [DateRangeValue, (v: DateRangeValue) => void] {
  const { me } = useAuth();
  const tz = me?.tenant.timezone;
  const [range, setRange] = React.useState<DateRangeValue>(() => ({
    start: todayIso(tz, -(days - 1)),
    end: todayIso(tz),
  }));
  return [range, setRange];
}

export function DateRangePicker({
  value,
  onChange,
}: {
  value: DateRangeValue;
  onChange: (v: DateRangeValue) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {t("common.dateFrom")}
        <DateInput
          value={value.start}
          max={value.end}
          className="w-36"
          onChange={(v) => v && onChange({ ...value, start: v })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {t("common.dateTo")}
        <DateInput
          value={value.end}
          min={value.start}
          className="w-36"
          onChange={(v) => v && onChange({ ...value, end: v })}
        />
      </label>
    </div>
  );
}

/** Oy tanlash: qiymat — oyning birinchi kuni (YYYY-MM-01). */
export function useMonth(): [string, (v: string) => void] {
  const { me } = useAuth();
  const [month, setMonth] = React.useState(() => `${todayIso(me?.tenant.timezone).slice(0, 7)}-01`);
  return [month, setMonth];
}

export function MonthPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {t("reports.month")}
      <Input
        type="month"
        value={value.slice(0, 7)}
        onChange={(e) => e.target.value && onChange(`${e.target.value}-01`)}
      />
    </label>
  );
}

/** JSON faylni yuklab berish (brauzerda yaratiladi). */
export function downloadJson(filename: string, data: unknown): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Tashqi havola faqat http(s) bo'lsa (yig'uvchi/foydalanuvchi kiritgan manzillar). */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}
