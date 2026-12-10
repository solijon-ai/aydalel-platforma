/**
 * Taqvim yordamchilari: brauzer tiliga bog'liq emas (oy va hafta kunlari nomlari interfeys
 * lug'atidan — `calendar.*` kalitlari). Sanalar ISO satr ko'rinishida, vaqt zonasiz.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** Lug'atdagi vergul bilan ajratilgan ro'yxat ("Yanvar,Fevral,…") → massiv. */
export function splitNames(text: string, count: number): string[] {
  const parts = text.split(",").map((s) => s.trim());
  return parts.length === count ? parts : Array.from({ length: count }, (_, i) => String(i + 1));
}

export function isoDate(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function isoMonth(year: number, month: number): string {
  return `${year}-${pad(month)}`;
}

/** "2026-12" yoki "2026-12-05" → { year, month } (noto'g'ri bo'lsa null). */
export function parseYearMonth(value: string | null | undefined): {
  year: number;
  month: number;
} | null {
  const m = /^(\d{4})-(\d{2})/.exec(value ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

/** Oyni siljitish: (2026, 12) + 1 → (2027, 1). */
export function addMonths(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export interface CalendarDay {
  iso: string;
  day: number;
  inMonth: boolean;
}

/** Oy jadvali: haftalar dushanbadan boshlanadi, 6 qator (balandlik o'zgarmasin). */
export function monthGrid(year: number, month: number): CalendarDay[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7; // dushanba = 0
  const start = Date.UTC(year, month - 1, 1 - offset);
  const weeks: CalendarDay[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: CalendarDay[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start + (w * 7 + d) * 86_400_000);
      week.push({
        iso: isoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()),
        day: date.getUTCDate(),
        inMonth: date.getUTCMonth() === month - 1,
      });
    }
    weeks.push(week);
  }
  return weeks;
}

/**
 * "2026-12" → "Dekabr 2026" / "2026年12月": oy nomlari va tartib (`{month} {year}`) lug'atdan.
 */
export function formatMonthLabel(
  value: string | null | undefined,
  monthNames: readonly string[],
  pattern = "{month} {year}",
): string {
  const ym = parseYearMonth(value);
  if (!ym) return "";
  return pattern
    .replace("{month}", monthNames[ym.month - 1] ?? String(ym.month))
    .replace("{year}", String(ym.year));
}
