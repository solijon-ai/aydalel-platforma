"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from "@tanstack/react-query";
import {
  createResource,
  deleteResource,
  getResource,
  listAll,
  listResource,
  updateResource,
} from "./client";
import type { CreateOf, ListParams, OutOf, PatchOf, ResourceKey } from "./types";
import { createBatcher, type Batcher } from "@/lib/batcher";

export const PAGE_SIZE = 50;

/** Cursor sahifalash bilan ro'yxat ("Yana yuklash"). */
export function useResourceList<K extends ResourceKey>(
  key: K,
  params: ListParams = {},
  options: { enabled?: boolean; limit?: number; withTotal?: boolean } = {},
) {
  const limit = options.limit ?? PAGE_SIZE;
  const withTotal = options.withTotal ?? false;
  const query = useInfiniteQuery({
    queryKey: [key, "list", params, limit, withTotal],
    queryFn: ({ pageParam }) =>
      listResource(key, {
        ...params,
        limit,
        cursor: pageParam,
        // Jami soni faqat birinchi sahifada so'raladi (keyingilarida o'zgarmaydi)
        ...(withTotal && !pageParam ? { with_total: true } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled: options.enabled ?? true,
    // Filtr o'zgarganda jadval yo'qolib spinner chiqmaydi — yangi javob kelguncha eskisi turadi
    placeholderData: keepPreviousData,
  });
  const items: OutOf<K>[] = query.data?.pages.flatMap((p) => p.items) ?? [];
  const total = query.data?.pages[0]?.total ?? null;
  return { ...query, items, total };
}

/** Kichik ma'lumotnoma — barcha sahifalar birdaniga. */
export function useResourceAll<K extends ResourceKey>(
  key: K,
  params: ListParams = {},
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: [key, "all", params],
    queryFn: () => listAll(key, params),
    staleTime: 60_000,
    enabled: options.enabled ?? true,
  });
}

export function useResourceItem<K extends ResourceKey>(
  key: K,
  id: string | null | undefined,
  options: Partial<UseQueryOptions<OutOf<K>>> = {},
) {
  return useQuery({
    queryKey: [key, "item", id],
    queryFn: () => getResource(key, id as string),
    enabled: Boolean(id) && (options.enabled ?? true),
    staleTime: 30_000,
  });
}

const batchers = new Map<string, Batcher<{ id: string }>>();

function batcherFor<K extends ResourceKey>(key: K): Batcher<OutOf<K> & { id: string }> {
  let batcher = batchers.get(key);
  if (!batcher) {
    batcher = createBatcher<{ id: string }>({
      fetchMany: async (ids) =>
        (await listResource(key, { ids: ids.join(","), limit: 200 })).items as { id: string }[],
      fetchOne: (id) => getResource(key, id) as Promise<{ id: string }>,
    });
    batchers.set(key, batcher);
  }
  return batcher as Batcher<OutOf<K> & { id: string }>;
}

/**
 * Bitta yozuv — nom ko'rsatish uchun (jadval kataklari). Yaqin vaqtda so'ralgan ID'lar bitta
 * `?ids=` so'roviga birlashadi; kesh kaliti `useResourceItem` bilan umumiy.
 */
export function useResourceItemBatched<K extends ResourceKey>(
  key: K,
  id: string | null | undefined,
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: [key, "item", id],
    queryFn: () => batcherFor(key).load(id as string) as Promise<OutOf<K>>,
    enabled: Boolean(id) && (options.enabled ?? true),
    staleTime: 30_000,
  });
}

export function useCreateResource<K extends ResourceKey>(key: K) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateOf<K>) => createResource(key, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: [key] }),
  });
}

export function useUpdateResource<K extends ResourceKey>(key: K) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: PatchOf<K> }) => updateResource(key, id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: [key] }),
  });
}

export function useDeleteResource(key: ResourceKey) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteResource(key, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: [key] }),
  });
}
