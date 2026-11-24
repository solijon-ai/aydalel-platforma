import type { MetadataRoute } from "next";

import { getCatalog } from "@/lib/api";
import { siteUrl } from "@/lib/config";
import { DEFAULT_LOCALE, LOCALES } from "@/lib/i18n/locales";

export const revalidate = 3600;

/** Barcha tillar × (bosh sahifa, katalog, maxfiylik, har bir mahsulot), hreflang bilan. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const catalog = await getCatalog(DEFAULT_LOCALE);
  const paths = [
    { path: "", priority: 1, changeFrequency: "weekly" as const },
    { path: "/products", priority: 0.8, changeFrequency: "daily" as const },
    ...catalog.map((product) => ({
      path: `/products/${encodeURIComponent(product.sku)}`,
      priority: 0.7,
      changeFrequency: "daily" as const,
    })),
    { path: "/privacy", priority: 0.2, changeFrequency: "yearly" as const },
  ];
  const now = new Date();
  return paths.flatMap(({ path, priority, changeFrequency }) =>
    LOCALES.map((lang) => ({
      url: `${siteUrl}/${lang}${path}`,
      lastModified: now,
      changeFrequency,
      priority,
      alternates: {
        languages: Object.fromEntries(LOCALES.map((l) => [l, `${siteUrl}/${l}${path}`])),
      },
    })),
  );
}
