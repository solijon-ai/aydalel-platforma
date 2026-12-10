/**
 * Pul va foizlarni ko'rsatish. Hisob-kitob float'siz (`lib/decimal`), faqat satr formatlanadi.
 */
import { mul, parseDec, rescale, toFixed, type Dec } from "./decimal";

export type UiLang = "uz" | "ru" | "en" | "zh";

const SEPARATORS: Record<UiLang, { group: string; decimal: string }> = {
  uz: { group: " ", decimal: "," },
  ru: { group: " ", decimal: "," },
  en: { group: ",", decimal: "." },
  zh: { group: ",", decimal: "." },
};

function groupDigits(intPart: string, sep: string): string {
  let out = "";
  for (let i = 0; i < intPart.length; i++) {
    const fromEnd = intPart.length - i;
    out += intPart[i];
    if (fromEnd > 1 && fromEnd % 3 === 1) out += sep;
  }
  return out;
}

function formatDec(d: Dec, digits: number, lang: UiLang): string {
  const fixed = toFixed(rescale(d, digits), digits);
  const negative = fixed.startsWith("-");
  const body = negative ? fixed.slice(1) : fixed;
  const [intPart = "0", frac = ""] = body.split(".");
  const sep = SEPARATORS[lang];
  const grouped = groupDigits(intPart, sep.group);
  const isNegZero = negative && /^[0.]+$/.test(body);
  return (negative && !isNegZero ? "-" : "") + grouped + (frac ? sep.decimal + frac : "");
}

/** O'nlik sonni (satr) formatlaydi: "1234567.5" → "1 234 567,50". */
export function formatNumber(
  value: string | number | null | undefined,
  lang: UiLang,
  digits = 2,
): string {
  const d = parseDec(value);
  if (!d) return "—";
  return formatDec(d, digits, lang);
}

/**
 * Mayda birligi amalda ishlatilmaydigan valyutalar: kasr qismi nol bo'lsa ",00" yozilmaydi
 * ("660 000 UZS"). Kasr bo'lsa — to'liq ko'rsatiladi (aniqlik yo'qolmaydi).
 */
const WHOLE_UNIT_CURRENCIES: ReadonlySet<string> = new Set(["UZS", "JPY", "KRW"]);

/** Pul summasi: "1 250,00 USD", "660 000 UZS". Qiymat bo'lmasa "—". */
export function formatMoney(
  value: string | number | null | undefined,
  currency: string | null | undefined,
  lang: UiLang,
): string {
  const d = parseDec(value);
  if (!d) return "—";
  const whole =
    Boolean(currency && WHOLE_UNIT_CURRENCIES.has(currency.toUpperCase())) &&
    rescale(d, 2).units % 100n === 0n;
  const text = formatDec(d, whole ? 0 : 2, lang);
  return currency ? `${text} ${currency}` : text;
}

/**
 * Kurs yoki koeffitsiyent: ortiqcha nollarsiz, kamida 2 xona, ko'pi bilan `maxDigits`
 * ("12650.000000" → "12 650,00", "237.340000" → "237,34", "0.0000790" → "0,000079").
 */
export function formatRate(
  value: string | number | null | undefined,
  lang: UiLang,
  maxDigits = 6,
): string {
  const d = parseDec(value);
  if (!d) return "—";
  const fixed = toFixed(rescale(d, maxDigits), maxDigits);
  const frac = fixed.split(".")[1] ?? "";
  const digits = Math.max(2, frac.replace(/0+$/, "").length);
  return formatDec(d, Math.min(digits, maxDigits), lang);
}

/** Ulush (0.1234) → "12,3%". */
export function formatRatio(value: string | null | undefined, lang: UiLang, digits = 1): string {
  const d = parseDec(value);
  if (!d) return "—";
  return formatDec(mul(d, { units: 100n, scale: 0 }), digits, lang) + "%";
}

/** O'zgarish (0.25 → "+25,0%", -0.1 → "−10,0%"). */
export function formatDelta(value: string | null | undefined, lang: UiLang): string | null {
  const d = parseDec(value);
  if (!d) return null;
  const text = formatRatio(toFixed(d, Math.max(d.scale, 4)), lang);
  return d.units > 0n ? `+${text}` : text.replace("-", "−");
}

/** Ishorasi: 1, 0, -1 (null — qiymat yo'q). */
export function signOf(value: string | null | undefined): -1 | 0 | 1 | null {
  const d = parseDec(value);
  if (!d) return null;
  return d.units === 0n ? 0 : d.units > 0n ? 1 : -1;
}
