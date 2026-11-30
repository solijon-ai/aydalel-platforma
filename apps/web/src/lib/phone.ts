/**
 * Telefon raqamini o'qishga qulay ko'rinishda chiqaradi (bazada E.164: "+998901234567").
 * O'zbekiston: "+998 90 123 45 67". Boshqa davlatlar: kod va qolgani 3 talik guruhlarda.
 * Tanimagan qiymat o'zgarishsiz qaytadi — ma'lumot yo'qolmasin.
 */
const KNOWN_CODES = [
  "998",
  "992",
  "996",
  "993",
  "994",
  "995",
  "374",
  "380",
  "375",
  "90",
  "86",
  "49",
  "48",
  "44",
  "7",
  "1",
];

export function formatPhone(value: string | null | undefined): string {
  if (!value) return "";
  const raw = value.trim();
  const m = /^\+(\d{7,15})$/.exec(raw);
  const digits = m?.[1];
  if (!digits) return raw;
  if (digits.startsWith("998") && digits.length === 12) {
    const n = digits.slice(3);
    return `+998 ${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5, 7)} ${n.slice(7)}`;
  }
  const code = KNOWN_CODES.find((c) => digits.startsWith(c)) ?? digits.slice(0, 3);
  const rest = digits.slice(code.length);
  return `+${code} ${group(rest, PATTERNS[rest.length])}`;
}

/** Milliy raqam uzunligi → guruhlar (Turkiya 10: 532 111 01 09; Xitoy 11: 138 0013 8000). */
const PATTERNS: Record<number, number[]> = {
  9: [2, 3, 2, 2],
  10: [3, 3, 2, 2],
  11: [3, 4, 4],
};

function group(digits: string, sizes: number[] | undefined): string {
  if (!sizes) return (digits.match(/\d{1,3}/g) ?? []).join(" ");
  const parts: string[] = [];
  let at = 0;
  for (const size of sizes) {
    parts.push(digits.slice(at, at + size));
    at += size;
  }
  return parts.join(" ");
}
