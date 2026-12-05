import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { api, ApiError } from "../api/client";
import type { Visit, VisitIn } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { sessionPrincipal } from "../auth/session";
import { idbAvailable } from "./idb";
import { deletePhoto, uploadPhoto } from "./photos";
import {
  IdbStore,
  MemoryStore,
  ownerState,
  sameOwner,
  VisitQueue,
  type QueuedVisit,
  type QueueOwner,
} from "./visitQueue";

/** Joriy sessiya egasi — access token'dan (oflayn rejimda token yo'q: hech narsa yuborilmaydi). */
function sessionOwner(): QueueOwner | null {
  const p = sessionPrincipal();
  return p ? { tenant_id: p.tenantId, membership_id: p.membershipId } : null;
}

/**
 * Yuborishdan oldin oxirgi tekshiruv: token aynan yozuv egasiniki. Tekshiruv va so'rov
 * sarlavhasi bitta sinxron qadamda — oraliqda kompaniya almashib qololmaydi.
 */
const sendVisit = (payload: VisitIn, owner: QueueOwner) => {
  if (!sameOwner(sessionOwner(), owner)) {
    return Promise.reject(new ApiError(0, "session.changed", ""));
  }
  return api.post<Visit>("/visits", payload);
};

export const visitQueue = new VisitQueue(
  idbAvailable() ? new IdbStore() : new MemoryStore(),
  sendVisit,
  { photos: { upload: uploadPhoto, remove: deletePhoto }, currentOwner: sessionOwner },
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

/** Ekrandagi xodim (oflayn rejimda saqlangan profildan) — navbat yozuvlari egasi. */
export function useQueueOwner(): QueueOwner {
  const { me } = useAuth();
  return useMemo(
    () => ({ tenant_id: me.tenant.id, membership_id: me.membership_id }),
    [me.tenant.id, me.membership_id],
  );
}

export function useVisitQueue() {
  const all = useSyncExternalStore(subscribe, () => snapshot);
  const owner = useQueueOwner();
  useEffect(() => {
    if (!loaded) void refresh();
  }, []);
  const groups = useMemo(() => {
    const mine: QueuedVisit[] = [];
    const unknown: QueuedVisit[] = [];
    let other = 0;
    for (const item of all) {
      const state = ownerState(item, owner);
      if (state === "mine") mine.push(item);
      else if (state === "unknown") unknown.push(item);
      else other += 1;
    }
    return { mine, unknown, other };
  }, [all, owner]);
  const syncNow = useCallback(() => visitQueue.sync({ force: true }), []);
  const claim = useCallback((ref: string) => visitQueue.claim(ref, owner), [owner]);
  return {
    /** Joriy xodimniki — shu sessiyada yuboriladi. */
    items: groups.mine,
    /** Egasi noma'lum (eski versiyadan) — tasdiq bilan shu kompaniyaga biriktiriladi. */
    unknown: groups.unknown,
    /** Boshqa kompaniya/akkauntniki — faqat soni (ma'lumoti ko'rsatilmaydi). */
    otherCount: groups.other,
    syncNow,
    claim,
    retry: visitQueue.retry.bind(visitQueue),
    discard: visitQueue.discard.bind(visitQueue),
  };
}
