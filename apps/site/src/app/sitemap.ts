import type { MetadataRoute } from "next";

import { catalogLocalesWithOwnName } from "@/lib/api";
import { siteUrl } from "@/lib/config";
import { LANDING_CODES, landingPaths } from "@/lib/landings";
import { sitemapEntries } from "@/lib/sitemapEntries";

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
  return sitemapEntries(
    siteUrl,
    await catalogLocalesWithOwnName(),
    LANDING_CODES.map((code) => landingPaths(code)),
  );
}
