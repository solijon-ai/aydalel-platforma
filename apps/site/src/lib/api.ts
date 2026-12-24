/**
 * Ommaviy API (server tomonda, ISR). Topilmadi (404) — `null`. API ishlamasa (5xx, timeout,
 * tarmoq) ish paytida `ApiUnavailableError` tashlanadi: ISR oxirgi yaxshi sahifani saqlaydi,
 * 404 yoki bo'sh katalog keshlanmaydi. Build paytida esa `null` / bo'sh katalog (build to'xtamaydi).
 * Tasniflash qoidasi: `lib/apiFetch.ts`.
 */

import "server-only";

import { ApiUnavailableError, fetchJson, isBuildPhase } from "./apiFetch";
import { isBotUsername } from "./bot";
import { REVALIDATE_SECONDS, serverApiUrl, tenantSlug } from "./config";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "./i18n/locales";
import { parseHouses, type PublicHouses } from "./houses";
import { localesWithOwnName } from "./localized";

export interface ProductAttribute {
  key: string;
  label: string;
  value: unknown;
  raw: unknown;
}

export interface Product {
  sku: string;
  name: string;
  category: string | null;
  /** Kategoriyaning tarjima qilingan nomi (tenant sozlamasidan); bo'lmasa kod ko'rsatiladi. */
  categoryName: string | null;
  unit: string | null;
  description: string;
  photos: string[];
  attributes: ProductAttribute[];
  price_from: Record<string, string>;
  availability: "in_stock" | "on_order" | null;
}

export interface SiteProfile {
  name: string;
  languages: string[];
  default_language: string;
  currency: string;
  modules: string[];
  site: Record<string, unknown>;
  content: Record<string, unknown>;
  /** Ulangan mijozlar botining nomi (`@` siz) — saytdan botga yo'naltirish; yo'q bo'lsa null. */
  client_bot: string | null;
  /** «Mening hovlim» (`/hovli`) ishlaydimi: modul yoqilgan va zonalar sozlangan. */
  yard: boolean;
}

const TIMEOUT_MS = 6000;

function getJson(path: string, tags: string[]): Promise<unknown> {
  return fetchJson(`${serverApiUrl}${path}`, {
    headers: { Accept: "application/json" },
    next: { revalidate: REVALIDATE_SECONDS, tags },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

export function parseProduct(value: unknown): Product | null {
  const raw = asRecord(value);
  if (typeof raw.sku !== "string" || !raw.sku) return null;
  const prices: Record<string, string> = {};
  for (const [currency, amount] of Object.entries(asRecord(raw.price_from))) {
    if (/^[A-Z]{3}$/.test(currency) && (typeof amount === "string" || typeof amount === "number")) {
      prices[currency] = String(amount);
    }
  }
  const attributes: ProductAttribute[] = Array.isArray(raw.attributes)
    ? raw.attributes
        .map(asRecord)
        .filter((a) => typeof a.key === "string" && typeof a.label === "string")
        .map((a) => ({
          key: a.key as string,
          label: a.label as string,
          value: a.value,
          raw: a.raw,
        }))
    : [];
  const availability =
    raw.availability === "in_stock" || raw.availability === "on_order" ? raw.availability : null;
  return {
    sku: raw.sku,
    name: typeof raw.name === "string" && raw.name ? raw.name : raw.sku,
    category: typeof raw.category === "string" ? raw.category : null,
    categoryName:
      typeof raw.category_name === "string" && raw.category_name ? raw.category_name : null,
    unit: typeof raw.unit === "string" ? raw.unit : null,
    description: typeof raw.description === "string" ? raw.description : "",
    photos: asStrings(raw.photos),
    attributes,
    price_from: prices,
    availability,
  };
}

export async function getProfile(lang: Locale): Promise<SiteProfile | null> {
  const data = await getJson(`/api/v1/public/${encodeURIComponent(tenantSlug)}?lang=${lang}`, [
    "site-profile",
  ]);
  if (!data) return null;
  const raw = asRecord(data);
  return {
    name: typeof raw.name === "string" ? raw.name : "",
    languages: asStrings(raw.languages),
    default_language: typeof raw.default_language === "string" ? raw.default_language : "uz",
    currency: typeof raw.currency === "string" ? raw.currency : "USD",
    modules: asStrings(raw.modules),
    site: asRecord(raw.site),
    content: asRecord(raw.content),
    client_bot: isBotUsername(raw.client_bot) ? raw.client_bot : null,
    yard: raw.yard === true,
  };
}

export async function getCatalog(lang: Locale): Promise<Product[]> {
  const data = await getJson(
    `/api/v1/public/${encodeURIComponent(tenantSlug)}/catalog?lang=${lang}`,
    ["site-catalog"],
  );
  if (data === null) return [];
  if (!Array.isArray(data)) {
    // 200, lekin ro'yxat emas — API buzilgan: bo'sh katalogni keshlamaymiz (build'dan tashqari).
    if (isBuildPhase()) return [];
    throw new ApiUnavailableError("API catalog response is not a list");
  }
  return data.map(parseProduct).filter((p): p is Product => p !== null);
}

/** Saytda ko'rsatiladigan uy turlari va bo'lib to'lash rejalari; API ishlamasa — bo'sh. */
export async function getHouses(lang: Locale): Promise<PublicHouses> {
  const data = await getJson(
    `/api/v1/public/${encodeURIComponent(tenantSlug)}/houses?lang=${lang}`,
    ["site-houses"],
  ).catch(() => null);
  return data ? parseHouses(data) : { types: [], plans: [] };
}

/**
 * Bitta mahsulot. Build paytida API'ga so'rovlar sonini kamaytirish uchun (rate limit) avval
 * keshlangan katalogdan qidiriladi, topilmasa alohida endpointdan.
 */
export async function getProduct(lang: Locale, sku: string): Promise<Product | null> {
  const fromCatalog = (await getCatalog(lang)).find((p) => p.sku === sku);
  if (fromCatalog) return fromCatalog;
  const data = await getJson(
    `/api/v1/public/${encodeURIComponent(tenantSlug)}/catalog/${encodeURIComponent(sku)}?lang=${lang}`,
    ["site-catalog"],
  );
  return data ? parseProduct(data) : null;
}

/**
 * Mahsulot o'z nomi bilan bor tillar (tarjimasiz — inglizcha nusxa — tillar chiqariladi;
 * qoida: `lib/localized.ts`). So'rovlar keshlangan katalogdan o'qiladi.
 */
export async function productLocalesWithOwnName(sku: string): Promise<Locale[]> {
  const [profile, ...products] = await Promise.all([
    getProfile(DEFAULT_LOCALE),
    ...LOCALES.map((locale) => getProduct(locale, sku)),
  ]);
  const names: Partial<Record<Locale, string>> = {};
  LOCALES.forEach((locale, i) => {
    const product = products[i];
    if (product) names[locale] = product.name;
  });
  return localesWithOwnName(names, profile?.languages ?? []);
}

/** Butun katalog: SKU → o'z nomi bilan bor tillar (sitemap uchun, har tilga bitta so'rov). */
export async function catalogLocalesWithOwnName(): Promise<Map<string, Locale[]>> {
  const [profile, ...catalogs] = await Promise.all([
    getProfile(DEFAULT_LOCALE),
    ...LOCALES.map((locale) => getCatalog(locale)),
  ]);
  const names = new Map<string, Partial<Record<Locale, string>>>();
  LOCALES.forEach((locale, i) => {
    for (const product of catalogs[i] ?? []) {
      const entry = names.get(product.sku) ?? {};
      entry[locale] = product.name;
      names.set(product.sku, entry);
    }
  });
  const result = new Map<string, Locale[]>();
  for (const [sku, byLocale] of names) {
    result.set(sku, localesWithOwnName(byLocale, profile?.languages ?? []));
  }
  return result;
}
