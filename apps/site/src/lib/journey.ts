/**
 * "Bitta tosh sayohati" — bosh sahifaning hero va hikoya qismi bitta uzluksiz sahna.
 * Aylantirish (scroll) bitta vaqt o'qiga aylanadi: `T = 0` — hero, `1…5` — bosqichlar
 * (kon, kesish, ishlov, yotqizish, obyekt), `6` — sahna kremga o'tib, mahsulotlarga ulanadi.
 * Sahnadagi har bir harakat shu `T` dan hisoblanadi — kadr almashmaydi, faqat o'zgaradi.
 */

import { clamp, smoothstep } from "./stone";

/** Bosqichlar soni va vaqt o'qining oxiri. */
export const CHAPTERS = 5;
export const JOURNEY_END = CHAPTERS + 1;

/**
 * Aylantirish holati → `T`. `anchors[i]` — `T = i` ga to'g'ri keladigan scroll pozitsiyasi
 * (o'sib boradi); oralig'ida chiziqli. Chegaradan tashqarida — chetki qiymat.
 */
export function timelineAt(scroll: number, anchors: number[]): number {
  const n = anchors.length;
  if (!n) return 0;
  const first = anchors[0] ?? 0;
  if (scroll <= first) return 0;
  for (let i = 1; i < n; i += 1) {
    const a = anchors[i - 1] ?? 0;
    const b = anchors[i] ?? a;
    if (scroll <= b) return b > a ? i - 1 + (scroll - a) / (b - a) : i;
  }
  return n - 1;
}

/** `T` ning `start…end` oralig'idagi silliq ulushi (0…1). */
export function phase(t: number, start: number, end: number): number {
  return smoothstep(start, end, t);
}

/**
 * Navbat bilan harakat: `index`-element o'z ulushini `delay * index` kechikib boshlaydi.
 * Hammasi `start` da boshlanib, oxirgisi `end + delay * (count - 1)` da tugaydi.
 */
export function staggered(
  t: number,
  start: number,
  end: number,
  index: number,
  delay: number,
): number {
  return smoothstep(start + delay * index, end + delay * index, t);
}

/** Qo'ng'iroqsimon oyna: `center` atrofida plato (`hold`), so'ng `fade` masofada so'nadi. */
export function bell(t: number, center: number, hold: number, fade: number): number {
  const d = Math.abs(t - center);
  return d <= hold ? 1 : clamp(1 - (d - hold) / Math.max(fade, 1e-6));
}

/** Faol bosqich raqami (1…count) yoki kirish qismi uchun 0. */
export function chapterAt(t: number, count = CHAPTERS): number {
  if (t < 0.5) return 0;
  return Math.min(count, Math.max(1, Math.round(t)));
}

/** Ikki rang orasida (hex, `#rrggbb`) — fonning qorong'idan kremga o'tishi uchun. */
export function mixHex(a: string, b: string, t: number): string {
  const k = clamp(t);
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  const ch = (shift: number) => {
    const x = (pa >> shift) & 255;
    const y = (pb >> shift) & 255;
    return Math.round(x + (y - x) * k);
  };
  const value = (ch(16) << 16) | (ch(8) << 8) | ch(0);
  return `#${value.toString(16).padStart(6, "0")}`;
}
