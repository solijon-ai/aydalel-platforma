import { NextResponse } from "next/server";

import { optimizedSrc } from "@/components/SmartImage";
import { getProfile } from "@/lib/api";
import { siteUrl } from "@/lib/config";
import { parseSiteSettings } from "@/lib/content";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";

export const revalidate = 3600;

/**
 * `/favicon.ico`: brauzerlar va Yandex sayt belgisini shu manzildan so'raydi (`<link rel="icon">`
 * ga qaramay). Panelda yuklangan logotipning kichik nusxasiga, u bo'lmasa — standart belgiga
 * yo'naltiriladi. Vaqtinchalik (302): logotip almashsa qidiruv tizimlari yangisini oladi.
 */
export async function GET(): Promise<NextResponse> {
  let target = "/icon.svg";
  try {
    const profile = await getProfile(DEFAULT_LOCALE);
    const logo = parseSiteSettings(profile?.site, DEFAULT_LOCALE).logoUrl;
    if (logo) target = optimizedSrc(logo, 64);
  } catch {
    // API ishlamasa — standart belgi
  }
  return NextResponse.redirect(new URL(target, siteUrl), 302);
}
