// Oflayn sovuq ochilish uchun oxirgi muvaffaqiyatli `/me` javobi telefonda saqlanadi.
// Token SAQLANMAYDI: internet yo'q paytda faqat ilova qobig'i va tashrif navbati ishlaydi,
// server ma'lumotiga kirish uchun baribir qayta kirish (initData imzosi) kerak.

import type { Me } from "../api/types";
import type { KeyValueStore } from "./login";

/** Saqlangan profil shu muddatdan eski bo'lsa ishlatilmaydi (rol o'zgargan bo'lishi mumkin). */
export const OFFLINE_ME_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

interface Stored {
  savedAt: number;
  me: Me;
}

export function offlineMeKey(userKey: string | null): string {
  return `tma.me.${userKey ?? "anon"}`;
}

export function rememberMe(
  storage: KeyValueStore,
  userKey: string | null,
  me: Me,
  now = Date.now(),
): void {
  // Telegram foydalanuvchisi noma'lum bo'lsa saqlanmaydi (boshqa odamning profili ochilmasin)
  if (!userKey) return;
  try {
    const stored: Stored = { savedAt: now, me };
    storage.setItem(offlineMeKey(userKey), JSON.stringify(stored));
  } catch {
    // localStorage yopiq yoki to'la — oflayn ochilish shunchaki ishlamaydi
  }
}

export function recallMe(
  storage: KeyValueStore,
  userKey: string | null,
  now = Date.now(),
): Me | null {
  if (!userKey) return null;
  try {
    const raw = storage.getItem(offlineMeKey(userKey));
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<Stored>;
    if (typeof stored.savedAt !== "number" || !stored.me || typeof stored.me !== "object") {
      return null;
    }
    if (now - stored.savedAt > OFFLINE_ME_MAX_AGE_MS) return null;
    return stored.me;
  } catch {
    return null;
  }
}

export function forgetMe(storage: KeyValueStore, userKey: string | null): void {
  try {
    storage.removeItem(offlineMeKey(userKey));
  } catch {
    // e'tiborsiz
  }
}
