/**
 * "Mening mebelim" galereyasi — server tomonda (ISR). Modul o'chirilgan kompaniyada API 404
 * beradi → `null` (sahifa 404). Xatolarni tasniflash qoidasi — `lib/apiFetch.ts`.
 */

import "server-only";

import { fetchJson } from "./apiFetch";
import { REVALIDATE_SECONDS, serverApiUrl, tenantSlug } from "./config";
import { parseCatalog, type FurnitureCatalog } from "./furniture";
import type { Locale } from "./i18n/locales";

export async function getFurnitureCatalog(lang: Locale): Promise<FurnitureCatalog | null> {
  const data = await fetchJson(
    `${serverApiUrl}/api/v1/public/${encodeURIComponent(tenantSlug)}/furniture?lang=${lang}`,
    {
      headers: { Accept: "application/json" },
      next: { revalidate: REVALIDATE_SECONDS, tags: ["site-furniture"] },
      signal: AbortSignal.timeout(6000),
    },
  );
  return data === null ? null : parseCatalog(data);
}
