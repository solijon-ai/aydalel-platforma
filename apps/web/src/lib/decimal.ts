/**
 * O'nlik sonlar bilan ishlash (pul uchun). Float ishlatilmaydi: qiymat BigInt + kasr xonalari
 * soni ko'rinishida saqlanadi. API pul summalarini satr ko'rinishida qaytaradi ("1250.50").
 */

export interface Dec {
  /** Butun son ko'rinishidagi qiymat: 12.5 → units=125n, scale=1 */
  units: bigint;
  scale: number;
}

const DECIMAL_RE = /^([+-])?(\d*)(?:\.(\d*))?$/;

export function isDecimal(value: string): boolean {
  const m = DECIMAL_RE.exec(value.trim());
  return m !== null && ((m[2] ?? "") !== "" || (m[3] ?? "") !== "");
}

export function parseDec(value: string | number | null | undefined): Dec | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === "number" ? numberToPlain(value) : value.trim();
  if (text === "") return null;
  const m = DECIMAL_RE.exec(text);
  if (!m) return null;
  const intPart = m[2] ?? "";
  const fracPart = m[3] ?? "";
  if (intPart === "" && fracPart === "") return null;
  const digits = (intPart || "0") + fracPart;
  let units = BigInt(digits);
  if (m[1] === "-") units = -units;
  return { units, scale: fracPart.length };
}

function numberToPlain(value: number): string {
  if (!Number.isFinite(value)) return "";
  // Faqat butun sonlar uchun (masalan, miqdorlar); kasrli float'lar satr sifatida keladi.
  return Number.isInteger(value) ? value.toFixed(0) : String(value);
}

function pow10(n: number): bigint {
  return 10n ** BigInt(n);
}

export function rescale(d: Dec, scale: number): Dec {
  if (scale === d.scale) return d;
  if (scale > d.scale) return { units: d.units * pow10(scale - d.scale), scale };
  // Yaxlitlash: yarmidan yuqoriga (half-up, noldan uzoqlashtirib).
  const factor = pow10(d.scale - scale);
  const negative = d.units < 0n;
  const abs = negative ? -d.units : d.units;
  let q = abs / factor;
  const r = abs % factor;
  if (r * 2n >= factor) q += 1n;
  return { units: negative ? -q : q, scale };
}

export function add(a: Dec, b: Dec): Dec {
  const scale = Math.max(a.scale, b.scale);
  return { units: rescale(a, scale).units + rescale(b, scale).units, scale };
}

export function sub(a: Dec, b: Dec): Dec {
  const scale = Math.max(a.scale, b.scale);
  return { units: rescale(a, scale).units - rescale(b, scale).units, scale };
}

export function mul(a: Dec, b: Dec): Dec {
  return { units: a.units * b.units, scale: a.scale + b.scale };
}

export function cmp(a: Dec, b: Dec): number {
  const d = sub(a, b).units;
  return d === 0n ? 0 : d > 0n ? 1 : -1;
}

export function isZero(d: Dec): boolean {
  return d.units === 0n;
}

/** "12.50" kabi satr (kasr xonalari aniq `scale` ta). */
export function toFixed(d: Dec, scale: number): string {
  const r = rescale(d, scale);
  const negative = r.units < 0n;
  const abs = (negative ? -r.units : r.units).toString().padStart(scale + 1, "0");
  const intPart = scale > 0 ? abs.slice(0, abs.length - scale) : abs;
  const frac = scale > 0 ? abs.slice(abs.length - scale) : "";
  return (negative ? "-" : "") + intPart + (frac ? "." + frac : "");
}

/** Satrlar yig'indisi (null'lar tashlab ketiladi). */
export function sumStrings(values: (string | null | undefined)[]): string {
  let total: Dec = { units: 0n, scale: 2 };
  for (const v of values) {
    const d = parseDec(v);
    if (d) total = add(total, d);
  }
  return toFixed(total, Math.max(2, total.scale));
}

/** miqdor × narx (ikkalasi satr). Natija 2 xonali satr yoki null. */
export function multiplyStrings(
  a: string | null | undefined,
  b: string | null | undefined,
): string | null {
  const x = parseDec(a);
  const y = parseDec(b);
  if (!x || !y) return null;
  return toFixed(mul(x, y), 2);
}

/**
 * Ulush a / b (masalan, fakt / reja) — `scale` xonali satr, yarmidan yuqoriga yaxlitlanadi.
 * Faqat ko'rsatish uchun; b nol yoki qiymat yo'q bo'lsa null.
 */
export function divideStrings(
  a: string | null | undefined,
  b: string | null | undefined,
  scale = 4,
): string | null {
  const x = parseDec(a);
  const y = parseDec(b);
  if (!x || !y || isZero(y)) return null;
  // x/y = (xu / 10^xs) / (yu / 10^ys); natija `scale + 1` xona bilan hisoblanib yaxlitlanadi.
  const extra = scale + 1;
  let num = x.units * pow10(y.scale + extra);
  let den = y.units * pow10(x.scale);
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  return toFixed(rescale({ units: num / den, scale: extra }, scale), scale);
}
