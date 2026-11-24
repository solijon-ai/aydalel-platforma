/** Muhit sozlamalari. Server va brauzer uchun alohida API manzili (CORS / ichki tarmoq). */

const DEFAULT_API = "http://127.0.0.1:8010";

function trimSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

export const serverApiUrl = trimSlash(
  process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || DEFAULT_API,
);
export const publicApiUrl = trimSlash(process.env.NEXT_PUBLIC_API_URL || DEFAULT_API);

export const tenantSlug =
  process.env.SITE_TENANT_SLUG || process.env.NEXT_PUBLIC_SITE_TENANT_SLUG || "aydalel-demo";
/** Brauzer uchun (NEXT_PUBLIC_*) — build paytida koddagi qiymatga almashtiriladi. */
export const publicTenantSlug =
  process.env.NEXT_PUBLIC_SITE_TENANT_SLUG || process.env.SITE_TENANT_SLUG || "aydalel-demo";

export const siteUrl = trimSlash(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3001");
export const mediaUrl = trimSlash(process.env.NEXT_PUBLIC_MEDIA_URL || "");

export const metaPixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID || "";
export const gtagId = process.env.NEXT_PUBLIC_GTAG_ID || "";

/** Katalog va kontent sahifalari shu davr (soniya) bilan yangilanadi (ISR). */
export const REVALIDATE_SECONDS = 300;
