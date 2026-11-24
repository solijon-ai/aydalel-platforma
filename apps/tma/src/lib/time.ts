import type { Lang } from "./money";

const LOCALES: Record<Lang, string> = { uz: "uz-Latn-UZ", ru: "ru-RU", en: "en-GB" };

export function endOfToday(now = new Date()): Date {
  const d = new Date(now);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function formatTime(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString(LOCALES[lang], { hour: "2-digit", minute: "2-digit" });
}

export function formatDate(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(LOCALES[lang], { day: "numeric", month: "short" });
}

export function formatDateTime(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "";
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? formatTime(iso, lang) : `${formatDate(iso, lang)}, ${formatTime(iso, lang)}`;
}

/** Kutish vaqti qisqa nishon uchun: {value: 5, unit: "m"}. */
export function waitingParts(
  sinceIso: string | null | undefined,
  now = Date.now(),
): { value: number; unit: "m" | "h" | "d" } | null {
  if (!sinceIso) return null;
  const minutes = Math.max(0, Math.floor((now - new Date(sinceIso).getTime()) / 60000));
  if (minutes < 60) return { value: minutes, unit: "m" };
  if (minutes < 60 * 24) return { value: Math.floor(minutes / 60), unit: "h" };
  return { value: Math.floor(minutes / 1440), unit: "d" };
}

/** `<input type="datetime-local">` qiymati ↔ ISO. */
export function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function fromLocalInput(value: string): string {
  return new Date(value).toISOString();
}

/** Ertaga soat 10:00 — keyingi qadam uchun standart vaqt. */
export function tomorrowAt10(now = new Date()): Date {
  const d = addDays(now, 1);
  d.setHours(10, 0, 0, 0);
  return d;
}
