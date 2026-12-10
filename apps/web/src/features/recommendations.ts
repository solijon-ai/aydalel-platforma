import type { Recommendation } from "@/api/types";
import { useI18n } from "@/i18n/I18nProvider";
import { formatDuration } from "@/lib/duration";
import { formatMoney, formatNumber, formatRatio, type UiLang } from "@/lib/money";
import { ADVICE_LINKS, adviceText, formatAdviceParams } from "./advice";

/** Tavsiya parametrlarini ko'rsatish uchun formatlaydi (ulush → %, summa → pul, daqiqa → vaqt). */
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
      case "minutes":
      case "sla":
        out[key] = formatDuration(value, lang);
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

/** Direktor tavsiyalaridan sahifaga havola. */
export const REC_LINKS: Record<string, string> = {
  conversion_drop: "/sales/funnel",
  ads_no_sales: "/marketing/campaigns",
  ads_low_roas: "/marketing/campaigns",
  ads_scale_up: "/marketing/campaigns",
  no_sales: "/deals",
  overdue_debts: "/money/debts",
  slow_response: "/inbox",
  top_objection: "/sales/objections",
};

export interface RecText {
  what: string;
  why?: string;
  action?: string;
  href?: string;
}

/**
 * Tavsiya matni: direktor kodlari (`rec.*` lug'ati) yoki hisobotlar ekrani bilan umumiy kodlar
 * (`funnel_*`, `deals_no_owner` — `adviceMessages.ts`). Ikkala ekran bitta qoidadan foydalanadi,
 * shuning uchun matn ham bitta joydan olinadi. Noma'lum kod (server yangiroq) — `null`.
 */
export function useRecText(): (rec: Recommendation, currency: string) => RecText | null {
  const { tx, te, lang } = useI18n();
  return (rec, currency) => {
    const known = (REC_CODES as readonly string[]).includes(rec.code);
    if (known) {
      const params = formatRecParams(rec, lang, currency, (v) => te("lostCategory", v));
      return {
        what: tx(`rec.${rec.code}.what`, params, rec.code),
        why: tx(`rec.${rec.code}.why`, params, "") || undefined,
        action: tx(`rec.${rec.code}.action`, params, "") || undefined,
        href: REC_LINKS[rec.code],
      };
    }
    const params = formatAdviceParams(
      { code: rec.code, severity: rec.severity, params: rec.params },
      lang,
      currency,
      (group, value) => te(group, value),
    );
    const text = adviceText(lang, rec.code, params);
    return text ? { ...text, href: ADVICE_LINKS[rec.code] } : null;
  };
}
