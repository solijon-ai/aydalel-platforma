import { useCallback, useEffect, useSyncExternalStore } from "react";
import { api } from "../api/client";
import type { Visit, VisitIn } from "../api/types";
import { idbAvailable } from "./idb";
import { deletePhoto, uploadPhoto } from "./photos";
import { IdbStore, MemoryStore, VisitQueue, type QueuedVisit } from "./visitQueue";

const sendVisit = (payload: VisitIn) => api.post<Visit>("/visits", payload);

export const visitQueue = new VisitQueue(
  idbAvailable() ? new IdbStore() : new MemoryStore(),
  sendVisit,
  Date.now,
  { upload: uploadPhoto, remove: deletePhoto },
);

// useSyncExternalStore uchun barqaror snapshot.
let snapshot: QueuedVisit[] = [];
let loaded = false;

async function refresh(): Promise<void> {
  try {
    snapshot = await visitQueue.list();
  } catch {
    snapshot = [];
  }
  loaded = true;
  for (const l of storeListeners) l();
}

const storeListeners = new Set<() => void>();
visitQueue.subscribe(() => void refresh());

function subscribe(listener: () => void): () => void {
  storeListeners.add(listener);
  if (!loaded) void refresh();
  return () => storeListeners.delete(listener);
}

/** Navbatni ilova bo'yicha bir marta ishga tushiradi: online, ko'rinish va 30 s interval. */
export function startVisitSync(): () => void {
  const run = () => {
    if (navigator.onLine !== false) void visitQueue.sync().catch(() => undefined);
  };
  const onVisible = () => document.visibilityState === "visible" && run();
  window.addEventListener("online", run);
  document.addEventListener("visibilitychange", onVisible);
  const timer = setInterval(() => {
    if (snapshot.some((v) => v.status === "pending")) run();
  }, 30_000);
  run();
  return () => {
    window.removeEventListener("online", run);
    document.removeEventListener("visibilitychange", onVisible);
    clearInterval(timer);
  };
}

export function useVisitQueue() {
  const items = useSyncExternalStore(subscribe, () => snapshot);
  useEffect(() => {
    if (!loaded) void refresh();
  }, []);
  const syncNow = useCallback(() => visitQueue.sync({ force: true }), []);
  return {
    items,
    syncNow,
    retry: visitQueue.retry.bind(visitQueue),
    discard: visitQueue.discard.bind(visitQueue),
  };
}
