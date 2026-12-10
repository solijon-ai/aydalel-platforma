/**
 * Davomiylik (daqiqalar) odam o'qiydigan ko'rinishda: «8 kun 12 soat», «3 soat 5 daq», «12 daq».
 * Backend `platform_core.formatting.fmt_duration` bilan bir xil qoida va birliklar.
 */
import type { UiLang } from "./money";

const UNITS: Record<UiLang, { d: string; h: string; m: string; sep: string }> = {
  uz: { d: "kun", h: "soat", m: "daq", sep: " " },
  ru: { d: "дн", h: "ч", m: "мин", sep: " " },
  en: { d: "d", h: "h", m: "min", sep: " " },
  zh: { d: "天", h: "小时", m: "分钟", sep: "" },
};

export function formatDuration(minutes: number | string | null | undefined, lang: UiLang): string {
  const n = typeof minutes === "string" ? Number(minutes) : minutes;
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const total = Math.max(0, Math.floor(n));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const mins = total % 60;
  const u = UNITS[lang] ?? UNITS.uz;
  const part = (value: number, unit: string) => `${value}${u.sep}${unit}`;
  if (days) return hours ? `${part(days, u.d)} ${part(hours, u.h)}` : part(days, u.d);
  if (hours) return mins ? `${part(hours, u.h)} ${part(mins, u.m)}` : part(hours, u.h);
  return part(mins, u.m);
}
