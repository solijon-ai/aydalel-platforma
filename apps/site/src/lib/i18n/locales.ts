/** Sayt tillari va Accept-Language bo'yicha tilni tanlash (sof funksiyalar, testlanadi). */

export const LOCALES = ["uz", "ru", "en", "tr", "zh"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "uz";
export const LOCALE_COOKIE = "NEXT_LOCALE";

/** Til tanlagichida ko'rsatiladigan nomlar (har bir til o'z nomi bilan). */
export const LOCALE_NAMES: Record<Locale, string> = {
  uz: "O'zbekcha",
  ru: "Русский",
  en: "English",
  tr: "Türkçe",
  zh: "中文",
};

/** Intl (sana, raqam, valyuta) uchun BCP 47 teglari. */
export const INTL_LOCALE: Record<Locale, string> = {
  uz: "uz-Latn-UZ",
  ru: "ru-RU",
  en: "en-US",
  tr: "tr-TR",
  zh: "zh-CN",
};

/** OpenGraph `og:locale` qiymatlari. */
export const OG_LOCALE: Record<Locale, string> = {
  uz: "uz_UZ",
  ru: "ru_RU",
  en: "en_US",
  tr: "tr_TR",
  zh: "zh_CN",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

interface WeightedTag {
  tag: string;
  q: number;
  order: number;
}

/** `Accept-Language` sarlavhasini q-qiymatlar bo'yicha tartiblangan teglarga ajratadi. */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) return [];
  const tags: WeightedTag[] = [];
  header.split(",").forEach((part, order) => {
    const [rawTag, ...params] = part.trim().split(";");
    const tag = (rawTag ?? "").trim().toLowerCase();
    if (!tag) return;
    let q = 1;
    for (const param of params) {
      const [key, value] = param.trim().split("=");
      if (key === "q" && value !== undefined) {
        const parsed = Number.parseFloat(value);
        q = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 1) : 0;
      }
    }
    if (q > 0) tags.push({ tag, q, order });
  });
  tags.sort((a, b) => b.q - a.q || a.order - b.order);
  return tags.map((t) => t.tag);
}

/** MDH tillari — rus tilini tushunadigan mintaqa. */
const RU_REGION = new Set(["kk", "ky", "tg", "be", "uk", "hy", "ka", "mn", "ab", "os"]);
/** Turk tiliga yaqin turkiy tillar. */
const TR_REGION = new Set(["az", "tk", "crh", "gag", "ku"]);
/** Xitoy tilining boshqa yozuv/lahja teglari. */
const ZH_REGION = new Set(["yue", "wuu", "hak", "nan", "cmn", "gan", "hsn"]);

/**
 * Saytda bo'lmagan til uchun mintaqaviy til: MDH → rus, turkiy → turk, xitoy lahjalari → xitoy,
 * qolgan hammasi (Yevropa, Amerika, Yaqin Sharq, Osiyo) → ingliz.
 */
export function regionalLocale(tag: string): Locale {
  const primary = tag.toLowerCase().split("-")[0] ?? "";
  if (RU_REGION.has(primary)) return "ru";
  if (TR_REGION.has(primary)) return "tr";
  if (ZH_REGION.has(primary)) return "zh";
  return "en";
}

/**
 * Brauzer tillaridan saytdagi eng mosini tanlaydi: `zh-CN` → `zh`, `uz-Cyrl` → `uz`, `*` → standart.
 * Avval foydalanuvchi o'zi tanlagan til (cookie), keyin brauzer ro'yxatidagi aniq mos til; hech
 * biri mos kelmasa — birinchi tilning mintaqasi (`de` → `en`, `kk` → `ru`, `az` → `tr`).
 */
export function negotiateLocale(
  acceptLanguage: string | null | undefined,
  options: { cookie?: string | null; supported?: readonly Locale[]; fallback?: Locale } = {},
): Locale {
  const supported = options.supported ?? LOCALES;
  const fallback = options.fallback ?? DEFAULT_LOCALE;
  if (options.cookie && isLocale(options.cookie) && supported.includes(options.cookie)) {
    return options.cookie;
  }
  const tags = parseAcceptLanguage(acceptLanguage);
  for (const tag of tags) {
    if (tag === "*") break;
    const primary = tag.split("-")[0];
    const match = supported.find((locale) => locale === primary);
    if (match) return match;
  }
  const first = tags[0];
  if (!first || first === "*") return fallback;
  const regional = regionalLocale(first);
  return supported.includes(regional) ? regional : fallback;
}

/** `/ru/products/x` → `{ locale: "ru", rest: "/products/x" }`; tilsiz yo'l uchun `locale: null`. */
export function splitLocalePath(pathname: string): { locale: Locale | null; rest: string } {
  const segments = pathname.split("/");
  const first = segments[1];
  if (isLocale(first)) {
    const rest = "/" + segments.slice(2).join("/");
    return { locale: first, rest: rest === "/" ? "" : rest.replace(/\/$/, "") };
  }
  return { locale: null, rest: pathname === "/" ? "" : pathname };
}

/** Joriy yo'lni boshqa tilga o'tkazadi (til tanlagich, hreflang). */
export function localizePath(pathname: string, locale: Locale): string {
  const { rest } = splitLocalePath(pathname);
  return `/${locale}${rest}`;
}

/**
 * Til tanlagich havolasi: yo'l boshqa tilga o'tadi, so'rov satri (UTM, click ID) va `#bo'lim`
 * saqlanadi. `search`/`hash` — `location.search` / `location.hash` ko'rinishida (belgisi bilan
 * yoki belgisiz).
 */
export function localizeUrl(pathname: string, locale: Locale, search = "", hash = ""): string {
  const query = search.replace(/^\?/, "");
  const fragment = hash.replace(/^#/, "");
  return (
    localizePath(pathname, locale) + (query ? `?${query}` : "") + (fragment ? `#${fragment}` : "")
  );
}
