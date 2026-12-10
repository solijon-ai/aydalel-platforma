/**
 * Taqvim hisoblari (sof funksiyalar, test qilinadi). Sanalar `YYYY-MM-DD` satri — tenant vaqt
 * zonasidagi kun; hafta dushanbadan boshlanadi.
 */
import { localInputToIso } from "./format";

export type CalendarView = "week" | "month";

function toUtc(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

function fromUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  const date = toUtc(day);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtc(date);
}

export function addMonths(day: string, months: number): string {
  const date = toUtc(day);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  return fromUtc(date);
}

/** Shu kun joylashgan haftaning dushanbasi. */
export function startOfWeek(day: string): string {
  const weekday = (toUtc(day).getUTCDay() + 6) % 7; // 0 — dushanba
  return addDays(day, -weekday);
}

/**
 * Ko'rinishdagi kunlar: hafta — 7 kun; oy — 1-sanadan oldingi dushanbadan oxirgi kundan keyingi
 * yakshanbagacha (to'liq haftalar, 28–42 kun).
 */
export function calendarDays(anchor: string, view: CalendarView): string[] {
  if (view === "week") {
    const first = startOfWeek(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(first, i));
  }
  const monthStart = `${anchor.slice(0, 7)}-01`;
  const monthEnd = addDays(addMonths(monthStart, 1), -1);
  const first = startOfWeek(monthStart);
  const last = addDays(startOfWeek(monthEnd), 6);
  const days: string[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  return days;
}

/** ISO lahza → shu vaqt zonasidagi kun (`YYYY-MM-DD`). */
export function dayKey(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** Kunlar oralig'i → API filtri (birinchi kun boshidan oxirgi kun oxirigacha, UTC ISO). */
export function rangeParams(
  days: readonly string[],
  timeZone?: string,
): { scheduled_at__gte?: string; scheduled_at__lte?: string } {
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return {};
  return {
    scheduled_at__gte: localInputToIso(`${first}T00:00:00`, timeZone) ?? undefined,
    scheduled_at__lte: localInputToIso(`${last}T23:59:59`, timeZone) ?? undefined,
  };
}
