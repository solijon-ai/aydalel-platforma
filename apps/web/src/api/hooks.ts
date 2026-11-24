"use client";

import {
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

export const PAGE_SIZE = 50;

/** Cursor sahifalash bilan ro'yxat ("Yana yuklash"). */
export function useResourceList<K extends ResourceKey>(
  key: K,
  params: ListParams = {},
  options: { enabled?: boolean; limit?: number } = {},
) {
  const limit = options.limit ?? PAGE_SIZE;
  const query = useInfiniteQuery({
    queryKey: [key, "list", params, limit],
    queryFn: ({ pageParam }) => listResource(key, { ...params, limit, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled: options.enabled ?? true,
  });
  const items: OutOf<K>[] = query.data?.pages.flatMap((p) => p.items) ?? [];
  return { ...query, items };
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
