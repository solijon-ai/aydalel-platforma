// Pul summalari API'dan o'nlik satr sifatida keladi ("1234567.50"). Float ishlatilmaydi:
// formatlash va qo'shish satr/BigInt ustida bajariladi.

export type Lang = "uz" | "ru" | "en";

interface ParsedDecimal {
  negative: boolean;
  int: string;
  frac: string;
}

const DECIMAL_RE = /^([+-])?(\d*)(?:\.(\d*))?$/;

export function parseDecimal(value: string | number | null | undefined): ParsedDecimal | null {
  if (value === null || value === undefined) return null;
  const raw =
    typeof value === "number" ? numberToPlain(value) : value.trim().replace(/[\s_\u00a0]/g, "");
  if (raw === "") return null;
  const m = DECIMAL_RE.exec(raw.replace(",", "."));
  if (!m) return null;
  if (!m[2] && !m[3]) return null;
  const int = (m[2] ?? "").replace(/^0+(?=\d)/, "") || "0";
  const frac = m[3] ?? "";
  const isZero = /^0*$/.test(int) && /^0*$/.test(frac);
  return { negative: m[1] === "-" && !isZero, int, frac };
}

function numberToPlain(n: number): string {
  // Faqat butun son yoki kalkulyator kiritmasi uchun; summalar har doim satr bo'lib keladi.
  if (!Number.isFinite(n)) return "";
  return Number.isInteger(n) ? n.toFixed(0) : String(n);
}

function roundFrac(p: ParsedDecimal, digits: number): ParsedDecimal {
  if (p.frac.length <= digits) return { ...p, frac: p.frac.padEnd(digits, "0") };
  const scaled = BigInt(p.int + p.frac.slice(0, digits));
  const next = Number(p.frac[digits]);
  const rounded = next >= 5 ? scaled + 1n : scaled; // yarmidan yuqoriga (half-up)
  const s = rounded.toString().padStart(digits + 1, "0");
  const int = digits ? s.slice(0, -digits) : s;
  const frac = digits ? s.slice(-digits) : "";
  return { negative: p.negative && rounded !== 0n, int: int.replace(/^0+(?=\d)/, ""), frac };
}

export const NBSP = "\u00a0"; // bo'linmas bo'sh joy

function groupInt(int: string, sep: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

function separators(lang: Lang): { group: string; decimal: string } {
  return lang === "en" ? { group: ",", decimal: "." } : { group: NBSP, decimal: "," };
}

/** Oddiy son (miqdor, m², kg): ortiqcha nollarsiz, guruhlangan. */
export function formatNumber(
  value: string | number | null | undefined,
  lang: Lang,
  maxFraction = 2,
): string {
  const p = parseDecimal(value);
  if (!p) return "—";
  const r = roundFrac(p, maxFraction);
  const { group, decimal } = separators(lang);
  const frac = r.frac.replace(/0+$/, "");
  return (r.negative ? "−" : "") + groupInt(r.int, group) + (frac ? decimal + frac : "");
}

const SYMBOLS: Record<string, Partial<Record<Lang, string>> & { default: string }> = {
  USD: { default: "$" },
  EUR: { default: "€" },
  UZS: { default: "so'm", ru: "сум", en: "UZS" },
  RUB: { default: "₽" },
  CNY: { default: "¥" },
  TRY: { default: "₺" },
};

function currencySymbol(currency: string | null | undefined, lang: Lang): string {
  const code = (currency || "").toUpperCase();
  const sym = SYMBOLS[code];
  return sym ? (sym[lang] ?? sym.default) : code;
}

/** Valyuta bilan summa: "1 234 567 so'm", "$1,234.50", "1 234,50 $". UZS tiyinsiz. */
export function formatMoney(
  value: string | number | null | undefined,
  currency: string | null | undefined,
  lang: Lang,
): string {
  const p = parseDecimal(value);
  if (!p) return "—";
  const digits = (currency || "").toUpperCase() === "UZS" ? 0 : 2;
  const r = roundFrac(p, digits);
  const { group, decimal } = separators(lang);
  let frac = r.frac;
  if (digits && /^0+$/.test(frac)) frac = "";
  const num = groupInt(r.int, group) + (frac ? decimal + frac : "");
  const sign = r.negative ? "−" : "";
  const symbol = currencySymbol(currency, lang);
  if (!symbol) return sign + num;
  if (lang === "en" && symbol.length === 1) return `${sign}${symbol}${num}`;
  return `${sign}${num}${NBSP}${symbol}`;
}

/** Kartochkalar uchun qisqa ko'rinish: "12,5 mln so'm", "1,2 mlrd so'm". */
export function formatMoneyShort(
  value: string | null | undefined,
  currency: string | null | undefined,
  lang: Lang,
): string {
  const p = parseDecimal(value);
  if (!p) return "—";
  const len = p.int.length;
  if (len <= 6) return formatMoney(value, currency, lang);
  const units: Record<Lang, [string, string]> = {
    uz: ["mln", "mlrd"],
    ru: ["млн", "млрд"],
    en: ["M", "B"],
  };
  const [mln, mlrd] = units[lang];
  const big = len > 9;
  const shift = big ? 9 : 6;
  const head = p.int.slice(0, len - shift);
  const tail = p.int.slice(len - shift);
  const short = formatNumber(`${head}.${tail}`, lang, 1);
  const symbol = currencySymbol(currency, lang);
  return `${p.negative ? "−" : ""}${short}${NBSP}${big ? mlrd : mln}${symbol ? NBSP + symbol : ""}`;
}

/** Ikki o'nlik satrni aniq qo'shish (BigInt, masshtab bo'yicha). */
export function addDecimal(a: string | null | undefined, b: string | null | undefined): string {
  const zero: ParsedDecimal = { negative: false, int: "0", frac: "" };
  const pa = parseDecimal(a ?? "0") ?? zero;
  const pb = parseDecimal(b ?? "0") ?? zero;
  const scale = Math.max(pa.frac.length, pb.frac.length);
  const toBig = (p: ParsedDecimal) =>
    BigInt(p.int + p.frac.padEnd(scale, "0")) * (p.negative ? -1n : 1n);
  const sum = toBig(pa) + toBig(pb);
  const neg = sum < 0n;
  const s = (neg ? -sum : sum).toString().padStart(scale + 1, "0");
  const int = scale ? s.slice(0, -scale) : s;
  const frac = scale ? s.slice(-scale) : "";
  return (neg ? "-" : "") + int + (frac ? "." + frac : "");
}

/** Progress satri ("0.734") → butun foiz (73). */
export function toPercent(value: string | number | null | undefined): number | null {
  const p = parseDecimal(value);
  if (!p) return null;
  const frac = p.frac.padEnd(2, "0");
  const shifted: ParsedDecimal = {
    negative: p.negative,
    int: (p.int + frac.slice(0, 2)).replace(/^0+(?=\d)/, ""),
    frac: frac.slice(2),
  };
  const r = roundFrac(shifted, 0);
  const n = Number(r.int);
  return r.negative ? -n : n;
}

/** Foydalanuvchi kiritgan sonni API uchun normal satrga ("12,5" → "12.5"); noto'g'ri bo'lsa null. */
export function normalizeDecimalInput(value: string): string | null {
  const p = parseDecimal(value);
  if (!p || p.negative) return null;
  return p.int + (p.frac ? "." + p.frac : "");
}

export function isPositive(value: string | null | undefined): boolean {
  const p = parseDecimal(value);
  return Boolean(p && !p.negative && /[1-9]/.test(p.int + p.frac));
}

export function negate(value: string): string {
  const p = parseDecimal(value);
  if (!p) return "0";
  const body = p.int + (p.frac ? "." + p.frac : "");
  return p.negative || !/[1-9]/.test(p.int + p.frac) ? body : "-" + body;
}

/** Aniq bo'lish 10^n ga (kg → t: n = 3), satr ustida. */
export function divPow10(value: string | null | undefined, n: number): string | null {
  const p = parseDecimal(value);
  if (!p) return null;
  const digits = (p.int + p.frac).padStart(p.int.length + n, "0");
  const point = digits.length - p.frac.length - n;
  const int = digits.slice(0, point).replace(/^0+(?=\d)/, "") || "0";
  const frac = digits.slice(point);
  return (p.negative ? "-" : "") + int + (frac ? "." + frac : "");
}

/** Aniq ko'paytirish (BigInt); natija `digits` kasr xonasigacha yaxlitlanadi (yarmidan yuqoriga). */
export function mulDecimal(
  a: string | null | undefined,
  b: string | null | undefined,
  digits = 2,
): string {
  const pa = parseDecimal(a ?? "0");
  const pb = parseDecimal(b ?? "0");
  if (!pa || !pb) return roundedString({ negative: false, int: "0", frac: "" }, digits);
  const scale = pa.frac.length + pb.frac.length;
  const product = (BigInt(pa.int + pa.frac) * BigInt(pb.int + pb.frac))
    .toString()
    .padStart(scale + 1, "0");
  const int = scale ? product.slice(0, -scale) : product;
  const frac = scale ? product.slice(-scale) : "";
  return roundedString({ negative: pa.negative !== pb.negative, int, frac }, digits);
}

function roundedString(p: ParsedDecimal, digits: number): string {
  const r = roundFrac(p, digits);
  return (r.negative ? "-" : "") + (r.int || "0") + (r.frac ? "." + r.frac : "");
}

/** Summaning foizi: `percentOf("1500.00", "10")` → `"150.00"`. */
export function percentOf(amount: string | null | undefined, percent: string | number): string {
  return mulDecimal(amount, divPow10(String(percent), 2) ?? "0", 2);
}

/** Ikki o'nlik satrni solishtirish: a < b → -1, teng → 0, a > b → 1. */
export function compareDecimal(
  a: string | null | undefined,
  b: string | null | undefined,
): -1 | 0 | 1 {
  const diff = parseDecimal(addDecimal(a, negate(b ?? "0")));
  if (!diff || !/[1-9]/.test(diff.int + diff.frac)) return 0;
  return diff.negative ? -1 : 1;
}

/**
 * Ulush foizda, bitta kasr xonasi bilan: `shareOf("150", "1500")` → `"10"`,
 * `shareOf("1", "3")` → `"33.3"`. Maxraj nol yoki noto'g'ri bo'lsa — null.
 */
export function shareOf(
  part: string | null | undefined,
  whole: string | null | undefined,
): string | null {
  const pp = parseDecimal(part ?? "");
  const pw = parseDecimal(whole ?? "");
  if (!pp || !pw || pp.negative || pw.negative) return null;
  const scale = Math.max(pp.frac.length, pw.frac.length);
  const n = BigInt(pp.int + pp.frac.padEnd(scale, "0"));
  const d = BigInt(pw.int + pw.frac.padEnd(scale, "0"));
  if (d === 0n) return null;
  // foiz × 10 (bitta kasr xonasi), yarmidan yuqoriga yaxlitlash
  const tenths = (n * 2000n + d) / (2n * d);
  const s = tenths.toString().padStart(2, "0");
  const frac = s.slice(-1);
  return s.slice(0, -1) + (frac === "0" ? "" : "." + frac);
}
