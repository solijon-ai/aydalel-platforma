import type { UiLang } from "./money";

const LOCALE: Record<UiLang, string> = { uz: "uz-Latn-UZ", ru: "ru-RU", en: "en-GB" };

export function intlLocale(lang: UiLang): string {
  return LOCALE[lang];
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Sana (YYYY-MM-DD bo'lsa vaqt zonasiz, aks holda tenant vaqt zonasida). */
export function formatDate(
  value: string | null | undefined,
  lang: UiLang,
  timeZone?: string,
): string {
  if (!value) return "—";
  if (DATE_ONLY.test(value)) {
    const [y, m, d] = value.split("-");
    return `${d}.${m}.${y}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(LOCALE[lang], {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(
  value: string | null | undefined,
  lang: UiLang,
  timeZone?: string,
): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(LOCALE[lang], {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatInt(value: number | null | undefined, lang: UiLang): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat(LOCALE[lang]).format(value);
}

/** Bugungi sana YYYY-MM-DD (berilgan vaqt zonasida). */
export function todayIso(timeZone?: string, offsetDays = 0): string {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** `<input type="datetime-local">` qiymatini ISO (UTC) ga o'giradi. */
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO → `<input type="datetime-local">` qiymati (brauzer vaqtida). */
export function isoToLocalInput(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Brauzer vaqtida kun oxiri (ISO, UTC). */
export function endOfTodayIso(): string {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

export function startOfTodayIso(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}
