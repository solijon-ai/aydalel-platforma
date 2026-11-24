import { useSyncExternalStore } from "react";

// Ekranlardagi "kechikdi", "kutmoqda N daq" kabi belgilar uchun yagona soat (har 30 s).
let now = Date.now();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!timer) {
    timer = setInterval(() => {
      now = Date.now();
      for (const l of listeners) l();
    }, 30_000);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function useNow(): number {
  return useSyncExternalStore(subscribe, () => now);
}

export function isPast(iso: string | null | undefined, at: number): boolean {
  return Boolean(iso) && new Date(iso!).getTime() < at;
}
