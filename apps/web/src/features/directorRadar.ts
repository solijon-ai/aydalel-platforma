/** Tenderlar radari geometriyasi (faqat ko'rsatish): lot → radardagi nuqta. */
import type { DirectorRadar } from "@/api/types";

export type RadarLot = DirectorRadar["lots"][number];
export type RadarKind = "participating" | "best" | "new";

/** Shu bahodan boshlab lot "eng mos" hisoblanadi (tenderlar ro'yxatidagi yashil belgi bilan bir xil). */
export const BEST_SCORE = 8;
/** Radar halqalari: muddatgacha qolgan kun → markazdan masofa (0..1). */
export const RADAR_RINGS = [
  { days: 3, r: 0.32 },
  { days: 7, r: 0.54 },
  { days: 14, r: 0.77 },
  { days: 30, r: 1 },
] as const;
const CENTER_R = 0.14;
const GOLDEN = 0.618034;
/** Pastda (180°) halqa yozuvlari turadi ("3 kun", "7 kun") — shu burchak nuqtalardan bo'sh. */
const LABEL_GAP = 56;
const SIZE = { min: 7, max: 22 };

/** Markazga yaqin — muddati yaqin; 30 kundan uzoqlari tashqi halqada. */
export function ringDistance(days: number): number {
  let prev: { days: number; r: number } = { days: 0, r: CENTER_R };
  for (const ring of RADAR_RINGS) {
    if (days <= ring.days)
      return (
        prev.r + ((Math.max(0, days) - prev.days) / (ring.days - prev.days)) * (ring.r - prev.r)
      );
    prev = ring;
  }
  return 1;
}

export function lotKind(lot: Pick<RadarLot, "participating" | "score">): RadarKind {
  if (lot.participating) return "participating";
  return lot.score >= BEST_SCORE ? "best" : "new";
}

export interface RadarPoint {
  lot: RadarLot;
  kind: RadarKind;
  /** Markazga nisbatan joyi, foizda (0..100) */
  x: number;
  y: number;
  /** Yo'nalish, gradus (yuqoridan soat mili bo'yicha) — faqat nuqtalar ustma-ust tushmasligi uchun */
  angle: number;
  /** Diametri, px — yuzasi summaga mutanosib */
  size: number;
}

export function radarPoints(lots: readonly RadarLot[]): RadarPoint[] {
  const max = Math.max(0, ...lots.map((l) => Number(l.amount ?? 0)));
  return [...lots]
    .sort((a, b) => a.days_left - b.days_left || b.score - a.score)
    .map((lot, i) => {
      const angle = (180 + LABEL_GAP / 2 + ((i * GOLDEN) % 1) * (360 - LABEL_GAP)) % 360;
      const rad = (angle * Math.PI) / 180;
      const distance = ringDistance(lot.days_left) * 50;
      const weight = max > 0 ? Math.sqrt(Number(lot.amount ?? 0) / max) : 0;
      return {
        lot,
        kind: lotKind(lot),
        x: 50 + distance * Math.sin(rad),
        y: 50 - distance * Math.cos(rad),
        angle,
        size: Math.round(SIZE.min + weight * (SIZE.max - SIZE.min)),
      };
    });
}
