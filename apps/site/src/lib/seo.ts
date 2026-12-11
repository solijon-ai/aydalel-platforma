/** hreflang, canonical va JSON-LD (Organization, LocalBusiness, Product). */

import type { Metadata } from "next";

import { siteUrl } from "./config";
import type { SiteSettings } from "./content";
import { DEFAULT_LOCALE, LOCALES, OG_LOCALE, type Locale } from "./i18n/locales";

/**
 * hreflang ro'yxati: `locales` dagi tillar + `x-default` (standart tilga). `base` — mutlaq manzil
 * uchun prefiks (sitemap), sahifa metama'lumotida bo'sh (nisbiy yo'l, `metadataBase` to'ldiradi).
 * HTML va sitemap shu bitta funksiyadan foydalanadi — ikkalasi bir-biridan farq qilmasin.
 */
export function hreflangs(
  path: string,
  locales: readonly Locale[] = LOCALES,
  base = "",
): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of LOCALES) {
    if (locales.includes(locale)) languages[locale] = `${base}/${locale}${path}`;
  }
  languages["x-default"] = `${base}/${DEFAULT_LOCALE}${path}`;
  return languages;
}

/**
 * Har tilda boshqa yo'l (kategoriya sahifalari: `/uz/granit-plitka`, `/ru/granitnaya-plitka`).
 * `x-default` — standart tildagi yo'l.
 */
export function hreflangPaths(
  paths: Readonly<Record<Locale, string>>,
  base = "",
): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of LOCALES) languages[locale] = `${base}/${locale}${paths[locale]}`;
  languages["x-default"] = `${base}/${DEFAULT_LOCALE}${paths[DEFAULT_LOCALE]}`;
  return languages;
}

/** `alternates()` ning har tilda alohida yo'lli varianti. */
export function alternatesByLocale(
  lang: Locale,
  paths: Readonly<Record<Locale, string>>,
): Metadata["alternates"] {
  return { canonical: `/${lang}${paths[lang]}`, languages: hreflangPaths(paths) };
}

/**
 * `path` — tilsiz yo'l (`""`, `/products/x`, `/privacy`). `locales` — sahifaning o'z matni bor
 * tillar (standart: hammasi); tarjimasiz (inglizcha nusxa) tillar hreflang'ga kiritilmaydi.
 * Kanonik — har doim sahifaning o'zi.
 */
export function alternates(
  lang: Locale,
  path: string,
  locales: readonly Locale[] = LOCALES,
): Metadata["alternates"] {
  return { canonical: `/${lang}${path}`, languages: hreflangs(path, locales) };
}

/**
 * Standart ulashish rasmi (1200×630): bosh sahifa filmining yakuniy kadri (granit hovli va uy).
 * Matnsiz — barcha tillar uchun bitta fayl; manbasi `public/media/CREDITS.md` da.
 */
export const DEFAULT_OG_IMAGE = { url: "/media/og-default.jpg", width: 1200, height: 630 } as const;

type OgImage = string | { url: string; width?: number; height?: number; alt?: string };

function socialImages(siteName: string, images?: string[]): OgImage[] {
  return images?.length ? images : [{ ...DEFAULT_OG_IMAGE, alt: siteName }];
}

/** Sahifaning o'z rasmi bo'lmasa (`images` bo'sh) — standart ulashish rasmi qo'yiladi. */
export function openGraph(
  lang: Locale,
  path: string,
  title: string,
  description: string,
  siteName: string,
  images?: string[],
): Metadata["openGraph"] {
  return {
    type: "website",
    url: `/${lang}${path}`,
    title,
    description,
    siteName,
    locale: OG_LOCALE[lang],
    alternateLocale: LOCALES.filter((l) => l !== lang).map((l) => OG_LOCALE[l]),
    images: socialImages(siteName, images),
  };
}

/** Twitter/X kartasi — Open Graph bilan bir xil sarlavha, tavsif va rasm. */
export function twitterCard(
  title: string,
  description: string,
  siteName: string,
  images?: string[],
): Metadata["twitter"] {
  return {
    card: "summary_large_image",
    title,
    description,
    images: socialImages(siteName, images),
  };
}

/** Sahifa metama'lumotining ijtimoiy qismi: `{ openGraph, twitter }` (generateMetadata'ga yoyiladi). */
export function social(
  lang: Locale,
  path: string,
  title: string,
  description: string,
  siteName: string,
  images?: string[],
): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: openGraph(lang, path, title, description, siteName, images),
    twitter: twitterCard(title, description, siteName, images),
  };
}

/** `<script type="application/ld+json">` ichida xavfsiz bo'lishi uchun `<` qochiriladi. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * schema.org `openingHours` formati ("Mo-Fr 09:00-18:00", bir nechtasi "," yoki ";" bilan).
 * Sozlamadagi ish vaqti erkin matn bo'lishi mumkin ("Du–Sha 9:00–18:00") — unday bo'lsa qo'yilmaydi.
 */
const OPENING_HOURS_RE =
  /^(Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))?(,(Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))?)* ([01]\d|2[0-4]):[0-5]\d-([01]\d|2[0-4]):[0-5]\d$/;

export function machineOpeningHours(hours: string | undefined): string[] | null {
  if (!hours) return null;
  const parts = hours
    .split(/\s*[;\n]\s*|,\s+(?=(?:Mo|Tu|We|Th|Fr|Sa|Su))/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length || !parts.every((p) => OPENING_HOURS_RE.test(p))) return null;
  return parts;
}

/**
 * Organization + WebSite har doim; LocalBusiness faqat manzil bor bo'lsa (Google'da `address`
 * majburiy — manzilsiz LocalBusiness "Missing field address" xatosini beradi).
 * Entity `url` — kanonik sayt manzili (tilga bog'liq emas).
 */
export function organizationJsonLd(name: string, settings: SiteSettings, lang: Locale): unknown {
  const url = siteUrl;
  const sameAs = [
    settings.instagramUrl,
    settings.telegramUrl,
    settings.facebookUrl,
    settings.youtubeUrl,
  ].filter(Boolean);
  const organization: Record<string, unknown> = {
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name,
    url,
    ...(settings.legalName ? { legalName: settings.legalName } : {}),
    // Logotip yuklanmagan bo'lsa — sayt belgisi (Google bilim paneli uchun logo kerak)
    logo: settings.logoUrl || `${siteUrl}/icon.svg`,
    ...(settings.phones[0] ? { telephone: settings.phones[0] } : {}),
    ...(settings.email ? { email: settings.email } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
  const graph: Record<string, unknown>[] = [organization];
  const address = settings.address?.trim();
  if (address) {
    const openingHours = machineOpeningHours(settings.hours);
    graph.push({
      "@type": "LocalBusiness",
      "@id": `${siteUrl}/#business`,
      name,
      url,
      parentOrganization: { "@id": `${siteUrl}/#organization` },
      address: { "@type": "PostalAddress", streetAddress: address },
      ...(settings.phones[0] ? { telephone: settings.phones[0] } : {}),
      ...(settings.email ? { email: settings.email } : {}),
      ...(settings.map
        ? {
            geo: {
              "@type": "GeoCoordinates",
              latitude: settings.map.lat,
              longitude: settings.map.lng,
            },
          }
        : {}),
      ...(settings.logoUrl ? { image: settings.logoUrl } : {}),
      ...(openingHours ? { openingHours } : {}),
    });
  }
  graph.push({
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name,
    url: siteUrl,
    inLanguage: lang,
    publisher: { "@id": `${siteUrl}/#organization` },
  });
  return { "@context": "https://schema.org", "@graph": graph };
}

/** Ko'p beriladigan savollar — qidiruvda savol-javob ko'rinishi (FAQPage). */
export function faqJsonLd(items: { q: string; a: string }[]): unknown | null {
  const valid = items.filter((i) => i.q.trim() && i.a.trim());
  if (!valid.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: valid.map((i) => ({
      "@type": "Question",
      name: i.q,
      acceptedAnswer: { "@type": "Answer", text: i.a },
    })),
  };
}

/**
 * Qidiruv tizimlarida saytni tasdiqlash kodlari (Google Search Console, Yandex Webmaster, Bing, Baidu).
 * Serverda o'qiladi (ISR qayta yig'ishda ham), shuning uchun kodni o'zgartirish uchun build shart emas.
 */
export function siteVerification(): Metadata["verification"] {
  const google = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const yandex = process.env.YANDEX_VERIFICATION?.trim();
  const bing = process.env.BING_VERIFICATION?.trim();
  const baidu = process.env.BAIDU_VERIFICATION?.trim();
  if (!google && !yandex && !bing && !baidu) return undefined;
  const other = {
    ...(bing ? { "msvalidate.01": bing } : {}),
    ...(baidu ? { "baidu-site-verification": baidu } : {}),
  };
  return {
    ...(google ? { google } : {}),
    ...(yandex ? { yandex } : {}),
    ...(bing || baidu ? { other } : {}),
  };
}

/** Sayt birligi → UN/CEFACT kodi (schema.org `unitCode`). Noma'lum birlikda null. */
const UNIT_CODES: Record<string, string> = {
  m2: "MTK",
  m: "MTR",
  cm: "CMT",
  pcs: "H87",
  t: "TNE",
  kg: "KGM",
};

export function unitCode(unit: string | null | undefined): string | null {
  return unit ? (UNIT_CODES[unit] ?? null) : null;
}

/**
 * Product JSON-LD faqat narx bor bo'lsa: Google Product natijasi uchun `offers`, `review` yoki
 * `aggregateRating` majburiy; sharh/reyting o'ylab topilmaydi, shuning uchun narxsiz — null.
 * Narx birlik uchun (m², dona...) — `UnitPriceSpecification` bilan.
 */
export function productJsonLd(input: {
  lang: Locale;
  sku: string;
  name: string;
  description: string;
  /** Mahsulot tavsifi bo'sh bo'lsa ishlatiladigan meta tavsif. */
  fallbackDescription?: string;
  category: string | null;
  images: string[];
  price: { currency: string; amount: string } | null;
  unit?: string | null;
  availability: "in_stock" | "on_order" | null;
  brand: string;
}): unknown | null {
  if (!input.price) return null;
  const url = `${siteUrl}/${input.lang}/products/${encodeURIComponent(input.sku)}`;
  const description = input.description.trim() || input.fallbackDescription?.trim() || "";
  const { amount, currency } = input.price;
  const code = unitCode(input.unit);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    sku: input.sku,
    name: input.name,
    url,
    ...(description ? { description } : {}),
    ...(input.category ? { category: input.category } : {}),
    ...(input.images.length ? { image: input.images } : {}),
    brand: { "@type": "Brand", name: input.brand },
    offers: {
      "@type": "Offer",
      price: amount,
      priceCurrency: currency,
      url,
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@id": `${siteUrl}/#organization` },
      ...(input.availability
        ? {
            availability:
              input.availability === "in_stock"
                ? "https://schema.org/InStock"
                : "https://schema.org/PreOrder",
          }
        : {}),
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: amount,
        priceCurrency: currency,
        ...(code
          ? { referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: code } }
          : {}),
      },
    },
  };
}

/** Katalog sahifasi: mahsulotlar ro'yxati (ItemList), har biri mahsulot sahifasiga mutlaq havola. */
export function itemListJsonLd(
  lang: Locale,
  items: { sku: string; name: string }[],
  name?: string,
): unknown | null {
  if (!items.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    ...(name ? { name } : {}),
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: `${siteUrl}/${lang}/products/${encodeURIComponent(item.sku)}`,
      name: item.name,
    })),
  };
}

/**
 * Sahifa yo'li (BreadcrumbList): qidiruv natijasida manzil o'rniga "Bosh sahifa › Mahsulotlar ›
 * ..." ko'rinadi. `path` — tilsiz yo'l ("" — bosh sahifa); oxirgi element joriy sahifa.
 */
export function breadcrumbJsonLd(
  lang: Locale,
  items: { name: string; path: string }[],
): unknown | null {
  if (items.length < 2) return null;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${siteUrl}/${lang}${item.path}`,
    })),
  };
}
