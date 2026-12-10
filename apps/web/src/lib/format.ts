import { formatNumber, type UiLang } from "./money";
import { getTenantTimeZone } from "./uiContext";

const LOCALE: Record<UiLang, string> = { uz: "uz-Latn-UZ", ru: "ru-RU", en: "en-GB", zh: "zh-CN" };

export function intlLocale(lang: UiLang): string {
  return LOCALE[lang];
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Sana/vaqt qismlari (tenant vaqt zonasida). Matn qo'lda yig'iladi: brauzerlar `uz` uchun CLDR
 * ma'lumotiga ega emas ("M11 25"), Node esa ega — natija server va brauzerda farq qilib,
 * hydration xatosi berardi. Raqamli qismlar `en-GB` dan olinadi (hamma joyda bir xil).
 */
function parts(date: Date, timeZone?: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-GB", {
    timeZone: timeZone ?? getTenantTimeZone(),
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)) {
    out[p.type] = p.value;
  }
  return out;
}

/** Sana (YYYY-MM-DD bo'lsa vaqt zonasiz, aks holda tenant vaqt zonasida): 25.11.2026. */
export function formatDate(
  value: string | null | undefined,
  _lang: UiLang,
  timeZone?: string,
): string {
  if (!value) return "—";
  if (DATE_ONLY.test(value)) {
    const [y, m, d] = value.split("-");
    return `${d}.${m}.${y}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const p = parts(date, timeZone);
  return `${p.day}.${p.month}.${p.year}`;
}

/** 25.11.2026 14:05 */
export function formatDateTime(
  value: string | null | undefined,
  _lang: UiLang,
  timeZone?: string,
): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const p = parts(date, timeZone);
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
}

export function formatInt(value: number | null | undefined, lang: UiLang): string {
  if (value === null || value === undefined) return "—";
  return formatNumber(String(Math.trunc(value)), lang, 0);
}

/** Bugungi sana YYYY-MM-DD (berilgan vaqt zonasida). */
export function todayIso(timeZone?: string, offsetDays = 0): string {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone ?? getTenantTimeZone(),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Berilgan lahzada vaqt zonasining UTC'dan farqi (ms): devor soati − UTC. */
function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const p: Record<string, number> = {};
  for (const part of new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(utcMs))) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  const wall = Date.UTC(p.year ?? 1970, (p.month ?? 1) - 1, p.day ?? 1, p.hour, p.minute, p.second);
  return wall - Math.floor(utcMs / 1000) * 1000;
}

/**
 * `<input type="datetime-local">` qiymati (tenant vaqt zonasidagi devor soati) → ISO (UTC).
 * Vaqt zonasi berilmasa va tenant zonasi noma'lum bo'lsa — brauzer vaqti.
 */
export function localInputToIso(value: string, timeZone = getTenantTimeZone()): string | null {
  if (!value) return null;
  if (!timeZone) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value);
  if (!m) return null;
  const wall = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
  if (Number.isNaN(wall)) return null;
  // Ikki bosqich: yozgi vaqtga o'tish chegarasida ham to'g'ri lahza topiladi
  let utc = wall - zoneOffsetMs(wall, timeZone);
  utc = wall - zoneOffsetMs(utc, timeZone);
  return new Date(utc).toISOString();
}

/** ISO → `<input type="datetime-local">` qiymati (tenant vaqt zonasida; noma'lum bo'lsa brauzer). */
export function isoToLocalInput(
  value: string | null | undefined,
  timeZone = getTenantTimeZone(),
): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  if (timeZone) {
    const p = parts(d, timeZone);
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Tenant vaqt zonasida bugungi kun oxiri (ISO, UTC). */
export function endOfTodayIso(timeZone = getTenantTimeZone()): string {
  if (timeZone) {
    const iso = localInputToIso(`${todayIso(timeZone)}T23:59:59`, timeZone);
    if (iso) return iso.replace(".000Z", ".999Z");
  }
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

export function startOfTodayIso(timeZone = getTenantTimeZone()): string {
  if (timeZone) {
    const iso = localInputToIso(`${todayIso(timeZone)}T00:00:00`, timeZone);
    if (iso) return iso;
  }
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}
