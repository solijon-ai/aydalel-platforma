/** Sitemap yozuvlari (sof funksiya, testlanadi): hreflang HTML bilan bir xil `hreflangs()` dan. */

import type { MetadataRoute } from "next";

import { LOCALES, type Locale } from "./i18n/locales";
import { hreflangs } from "./seo";

/**
 * Barcha tillar × (bosh sahifa, katalog, maxfiylik) va har bir mahsulot faqat o'z nomi bor
 * tillarda (`products`: SKU → tillar). Har bir yozuvda `x-default`.
 * `lastModified` qo'yilmaydi: API mahsulot o'zgargan vaqtini bermaydi, "hozir" esa qidiruv
 * tizimlariga yolg'on signal (har soatda hamma sahifa "o'zgargan" bo'lib ko'rinadi).
 */
export function sitemapEntries(
  base: string,
  products: ReadonlyMap<string, readonly Locale[]>,
  options: { furniture?: boolean; furniturePaths?: readonly string[] } = {},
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
          // Xonalar, modullar va to'plamlar (yo'llar API'dan, faqat modul yoqilganda).
          ...(options.furniturePaths ?? []).map((path) => ({
            path,
            locales: LOCALES,
            priority: 0.5,
            changeFrequency: "weekly" as const,
          })),
        ]
      : []),
    { path: "/privacy", locales: LOCALES, priority: 0.2, changeFrequency: "yearly" },
  ];
  return pages.flatMap(({ path, locales, priority, changeFrequency }) => {
    const languages = hreflangs(path, locales, base);
    return locales.map((lang) => ({
      url: `${base}/${lang}${path}`,
      changeFrequency,
      priority,
      alternates: { languages },
    }));
  });
}
