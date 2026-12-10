/**
 * "Mening mebelim" katalogi — server tomonda (ISR). Modul o'chirilgan kompaniyada API 404
 * beradi → `null` / bo'sh ro'yxat (sahifa 404). Xatolarni tasniflash qoidasi — `lib/apiFetch.ts`.
 */

import "server-only";

import { fetchJson } from "./apiFetch";
import { REVALIDATE_SECONDS, serverApiUrl, tenantSlug } from "./config";
import {
  collectionPath,
  nodePath,
  parseCollection,
  parseCollectionCards,
  parseNodePage,
  parseNodes,
  type CollectionCard,
  type CollectionDetail,
  type FurnitureNode,
  type NodeKind,
  type NodePage,
} from "./furnitureCatalog";
import type { Locale } from "./i18n/locales";

function get(path: string): Promise<unknown> {
  return fetchJson(
    `${serverApiUrl}/api/v1/public/${encodeURIComponent(tenantSlug)}/furniture${path}`,
    {
      headers: { Accept: "application/json" },
      next: { revalidate: REVALIDATE_SECONDS, tags: ["site-furniture"] },
      signal: AbortSignal.timeout(6000),
    },
  );
}

export async function getFurnitureNodes(lang: Locale, kind: NodeKind): Promise<FurnitureNode[]> {
  const data = await get(`/${kind === "room" ? "rooms" : "categories"}?lang=${lang}`);
  return data === null ? [] : parseNodes(data);
}

export async function getCollections(
  lang: Locale,
  filter: { popular?: boolean; room?: string } = {},
): Promise<CollectionCard[]> {
  const params = new URLSearchParams({ lang });
  if (filter.popular !== undefined) params.set("popular", String(filter.popular));
  if (filter.room) params.set("room", filter.room);
  const data = await get(`/collections?${params.toString()}`);
  return data === null ? [] : parseCollectionCards(data);
}

export const NODE_PAGE_SIZE = 24;

export async function getNodePage(
  lang: Locale,
  code: string,
  page: number,
): Promise<NodePage | null> {
  const params = new URLSearchParams({
    lang,
    page: String(page),
    page_size: String(NODE_PAGE_SIZE),
  });
  const data = await get(`/nodes/${encodeURIComponent(code)}?${params.toString()}`);
  return data === null ? null : parseNodePage(data);
}

export async function getCollection(lang: Locale, code: string): Promise<CollectionDetail | null> {
  const data = await get(`/collections/${encodeURIComponent(code)}?lang=${lang}`);
  return data === null ? null : parseCollection(data);
}

/** Sitemap uchun: xona/modul va to'plam yo'llari (standart tilda — kodlar tilga bog'liq emas). */
export async function furnitureSitemapPaths(lang: Locale): Promise<string[]> {
  const [rooms, categories, collections] = await Promise.all([
    getFurnitureNodes(lang, "room"),
    getFurnitureNodes(lang, "category"),
    getCollections(lang),
  ]);
  return [
    ...[...rooms, ...categories].map(nodePath),
    ...collections.map((c) => collectionPath(c.code)),
  ];
}
