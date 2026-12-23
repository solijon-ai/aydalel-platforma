/**
 * Ko'rsatish valyutasi: hisobot asosiy valyutada (masalan USD) keladi, direktor uni so'm, euro yoki
 * rublda ko'rishi mumkin. Kurs — bazadagi `fx_rates` (1 birlik = N so'm, CBU yoki qo'lda).
 * Hisob faqat satr-decimal bilan (float emas): summa × kurs(asosiy) / kurs(tanlangan).
 * Bu faqat ko'rinish: ma'lumot bazada asosiy valyutada qoladi.
 */
import type { DirectorData, TrendPoint } from "@/api/types";
import { divideStrings, multiplyStrings } from "@/lib/decimal";

export const DISPLAY_CURRENCIES = ["USD", "UZS", "EUR", "RUB"] as const;

export interface RateInfo {
  rate: string;
  day: string;
  source: string;
}

/** Eng so'nggi kurslar: valyuta → {kurs, sana}. So'm doim 1. */
export function latestRates(
  rows: readonly {
    currency?: string | null;
    rate?: string | number | null;
    day?: string | null;
    source?: string | null;
  }[],
): Map<string, RateInfo> {
  const map = new Map<string, RateInfo>();
  for (const r of rows) {
    // To'liq bo'lmagan yozuv (sxemada maydonlar ixtiyoriy) hisobga olinmaydi
    if (!r.currency || r.rate === null || r.rate === undefined || !r.day) continue;
    const prev = map.get(r.currency);
    if (!prev || r.day > prev.day)
      map.set(r.currency, { rate: String(r.rate), day: r.day, source: r.source ?? "" });
  }
  return map;
}

function rateOf(currency: string, rates: Map<string, RateInfo>): string | null {
  return currency === "UZS" ? "1" : (rates.get(currency)?.rate ?? null);
}

/** Asosiy valyutadan tanlanganga ko'paytiruvchi (8 xona). Kurs bo'lmasa — null. */
export function conversionFactor(
  base: string,
  target: string,
  rates: Map<string, RateInfo>,
): string | null {
  if (base === target) return "1";
  const from = rateOf(base, rates);
  const to = rateOf(target, rates);
  if (!from || !to) return null;
  return divideStrings(from, to, 8);
}

export function convertAmount<T extends string | null | undefined>(
  value: T,
  factor: string,
): T | string {
  if (value === null || value === undefined || value === "") return value;
  return multiplyStrings(value, factor) ?? value;
}

/** Direktor ma'lumotidagi barcha pul maydonlarini aylantiradi; ulushlar (konversiya, marja, ROAS) o'zgarmaydi. */
export function convertDirector(d: DirectorData, target: string, factor: string): DirectorData {
  if (factor === "1") return { ...d, currency: target };
  const m = (v: string | null | undefined) => convertAmount(v, factor) as string;
  const bucket = <B extends DirectorData["totals"]>(b: B): B => ({
    ...b,
    revenue: m(b.revenue),
    avg_deal: b.avg_deal === null ? null : m(b.avg_deal),
    spend: m(b.spend),
    cpl: b.cpl === null ? null : m(b.cpl),
    ...(b.profit !== undefined ? { profit: m(b.profit) } : {}),
  });
  const MONEY_PARAMS = new Set(["spend", "amount"]);
  return {
    ...d,
    currency: target,
    totals: bucket(d.totals),
    cash_in: m(d.cash_in),
    refunds: m(d.refunds),
    expenses: m(d.expenses),
    ad_spend: m(d.ad_spend),
    cac: d.cac === null ? null : m(d.cac),
    ...(d.net_profit !== undefined ? { net_profit: m(d.net_profit) } : {}),
    by_source: d.by_source.map(bucket),
    by_owner: d.by_owner.map(bucket),
    by_market: d.by_market.map(bucket),
    debts: {
      aging: Object.fromEntries(Object.entries(d.debts.aging).map(([k, v]) => [k, m(v)])),
      overdue_total: m(d.debts.overdue_total),
      top: d.debts.top.map((r) => ({ ...r, overdue: m(r.overdue), outstanding: m(r.outstanding) })),
    },
    open_pipeline: {
      ...d.open_pipeline,
      amount: m(d.open_pipeline.amount),
      stages: d.open_pipeline.stages?.map((s) => ({ ...s, amount: m(s.amount) })),
    },
    plan: d.plan
      ? {
          ...d.plan,
          target: m(d.plan.target),
          fact: m(d.plan.fact),
          forecast: m(d.plan.forecast),
        }
      : d.plan,
    radar: d.radar
      ? {
          ...d.radar,
          amount: m(d.radar.amount),
          lots: d.radar.lots.map((l) => ({ ...l, amount: l.amount === null ? null : m(l.amount) })),
        }
      : d.radar,
    compare: {
      ...d.compare,
      previous: d.compare.previous
        ? {
            ...d.compare.previous,
            revenue: m(d.compare.previous.revenue),
            cash_in: m(d.compare.previous.cash_in),
            ...(d.compare.previous.profit != null ? { profit: m(d.compare.previous.profit) } : {}),
          }
        : d.compare.previous,
    },
    recommendations: d.recommendations.map((r) => ({
      ...r,
      params: Object.fromEntries(
        Object.entries(r.params).map(([k, v]) => [k, MONEY_PARAMS.has(k) ? m(String(v)) : v]),
      ),
    })),
  };
}

export function convertTrend(points: readonly TrendPoint[], factor: string): TrendPoint[] {
  if (factor === "1") return [...points];
  return points.map((p) => ({
    ...p,
    revenue: convertAmount(p.revenue, factor) as string,
    cash: convertAmount(p.cash, factor) as string,
    outflow: convertAmount(p.outflow, factor) as string,
    ...(p.profit !== undefined ? { profit: convertAmount(p.profit, factor) as string } : {}),
  }));
}
