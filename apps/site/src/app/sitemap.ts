import type { MetadataRoute } from "next";

import { catalogLocalesWithOwnName, getProfile } from "@/lib/api";
import { siteUrl } from "@/lib/config";
import { furnitureSitemapPaths } from "@/lib/furnitureCatalogApi";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { sitemapEntries } from "@/lib/sitemapEntries";
import { hasModule } from "@/lib/site";

export const revalidate = 3600;

/**
 * Barcha tillar × (bosh sahifa, katalog, maxfiylik); mahsulotlar — faqat o'z nomi bor tillarda
 * (tarjimasiz, inglizcha nusxa sahifalar kiritilmaydi), hreflang + x-default bilan.
 *
 * API ishlamasa `catalogLocalesWithOwnName()` xato tashlaydi (`ApiUnavailableError`): yangilanish
 * muvaffaqiyatsiz bo'ladi va oxirgi to'liq sitemap saqlanadi — mahsulotsiz sitemap keshlanmaydi.
 * Faqat build paytida API xatosi bo'sh katalogga aylanadi (keyingi yangilanishda tuzaladi).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, profile] = await Promise.all([
    catalogLocalesWithOwnName(),
    getProfile(DEFAULT_LOCALE),
  ]);
  const furniture = hasModule(profile, "furniture");
  const furniturePaths = furniture ? await furnitureSitemapPaths(DEFAULT_LOCALE) : [];
  return sitemapEntries(siteUrl, products, { furniture, furniturePaths });
}
