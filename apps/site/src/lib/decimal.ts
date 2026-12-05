/**
 * Kichik o'nlik arifmetika (BigInt, float'siz) — pul va miqdorlar uchun (CLAUDE.md: "Pul: Decimal,
 * float yo'q"). Qiymat: butun son + kasr xonalari soni (`scale`).
 */

export interface Dec {
  value: bigint;
  scale: number;
}

const DEC_RE = /^(-)?(\d+)(?:\.(\d+))?$/;

/** "12,5" / "1 200.75" / 12.5 → Dec; son emas bo'lsa `null`. */
export function dec(input: string | number | null | undefined): Dec | null {
  if (input === null || input === undefined) return null;
  const raw = (typeof input === "number" ? String(input) : input)
    .replace(/[\s ]/g, "")
    .replace(",", ".");
  const match = DEC_RE.exec(raw);
  if (!match) return null;
  const frac = match[3] ?? "";
  const value = BigInt((match[2] ?? "0") + frac) * (match[1] ? -1n : 1n);
  return { value, scale: frac.length };
}

function pow10(n: number): bigint {
  return 10n ** BigInt(n);
}

/** Kasr xonalarini `scale` ga keltiradi (yaxlitlash: `mode`). */
export function rescale(a: Dec, scale: number, mode: "half" | "up" | "down" = "half"): Dec {
  if (scale === a.scale) return a;
  if (scale > a.scale) return { value: a.value * pow10(scale - a.scale), scale };
  const div = pow10(a.scale - scale);
  const q = a.value / div;
  const r = a.value % div;
  if (r === 0n) return { value: q, scale };
  const sign = a.value < 0n ? -1n : 1n;
  let adjust = 0n;
  if (mode === "up") adjust = sign;
  else if (mode === "half" && (r < 0n ? -r : r) * 2n >= div) adjust = sign;
  return { value: q + adjust, scale };
}

export function add(a: Dec, b: Dec): Dec {
  const scale = Math.max(a.scale, b.scale);
  return { value: rescale(a, scale).value + rescale(b, scale).value, scale };
}

export function mul(a: Dec, b: Dec): Dec {
  return { value: a.value * b.value, scale: a.scale + b.scale };
}

/** a / b, natija `scale` xonali (yaxlitlash `mode`); b = 0 bo'lsa `null`. */
export function div(
  a: Dec,
  b: Dec,
  scale: number,
  mode: "half" | "up" | "down" = "half",
): Dec | null {
  if (b.value === 0n) return null;
  // a/b = (a.value / 10^a.s) / (b.value / 10^b.s); keyin `scale` + 1 xona bilan yaxlitlanadi
  const extra = scale + 1;
  const num = a.value * pow10(b.scale + extra);
  const den = b.value * pow10(a.scale);
  const q = num / den;
  const exact = num % den === 0n;
  // Qoldiq bo'lsa, "up" uchun bitta kichik birlik qo'shamiz (aniq yaxlitlash yuqoriga)
  const raw: Dec = {
    value: exact ? q : q + (q < 0n ? -1n : 1n) * (mode === "up" ? 1n : 0n),
    scale: extra,
  };
  return rescale(raw, scale, mode);
}

/** Yuqoriga butun songacha (dona, mashina). */
export function ceilInt(a: Dec): bigint {
  return rescale(a, 0, "up").value;
}

export function cmp(a: Dec, b: Dec): number {
  const scale = Math.max(a.scale, b.scale);
  const x = rescale(a, scale).value;
  const y = rescale(b, scale).value;
  return x === y ? 0 : x < y ? -1 : 1;
}

export function isPositive(a: Dec | null): a is Dec {
  return Boolean(a && a.value > 0n);
}

/** Dec → "1234.5" (ortiqcha nollarsiz; `minScale` xonagacha saqlanadi). */
export function str(a: Dec, minScale = 0): string {
  const negative = a.value < 0n;
  const digits = (negative ? -a.value : a.value).toString().padStart(a.scale + 1, "0");
  const int = a.scale ? digits.slice(0, -a.scale) : digits;
  let frac = a.scale ? digits.slice(-a.scale) : "";
  frac = frac.replace(/0+$/, "");
  if (frac.length < minScale) frac = frac.padEnd(minScale, "0");
  return `${negative && (int !== "0" || frac) ? "-" : ""}${int}${frac ? `.${frac}` : ""}`;
}

/** Faqat ko'rinish/geometriya uchun (pul hisobida ishlatilmaydi). */
export function toNumber(a: Dec): number {
  return Number(str(a));
}
