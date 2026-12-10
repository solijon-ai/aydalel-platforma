"use client";

import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { useMonthLabel } from "@/components/ui/calendar";
import { Badge } from "@/components/ui/misc";
import { useI18n } from "@/i18n/I18nProvider";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatMoney, formatNumber, formatRate, formatRatio } from "@/lib/money";
import { localized } from "@/lib/utils";

export function Money({
  value,
  currency,
  className,
}: {
  value: string | number | null | undefined;
  currency?: string | null;
  className?: string;
}) {
  const { lang } = useI18n();
  return (
    <span className={className ?? "tabular-nums whitespace-nowrap"}>
      {formatMoney(value, currency, lang)}
    </span>
  );
}

export function Num({
  value,
  digits = 2,
}: {
  value: string | number | null | undefined;
  digits?: number;
}) {
  const { lang } = useI18n();
  return <span className="tabular-nums">{formatNumber(value, lang, digits)}</span>;
}

/** Kurs/koeffitsiyent: ortiqcha nollarsiz ("12650.000000" → "12 650,00"). */
export function Rate({ value }: { value: string | number | null | undefined }) {
  const { lang } = useI18n();
  return <span className="tabular-nums whitespace-nowrap">{formatRate(value, lang)}</span>;
}

export function Ratio({ value }: { value: string | null | undefined }) {
  const { lang } = useI18n();
  return <span className="tabular-nums">{formatRatio(value, lang)}</span>;
}

export function DateText({ value, time }: { value: string | null | undefined; time?: boolean }) {
  const { lang } = useI18n();
  const { me } = useAuth();
  const tz = me?.tenant.timezone;
  return (
    <span className="whitespace-nowrap">
      {time ? formatDateTime(value, lang, tz) : formatDate(value, lang, tz)}
    </span>
  );
}

/** Oy: "2026-12-01" → "Dekabr 2026" (interfeys tilida). */
export function MonthText({ value }: { value: string | null | undefined }) {
  const label = useMonthLabel();
  return <span className="whitespace-nowrap">{label(value) || "—"}</span>;
}

export function BoolText({ value }: { value: boolean | null | undefined }) {
  const { t } = useI18n();
  if (value === null || value === undefined) return <>—</>;
  return (
    <Badge tone={value ? "success" : "default"}>{value ? t("common.yes") : t("common.no")}</Badge>
  );
}

const TONES: Record<string, "success" | "warning" | "danger" | "primary" | "default"> = {
  active: "success",
  won: "success",
  applied: "success",
  approved: "success",
  paid: "success",
  delivered: "success",
  signed: "success",
  completed: "success",
  done: "success",
  sent: "primary",
  open: "primary",
  pending: "warning",
  pending_approval: "warning",
  planned: "warning",
  partial: "warning",
  draft: "default",
  overdue: "danger",
  lost: "danger",
  rejected: "danger",
  canceled: "danger",
  blocked: "danger",
  expired: "danger",
  disabled: "default",
  high: "danger",
  medium: "warning",
  low: "default",
};

/** Holat bo'lmagan qiymatlar (tur, kanal, bozor) — qiymatdan barqaror rang (har safar bir xil). */
const CATEGORY_TONES = ["sky", "violet", "teal", "amber", "rose", "indigo"] as const;
function categoryTone(value: string): (typeof CATEGORY_TONES)[number] {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = (h * 31 + value.charCodeAt(i)) >>> 0;
  return CATEGORY_TONES[h % CATEGORY_TONES.length] ?? "sky";
}

export function EnumBadge({ group, value }: { group: string; value: string | null | undefined }) {
  const { te } = useI18n();
  if (!value) return <>—</>;
  return <Badge tone={TONES[value] ?? categoryTone(value)}>{te(group, value)}</Badge>;
}

export function LocalizedText({ value }: { value: unknown }) {
  const { lang } = useI18n();
  return <>{localized(value, lang)}</>;
}

export function JsonPreview({ value }: { value: unknown }) {
  const text = React.useMemo(() => {
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }, [value]);
  if (value === null || value === undefined) return <>—</>;
  return (
    <code className="block max-w-xs truncate font-mono text-xs text-muted-foreground" title={text}>
      {text}
    </code>
  );
}
