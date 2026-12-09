import type { MetadataRoute } from "next";

import { getProfile } from "@/lib/api";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { siteName } from "@/lib/site";

export const revalidate = 3600;

/**
 * Web manifest: telefonda "Bosh ekranga qo'shish" (nomi, rangi, belgisi). Belgi — vektor
 * `icon.svg` (`sizes: any`): yuklangan logotip kvadrat bo'lmasligi mumkin, manifest esa
 * kvadrat belgini talab qiladi.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  let name = siteName(null);
  try {
    name = siteName(await getProfile(DEFAULT_LOCALE));
  } catch {
    // API ishlamasa — muhitdagi nom
  }
  return {
    name,
    short_name: name,
    start_url: "/",
    display: "browser",
    background_color: "#121417",
    theme_color: "#121417",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
