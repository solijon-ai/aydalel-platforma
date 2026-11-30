/** hreflang, canonical va JSON-LD (Organization, LocalBusiness, Product). */

import type { Metadata } from "next";

import { siteUrl } from "./config";
import type { SiteSettings } from "./content";
import { DEFAULT_LOCALE, LOCALES, OG_LOCALE, type Locale } from "./i18n/locales";

/** `path` — tilsiz yo'l (`""`, `/products/x`, `/privacy`). */
export function alternates(lang: Locale, path: string): Metadata["alternates"] {
  const languages: Record<string, string> = {};
  for (const locale of LOCALES) languages[locale] = `/${locale}${path}`;
  languages["x-default"] = `/${DEFAULT_LOCALE}${path}`;
  return { canonical: `/${lang}${path}`, languages };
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

export function organizationJsonLd(name: string, settings: SiteSettings, lang: Locale): unknown {
  const url = `${siteUrl}/${lang}`;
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
    ...(sameAs.length ? { sameAs } : {}),
  };
  const business: Record<string, unknown> = {
    "@type": "LocalBusiness",
    "@id": `${siteUrl}/#business`,
    name,
    url,
    parentOrganization: { "@id": `${siteUrl}/#organization` },
    ...(settings.phones[0] ? { telephone: settings.phones[0] } : {}),
    ...(settings.email ? { email: settings.email } : {}),
    ...(settings.address
      ? { address: { "@type": "PostalAddress", streetAddress: settings.address } }
      : {}),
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
  };
  const website: Record<string, unknown> = {
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name,
    url: siteUrl,
    inLanguage: lang,
    publisher: { "@id": `${siteUrl}/#organization` },
  };
  return { "@context": "https://schema.org", "@graph": [organization, business, website] };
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
 * Qidiruv tizimlarida saytni tasdiqlash kodlari (Google Search Console, Yandex Webmaster, Bing).
 * Serverda o'qiladi (ISR qayta yig'ishda ham), shuning uchun kodni o'zgartirish uchun build shart emas.
 */
export function siteVerification(): Metadata["verification"] {
  const google = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const yandex = process.env.YANDEX_VERIFICATION?.trim();
  const bing = process.env.BING_VERIFICATION?.trim();
  if (!google && !yandex && !bing) return undefined;
  return {
    ...(google ? { google } : {}),
    ...(yandex ? { yandex } : {}),
    ...(bing ? { other: { "msvalidate.01": bing } } : {}),
  };
}

export function productJsonLd(input: {
  lang: Locale;
  sku: string;
  name: string;
  description: string;
  category: string | null;
  images: string[];
  price: { currency: string; amount: string } | null;
  availability: "in_stock" | "on_order" | null;
  brand: string;
}): unknown {
  const url = `${siteUrl}/${input.lang}/products/${encodeURIComponent(input.sku)}`;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    sku: input.sku,
    name: input.name,
    url,
    ...(input.description ? { description: input.description } : {}),
    ...(input.category ? { category: input.category } : {}),
    ...(input.images.length ? { image: input.images } : {}),
    brand: { "@type": "Brand", name: input.brand },
    ...(input.price
      ? {
          offers: {
            "@type": "AggregateOffer",
            lowPrice: input.price.amount,
            priceCurrency: input.price.currency,
            offerCount: 1,
            url,
            ...(input.availability
              ? {
                  availability:
                    input.availability === "in_stock"
                      ? "https://schema.org/InStock"
                      : "https://schema.org/PreOrder",
                }
              : {}),
          },
        }
      : {}),
  };
}
