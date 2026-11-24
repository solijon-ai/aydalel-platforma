import type { Recommendation } from "@/api/types";
import { formatMoney, formatNumber, formatRatio, type UiLang } from "@/lib/money";

/** Tavsiya parametrlarini ko'rsatish uchun formatlaydi (ulush → %, summa → pul). */
export function formatRecParams(
  rec: Recommendation,
  lang: UiLang,
  currency: string,
  translateCategory: (value: string) => string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(rec.params)) {
    const value = String(raw);
    switch (key) {
      case "now":
      case "prev":
        out[key] = formatRatio(value, lang);
        break;
      case "spend":
      case "amount":
        out[key] = formatMoney(value, currency, lang);
        break;
      case "roas":
        out[key] = formatNumber(value, lang, 2);
        break;
      case "category":
        out[key] = translateCategory(value);
        break;
      default:
        out[key] = value;
    }
  }
  return out;
}

export const REC_CODES = [
  "conversion_drop",
  "ads_no_sales",
  "ads_low_roas",
  "ads_scale_up",
  "slow_response",
  "overdue_debts",
  "top_objection",
  "no_sales",
] as const;
