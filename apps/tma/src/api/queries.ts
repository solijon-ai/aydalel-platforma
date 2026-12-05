import {
  useInfiniteQuery,
  useQueries,
  useQuery,
  type QueryClient,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { api, type Query } from "./client";
import type {
  Contact,
  CustomField,
  LostReason,
  Me,
  Page,
  PriceList,
  ReplyTemplate,
  Stage,
  Unit,
} from "./types";
import { rememberMe } from "../auth/offlineMe";
import { chunkIds, flattenPages } from "./paging";
import { storage, userKey } from "../auth/session";

export const keys = {
  me: ["me"] as const,
  list: (resource: string, query?: Query) => ["list", resource, query ?? {}] as const,
  item: (resource: string, id: string) => ["item", resource, id] as const,
  sub: (resource: string, id: string, sub: string) => ["sub", resource, id, sub] as const,
};

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      const me = await api.get<Me>("/me");
      // Oflayn sovuq ochilish uchun (token emas, faqat profil)
      rememberMe(storage, userKey(), me);
      return me;
    },
    staleTime: 5 * 60_000,
  });
}

type ListOptions<T> = Omit<UseQueryOptions<Page<T>, Error, Page<T>>, "queryKey" | "queryFn">;

export function useList<T>(resource: string, query?: Query, options?: ListOptions<T>) {
  return useQuery({
    queryKey: keys.list(resource, query),
    queryFn: ({ signal }) => api.get<Page<T>>(`/${resource}`, query, signal),
    ...options,
  });
}

export function useInfiniteList<T>(resource: string, query: Query, enabled = true) {
  return useInfiniteQuery({
    queryKey: ["infinite", resource, query],
    queryFn: ({ pageParam, signal }) =>
      api.get<Page<T>>(`/${resource}`, { ...query, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled,
  });
}

/**
 * Cursor sahifalash + jami soni: birinchi sahifada `with_total=true` so'raladi, "Ko'proq
 * yuklash" keyingi sahifani `next_cursor` bilan oladi. Sarlavhadagi son — `total` (yuklangani emas).
 */
export function usePagedList<T>(
  resource: string,
  query: Query,
  options: { enabled?: boolean; retry?: boolean; refetchInterval?: number } = {},
) {
  const result = useInfiniteQuery({
    queryKey: ["infinite", resource, query, "paged"],
    queryFn: ({ pageParam, signal }) =>
      api.get<Page<T>>(
        `/${resource}`,
        { ...query, cursor: pageParam, with_total: pageParam ? undefined : true },
        signal,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled: options.enabled ?? true,
    retry: options.retry,
    refetchInterval: options.refetchInterval,
  });
  const { items, total } = flattenPages(result.data?.pages);
  return { ...result, items, total };
}

/** Faqat jami soni (nishonlar uchun): bitta yozuv + `with_total`. */
export function useCount(
  resource: string,
  query: Query,
  options: { enabled?: boolean; refetchInterval?: number } = {},
): number | null {
  const res = useQuery({
    queryKey: keys.list(resource, { ...query, limit: 1, with_total: true }),
    queryFn: ({ signal }) =>
      api.get<Page<unknown>>(`/${resource}`, { ...query, limit: 1, with_total: true }, signal),
    enabled: options.enabled ?? true,
    refetchInterval: options.refetchInterval,
  });
  return res.data?.total ?? null;
}

/** ID bo'yicha ma'lumotnoma (nomlar): faqat ekrandagi yozuvlar uchun, 100 talik bo'laklarda. */
export function useByIds<T extends { id: string }>(
  resource: string,
  ids: readonly (string | null | undefined)[],
): Map<string, T> {
  const chunks = chunkIds(ids, 100);
  const results = useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: keys.list(resource, { ids: chunk, limit: 100 }),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        api.get<Page<T>>(`/${resource}`, { ids: chunk, limit: 100 }, signal),
      staleTime: 5 * 60_000,
    })),
  });
  const map = new Map<string, T>();
  for (const r of results) for (const item of r.data?.items ?? []) map.set(item.id, item);
  return map;
}

export function useItem<T>(resource: string, id: string | null | undefined) {
  return useQuery({
    queryKey: keys.item(resource, id ?? ""),
    queryFn: ({ signal }) => api.get<T>(`/${resource}/${id}`, undefined, signal),
    enabled: Boolean(id),
  });
}

const LOOKUP = { staleTime: 10 * 60_000 } as const;

export function useStages(pipelineId?: string | null) {
  return useList<Stage>(
    "pipeline-stages",
    pipelineId ? { pipeline_id: pipelineId, limit: 200 } : { limit: 200 },
    LOOKUP,
  );
}

export function useLostReasons() {
  return useList<LostReason>("lost-reasons", { limit: 200 }, LOOKUP);
}

export function usePriceLists() {
  return useList<PriceList>("price-lists", { limit: 50 }, LOOKUP);
}

export function useProductFields() {
  return useList<CustomField>("custom-fields", { entity: "product", limit: 200 }, LOOKUP);
}

export function useUnits() {
  return useList<Unit>("units", { limit: 200 }, LOOKUP);
}

export function useReplyTemplates(enabled: boolean) {
  return useList<ReplyTemplate>("reply-templates", { limit: 200 }, { ...LOOKUP, enabled });
}

/** Mijoz nomi (ro'yxatlarda faqat `contact_id` keladi) — kesh bilan. */
export function useContact(id: string | null | undefined) {
  return useQuery({
    queryKey: keys.item("contacts", id ?? ""),
    queryFn: ({ signal }) => api.get<Contact>(`/contacts/${id}`, undefined, signal),
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
  });
}

/**
 * Kompaniya sozlamalari (`tenant.read` ruxsati kerak) — masalan `phone_country_code`.
 * Ruxsat bo'lmasa so'rov yuborilmaydi; chaqiruvchi zaxira yo'lni o'zi tanlaydi.
 */
export function useTenantSettings(enabled: boolean) {
  return useQuery({
    queryKey: ["tenant", "settings"] as const,
    queryFn: ({ signal }) =>
      api.get<Record<string, unknown>>("/tenant/settings", undefined, signal),
    enabled,
    staleTime: 10 * 60_000,
  });
}

export function invalidateLists(qc: QueryClient, ...resources: string[]): Promise<void> {
  return qc.invalidateQueries({
    predicate: (q) => {
      const [kind, resource] = q.queryKey as [string, string];
      return (kind === "list" || kind === "infinite") && resources.includes(resource);
    },
  });
}
