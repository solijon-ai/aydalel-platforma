import type { MetadataRoute } from "next";

import { catalogLocalesWithOwnName, getProfile } from "@/lib/api";
import { siteUrl } from "@/lib/config";
import { furnitureSitemapPaths } from "@/lib/furnitureCatalogApi";
import { LANDING_CODES, landingPaths } from "@/lib/landings";
import { realPhotosFor } from "@/lib/realPhotos";
import { sitemapEntries } from "@/lib/sitemapEntries";
import { hasModule } from "@/lib/site";
import { getYardConfig } from "@/lib/yardApi";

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
  const [products, profile] = await Promise.all([catalogLocalesWithOwnName(), getProfile("uz")]);
  const furniture = hasModule(profile, "furniture");
  const furniturePaths = furniture ? await furnitureSitemapPaths("uz") : [];
  const yard = hasModule(profile, "stone_tools") && (await getYardConfig("uz")) !== null;
  return sitemapEntries(
    siteUrl,
    products,
    LANDING_CODES.map((code) => ({
      paths: landingPaths(code),
      images: realPhotosFor(code, profile).map((photo) => `${siteUrl}${photo.src}`),
    })),
    { furniture, furniturePaths, yard },
  );
}
