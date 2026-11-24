import type { SiteProfile } from "./api";

/** Kompaniya nomi: API'dan; API ishlamasa — muhit o'zgaruvchisidan. */
export function siteName(profile: SiteProfile | null): string {
  return profile?.name || process.env.NEXT_PUBLIC_SITE_NAME || "Aydalel Group";
}

export function hasModule(profile: SiteProfile | null, module: string): boolean {
  return Boolean(profile?.modules.includes(module));
}
