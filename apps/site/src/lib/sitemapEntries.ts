/** Sitemap yozuvlari (sof funksiya, testlanadi): hreflang HTML bilan bir xil `hreflangs()` dan. */

import type { MetadataRoute } from "next";

import { LOCALES, type Locale } from "./i18n/locales";
import { hreflangPaths, hreflangs } from "./seo";

/** Har tilda o'z yo'li bor sahifa (kategoriya sahifasi) va uning suratlari (to'liq URL) */
export type LocalizedPage = {
  paths: Readonly<Record<Locale, string>>;
  images?: readonly string[];
};

/**
 * Barcha tillar × (bosh sahifa, katalog, maxfiylik) va har bir mahsulot faqat o'z nomi bor
 * tillarda (`products`: SKU → tillar). Har bir yozuvda `x-default`.
 * `lastModified` qo'yilmaydi: API mahsulot o'zgargan vaqtini bermaydi, "hozir" esa qidiruv
 * tizimlariga yolg'on signal (har soatda hamma sahifa "o'zgargan" bo'lib ko'rinadi).
 */
export function sitemapEntries(
  base: string,
  products: ReadonlyMap<string, readonly Locale[]>,
  /** Har tilda o'z yo'li bor sahifalar (kategoriya sahifalari) */
  localized: readonly LocalizedPage[] = [],
  /** "Mening mebelim": `/mebel` va xona/modul/to'plam yo'llari — faqat `furniture` moduli bilan */
  options: { furniture?: boolean; furniturePaths?: readonly string[]; yard?: boolean } = {},
): MetadataRoute.Sitemap {
  const pages: {
    path: string;
    locales: readonly Locale[];
    priority: number;
    changeFrequency: "weekly" | "daily" | "yearly";
  }[] = [
    { path: "", locales: LOCALES, priority: 1, changeFrequency: "weekly" },
    { path: "/products", locales: LOCALES, priority: 0.8, changeFrequency: "daily" },
    ...[...products].map(([sku, locales]) => ({
      path: `/products/${encodeURIComponent(sku)}`,
      locales,
      priority: 0.7,
      changeFrequency: "daily" as const,
    })),
    // "Mening mebelim" — faqat `furniture` moduli yoqilgan kompaniyada (aks holda sahifa 404).
    ...(options.furniture
      ? [
          { path: "/mebel", locales: LOCALES, priority: 0.6, changeFrequency: "weekly" as const },
          ...(options.furniturePaths ?? []).map((path) => ({
            path,
            locales: LOCALES,
            priority: 0.5,
            changeFrequency: "weekly" as const,
          })),
        ]
      : []),
    // «Mening hovlim» — faqat `stone_tools` moduli va hovli zonalari sozlangan kompaniyada.
    ...(options.yard
      ? [{ path: "/hovli", locales: LOCALES, priority: 0.6, changeFrequency: "weekly" as const }]
      : []),
    { path: "/privacy", locales: LOCALES, priority: 0.2, changeFrequency: "yearly" },
  ];
  const regular = pages.flatMap(({ path, locales, priority, changeFrequency }) => {
    const languages = hreflangs(path, locales, base);
    return locales.map((lang) => ({
      url: `${base}/${lang}${path}`,
      changeFrequency,
      priority,
      alternates: { languages },
    }));
  });
  const landings = localized.flatMap(({ paths, images }) => {
    const languages = hreflangPaths(paths, base);
    return LOCALES.map((lang) => ({
      url: `${base}/${lang}${paths[lang]}`,
      changeFrequency: "weekly" as const,
      priority: 0.9,
      alternates: { languages },
      // Rasmlar qidiruvi uchun (`<image:image>`): sahifadagi haqiqiy suratlar
      ...(images?.length ? { images: [...images] } : {}),
    }));
  });
  // Kategoriya sahifalari katalogdan keyin (bosh sahifa → katalog → kategoriyalar → mahsulotlar)
  const catalogEnd = regular.findIndex((e) => e.url.includes("/products/"));
  const at = catalogEnd === -1 ? regular.length - LOCALES.length : catalogEnd;
  return [...regular.slice(0, at), ...landings, ...regular.slice(at)];
}
