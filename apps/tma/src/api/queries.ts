import {
  useInfiniteQuery,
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
