/**
 * «Mening hovlim» sozlamasi — server tomonda (ISR). Modul o'chirilgan yoki zonalar kiritilmagan
 * kompaniyada API 404 beradi → `null` (sahifa 404). Xatolarni tasniflash — `lib/apiFetch.ts`.
 */

import "server-only";

import { fetchJson } from "./apiFetch";
import { REVALIDATE_SECONDS, serverApiUrl, tenantSlug } from "./config";
import type { Locale } from "./i18n/locales";
import { parseYardConfig, type YardConfig } from "./yard";

export async function getYardConfig(lang: Locale): Promise<YardConfig | null> {
  const data = await fetchJson(
    `${serverApiUrl}/api/v1/public/${encodeURIComponent(tenantSlug)}/yard?lang=${lang}`,
    {
      headers: { Accept: "application/json" },
      next: { revalidate: REVALIDATE_SECONDS, tags: ["site-yard"] },
      signal: AbortSignal.timeout(6000),
    },
  );
  return data === null ? null : parseYardConfig(data);
}
