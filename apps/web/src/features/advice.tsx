"use client";

/**
 * Ekran tavsiyalari paneli (4-tamoyil: raqam → sabab → tavsiya). Ma'lumot `/advice/<screen>` dan:
 * har bir element `{code, severity, params}`, matn `adviceMessages.ts` da (uz/ru/en).
 * Server ruxsatni (va marjani) o'zi kesadi — panel faqat ko'rsatadi.
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Lightbulb } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { request } from "@/api/client";
import type { QueryValue } from "@/api/types";
import { Card } from "@/components/ui/misc";
import { Skeleton } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { interpolate } from "@/i18n/messages";
import { formatDuration } from "@/lib/duration";
import { formatMoney, formatNumber, formatRatio, type UiLang } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ADVICE_MESSAGES, ADVICE_UI } from "./adviceMessages";

export type AdviceScreen = "kpi" | "reports" | "campaigns" | "debts";
export type AdviceSeverity = "high" | "medium" | "low";

export interface AdviceItem {
  code: string;
  severity: AdviceSeverity;
  params: Record<string, string | number | null>;
}

export interface AdviceResponse {
  screen: string;
  currency: string;
  items: AdviceItem[];
}

const RATIO_KEYS = new Set(["progress", "rate", "share"]);
const MONEY_KEYS = new Set(["amount", "spend", "cpl", "avg_cpl", "gap"]);
const MULTIPLIER_KEYS = new Set(["roas", "avg_roas"]);
/** Daqiqalar: "8 kun 12 soat" ko'rinishida (matnda birlik yozilmaydi). */
const DURATION_KEYS = new Set(["minutes", "limit", "sla"]);
const KPI_VALUE_KEYS = new Set(["fact", "plan", "forecast"]);
const MONEY_METRICS = new Set(["revenue", "profit"]);

/** Parametrlarni ko'rsatish uchun formatlaydi: ulush → %, summa → pul, ko'rsatkich nomi → tarjima. */
export function formatAdviceParams(
  item: AdviceItem,
  lang: UiLang,
  currency: string,
  translate: (group: string, value: string) => string,
): Record<string, string> {
  const metric = typeof item.params.metric === "string" ? item.params.metric : null;
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(item.params)) {
    if (raw === null || raw === undefined) {
      out[key] = "—";
      continue;
    }
    const value = String(raw);
    if (RATIO_KEYS.has(key)) out[key] = formatRatio(value, lang, 0);
    else if (MONEY_KEYS.has(key)) out[key] = formatMoney(value, currency, lang);
    else if (MULTIPLIER_KEYS.has(key)) out[key] = formatNumber(value, lang, 2);
    else if (DURATION_KEYS.has(key)) out[key] = formatDuration(value, lang);
    else if (KPI_VALUE_KEYS.has(key)) {
      // KPI: summa ko'rsatkichi (yoki jamoa summasi — metric yo'q) pulda, qolgani sonda.
      if (!metric || MONEY_METRICS.has(metric)) out[key] = formatMoney(value, currency, lang);
      else out[key] = formatNumber(value, lang, metric === "quantity" ? 2 : 0);
    } else if (key === "metric") out[key] = translate("kpiMetric", value);
    else if (key === "category") out[key] = translate("lostCategory", value);
    else out[key] = value;
  }
  return out;
}

/** Tavsiya matni; noma'lum kod bo'lsa (server yangiroq) — `null`, panel uni ko'rsatmaydi. */
export function adviceText(
  lang: UiLang,
  code: string,
  params: Record<string, string>,
): { what: string; why: string; action: string } | null {
  const parts = ADVICE_MESSAGES[lang][code] ?? ADVICE_MESSAGES.uz[code];
  if (!parts) return null;
  return {
    what: interpolate(parts.what, params),
    why: interpolate(parts.why, params),
    action: interpolate(parts.action, params),
  };
}

/** Tavsiyadan tegishli sahifaga havola (bor bo'lsa). */
export const ADVICE_LINKS: Record<string, string> = {
  kpi_no_plan: "/kpi/plans",
  kpi_low_conversion: "/sales/call-scores",
  kpi_behind_activity: "/field/visits",
  funnel_scheduled: "/sales/appointments",
  funnel_held: "/sales/appointments",
  funnel_offered: "/quotes",
  funnel_won: "/sales/objections",
  funnel_top_objection: "/sales/objections",
  funnel_slow_lead: "/inbox",
  funnel_low_cash: "/money/invoices",
  deals_no_owner: "/deals/list",
  campaign_no_spend: "/marketing/ad-accounts",
  debts_60_plus: "/money/debt-limits",
  debts_concentration: "/money/debt-limits",
};

export function useAdvice(
  screen: AdviceScreen,
  query?: Record<string, QueryValue>,
  enabled = true,
) {
  return useQuery({
    queryKey: ["advice", screen, query ?? {}],
    queryFn: ({ signal }) => request<AdviceResponse>("GET", `/advice/${screen}`, { query, signal }),
    enabled,
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
}

const TONE: Record<AdviceSeverity, { dot: string; badge: string }> = {
  high: { dot: "bg-destructive", badge: "bg-destructive/10 text-destructive" },
  medium: {
    dot: "bg-warning",
    badge: "bg-warning/15 text-[oklch(0.5_0.12_70)] dark:text-warning",
  },
  low: { dot: "bg-success", badge: "bg-success/12 text-success" },
};

/** Ixcham panel: har tavsiya — nima bo'lyapti (raqam), nega, nima qilish. Xato bo'lsa — yashirin. */
export function AdvicePanel({
  screen,
  query,
  enabled = true,
  className,
}: {
  screen: AdviceScreen;
  query?: Record<string, QueryValue>;
  enabled?: boolean;
  className?: string;
}) {
  const { lang, te } = useI18n();
  const advice = useAdvice(screen, query, enabled);
  const [open, setOpen] = React.useState(0);
  const ui = ADVICE_UI[lang];
  if (!enabled || advice.isError) return null;
  const currency = advice.data?.currency ?? "";
  const items = (advice.data?.items ?? [])
    .map((item) => {
      const params = formatAdviceParams(item, lang, currency, (g, v) => te(g, v));
      return { item, text: adviceText(lang, item.code, params) };
    })
    .filter((x) => x.text !== null);

  return (
    <Card className={cn("overflow-hidden", className)} aria-label={ui.title}>
      <div className="flex items-center gap-2 border-b px-4 py-3 text-sm font-semibold">
        <Lightbulb className="size-4 text-primary" aria-hidden />
        {ui.title}
      </div>
      {advice.isPending ? (
        <div className="flex flex-col gap-2 p-4">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      ) : items.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">{ui.empty}</p>
      ) : (
        <ul className={cn("divide-y", advice.isFetching && "opacity-60")}>
          {items.map(({ item, text }, i) => {
            const expanded = open === i;
            const href = ADVICE_LINKS[item.code];
            return (
              <li key={`${item.code}-${i}`}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? -1 : i)}
                  className="flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-muted/40"
                >
                  <span
                    className={cn("mt-1.5 size-2 shrink-0 rounded-full", TONE[item.severity].dot)}
                    aria-hidden
                  />
                  <span className="flex-1 text-sm font-medium leading-snug">{text!.what}</span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      TONE[item.severity].badge,
                    )}
                  >
                    {te("severity", item.severity)}
                  </span>
                </button>
                {expanded ? (
                  <div className="flex flex-col gap-1.5 px-4 pb-3 pl-9 text-sm">
                    <p className="text-muted-foreground">
                      <span className="font-medium text-foreground">{ui.why}: </span>
                      {text!.why}
                    </p>
                    <p className="rounded-lg bg-muted/50 px-3 py-2">
                      <span className="font-medium text-primary">{ui.action}: </span>
                      {text!.action}
                    </p>
                    {href ? (
                      <Link
                        href={href}
                        className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        {ui.go}
                        <ArrowRight className="size-3" aria-hidden />
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
