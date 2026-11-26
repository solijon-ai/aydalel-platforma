import { useMemo } from "react";
import { useList } from "./queries";
import type { Delivery } from "./types";

/** Hali tugallanmagan yuk chiqarishlar: avval sanasi yaqinlari, sanasizlari oxirida. */
export function useOpenDeliveries(enabled: boolean) {
  const planned = useList<Delivery>(
    "deliveries",
    { status: "planned", limit: 100 },
    { enabled, refetchInterval: 60_000 },
  );
  const loaded = useList<Delivery>(
    "deliveries",
    { status: "loaded", limit: 100 },
    { enabled, refetchInterval: 60_000 },
  );
  const items = useMemo(
    () =>
      [...(planned.data?.items ?? []), ...(loaded.data?.items ?? [])].sort((a, b) =>
        (a.scheduled_on ?? "9999").localeCompare(b.scheduled_on ?? "9999"),
      ),
    [planned.data, loaded.data],
  );
  return {
    items,
    isLoading: planned.isLoading || loaded.isLoading,
    error: planned.error ?? loaded.error,
    refetch: () => {
      void planned.refetch();
      void loaded.refetch();
    },
  };
}
