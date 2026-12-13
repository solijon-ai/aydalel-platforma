import type { Lang } from "./money";

// Telegram ichidagi WebView'lar `uz` uchun CLDR ma'lumotiga ega emas ("M11 25"), shuning uchun
// oy nomlari qo'lda. Soat — hamma tilda 24 soatlik HH:MM.
const MONTHS: Record<Lang, readonly string[]> = {
  uz: ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"],
  ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

const MONTHS_FULL: Record<Lang, readonly string[]> = {
  uz: [
    "Yanvar",
    "Fevral",
    "Mart",
    "Aprel",
    "May",
    "Iyun",
    "Iyul",
    "Avgust",
    "Sentabr",
    "Oktabr",
    "Noyabr",
    "Dekabr",
  ],
  ru: [
    "Январь",
    "Февраль",
    "Март",
    "Апрель",
    "Май",
    "Июнь",
    "Июль",
    "Август",
    "Сентябрь",
    "Октябрь",
    "Ноябрь",
    "Декабрь",
  ],
  en: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
};

/** Hisobot davri ("2026-11" yoki "2026-11-01") → "Noyabr 2026". Tanilmasa — o'zi qaytadi. */
export function formatPeriod(period: string | null | undefined, lang: Lang): string {
  if (!period) return "";
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(period.trim());
  const month = m ? MONTHS_FULL[lang][Number(m[2]) - 1] : undefined;
  return m && month ? `${month} ${m[1]}` : period;
}

/** Kalendar sana ("2026-11-25", vaqt zonasiz) → "25 noy" (joriy yildan boshqa bo'lsa yil bilan). */
export function formatDay(day: string | null | undefined, lang: Lang, now = new Date()): string {
  if (!day) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day.trim());
  const month = m ? MONTHS[lang][Number(m[2]) - 1] : undefined;
  if (!m || !month) return day;
  const d = Number(m[3]);
  const base = lang === "en" ? `${month} ${d}` : `${d} ${month}`;
  return Number(m[1]) === now.getFullYear() ? base : `${base} ${m[1]}`;
}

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

// Ko'rsatish vaqt zonasi — kompaniyaniki (CLAUDE.md 12: bazada UTC, ko'rsatishda tenant zonasi).
// AuthProvider `/me` dan o'rnatadi; o'rnatilmagan bo'lsa — qurilma zonasi.
let displayTimeZone: string | undefined;

export function setDisplayTimeZone(timeZone: string | null | undefined): void {
  displayTimeZone = timeZone || undefined;
}

interface Parts {
  year: number;
  month: number; // 1..12
  day: number;
  hour: string;
  minute: string;
}

function parts(date: Date): Parts {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-GB", {
    timeZone: displayTimeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)) {
    out[p.type] = p.value;
  }
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: (out.hour ?? "00").padStart(2, "0"),
    minute: (out.minute ?? "00").padStart(2, "0"),
  };
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const p = parts(new Date(iso));
  return `${p.hour}:${p.minute}`;
}

export function formatDate(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "";
  const p = parts(new Date(iso));
  const month = MONTHS[lang][p.month - 1] ?? "";
  return lang === "en" ? `${month} ${p.day}` : `${p.day} ${month}`;
}

export function formatDateTime(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "";
  const a = parts(new Date(iso));
  const b = parts(new Date());
  const sameDay = a.year === b.year && a.month === b.month && a.day === b.day;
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

const WEEKDAYS: Record<Lang, readonly string[]> = {
  uz: ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"],
  ru: ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** "Shanba, 13 dek" — kompaniya vaqt zonasida (oy nomlari qo'lda, WebView'da CLDR yo'q). */
export function formatWeekdayDate(date: Date, lang: Lang): string {
  const short = new Intl.DateTimeFormat("en-US", {
    timeZone: displayTimeZone,
    weekday: "short",
  }).format(date);
  const weekday = WEEKDAYS[lang][WEEKDAY_INDEX[short] ?? date.getDay()] ?? "";
  return `${weekday}, ${formatDate(date.toISOString(), lang)}`;
}
