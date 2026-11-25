import type { Lang } from "./money";

// Telegram ichidagi WebView'lar `uz` uchun CLDR ma'lumotiga ega emas ("M11 25"), shuning uchun
// oy nomlari qo'lda. Soat — hamma tilda 24 soatlik HH:MM.
const MONTHS: Record<Lang, readonly string[]> = {
  uz: ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"],
  ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

const pad2 = (n: number) => String(n).padStart(2, "0");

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

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatDate(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "";
  const d = new Date(iso);
  return lang === "en"
    ? `${MONTHS.en[d.getMonth()]} ${d.getDate()}`
    : `${d.getDate()} ${MONTHS[lang][d.getMonth()]}`;
}

export function formatDateTime(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "";
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? formatTime(iso) : `${formatDate(iso, lang)}, ${formatTime(iso)}`;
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
