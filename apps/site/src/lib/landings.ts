/**
 * Kategoriya sahifalari (SEO "kirish sahifalari"): har bir mahsulot turi — alohida manzil, kalit
 * so'zli sarlavha, matn, savol-javob va shu turdagi mahsulotlar ro'yxati. Masalan `/ru/bruschatka`
 * "брусчатка цена" so'roviga, `/uz/granit-plitka` — "granit plitka narxi" so'roviga javob beradi.
 *
 * Manzil har tilda o'z kalit so'zi bilan (lotin harflarida). Boshqa tilning manzili bilan kelinsa
 * (til almashtirgich faqat prefiksni almashtiradi: `/uz/granitnaya-plitka`) — o'z tilidagi manzilga
 * doimiy yo'naltiriladi. Matnlar `i18n/landings/<til>.ts` da; mahsulotlar va narxlar — API'dan.
 */

import type { Product } from "./api";
import { LOCALES, type Locale } from "./i18n/locales";

export const LANDING_CODES = ["granite", "steps", "paving", "curb", "strip", "blocks"] as const;
export type LandingCode = (typeof LANDING_CODES)[number];

export const LANDING_SLUGS: Record<LandingCode, Record<Locale, string>> = {
  granite: {
    uz: "granit-plitka",
    ru: "granitnaya-plitka",
    en: "granite-tiles",
    tr: "granit-plaka",
    zh: "granite-tiles",
  },
  steps: {
    uz: "granit-zinapoya",
    ru: "granitnye-stupeni",
    en: "granite-stairs",
    tr: "granit-basamak",
    zh: "granite-stairs",
  },
  paving: {
    uz: "bruschatka",
    ru: "bruschatka",
    en: "paving-stones",
    tr: "parke-tasi",
    zh: "paving-stones",
  },
  curb: {
    uz: "bordyur",
    ru: "bordyur",
    en: "curbstones",
    tr: "bordur-tasi",
    zh: "curbstones",
  },
  strip: {
    uz: "granit-polosa",
    ru: "granitnaya-polosa",
    en: "granite-strips",
    tr: "granit-serit",
    zh: "granite-strips",
  },
  blocks: {
    uz: "shlakoblok",
    ru: "shlakoblok",
    en: "cinder-blocks",
    tr: "briket",
    zh: "cinder-blocks",
  },
};

/** Mahsulot kategoriya kodlari (API) → sahifa. Ko'plik/birlik va sinonimlar hisobga olinadi. */
const CATEGORY_ALIASES: Record<string, LandingCode> = {
  granite: "granite",
  tiles: "granite",
  boards: "granite",
  steps: "steps",
  stairs: "steps",
  paving: "paving",
  pavers: "paving",
  curb: "curb",
  curbs: "curb",
  strip: "strip",
  strips: "strip",
  blocks: "blocks",
  block: "blocks",
};

export function landingForCategory(code: string | null | undefined): LandingCode | null {
  if (!code) return null;
  const key = code
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return CATEGORY_ALIASES[key] ?? null;
}

/** Tilsiz yo'l: `/granit-plitka` (sahifa metama'lumoti va sitemap uchun). */
export function landingPath(code: LandingCode, lang: Locale): string {
  return `/${LANDING_SLUGS[code][lang]}`;
}

/** Har bir til uchun o'z yo'li (hreflang). */
export function landingPaths(code: LandingCode): Record<Locale, string> {
  return Object.fromEntries(LOCALES.map((l) => [l, landingPath(code, l)])) as Record<
    Locale,
    string
  >;
}

/**
 * Manzildagi slug → sahifa. `exact` — slug aynan shu tilniki (aks holda boshqa tilning slugi:
 * o'z tilidagi manzilga yo'naltiriladi). Topilmasa `null`.
 */
export function landingBySlug(
  lang: Locale,
  slug: string,
): { code: LandingCode; exact: boolean } | null {
  const s = slug.trim().toLowerCase();
  for (const code of LANDING_CODES) {
    if (LANDING_SLUGS[code][lang] === s) return { code, exact: true };
  }
  for (const code of LANDING_CODES) {
    if (LOCALES.some((l) => LANDING_SLUGS[code][l] === s)) return { code, exact: false };
  }
  return null;
}

/** Katalogdan shu sahifaga tegishli mahsulotlar (katalog tartibida). */
export function landingProducts(code: LandingCode, catalog: readonly Product[]): Product[] {
  return catalog.filter((p) => landingForCategory(p.category) === code);
}
