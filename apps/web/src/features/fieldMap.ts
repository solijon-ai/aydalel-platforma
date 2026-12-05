/**
 * Dala savdosi xaritasi (CLAUDE.md 7.10) uchun sof yordamchilar: holat ranglari, sanoq,
 * chegaralar va "raqam → tavsiya" maslahati. Leaflet'ga bog'liq emas (test qilinadi).
 */

export const SITE_STATUSES = ["new", "visited", "offer", "contract"] as const;
export type SiteStatus = (typeof SITE_STATUSES)[number];

/** Holat ranglari (xarita nuqtasi va afsona): yangi → borildi → taklif → shartnoma. */
export const SITE_STATUS_COLORS: Record<SiteStatus, string> = {
  new: "#64748b",
  visited: "#f59e0b",
  offer: "#8b5cf6",
  contract: "#16a34a",
};

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  status: string;
  name: string;
}

interface RawSite {
  id: string;
  lat?: string | number | null;
  lng?: string | number | null;
  status?: string | null;
  name?: string | null;
}

/** Koordinatasi to'g'ri obyektlar → xarita nuqtalari (noto'g'ri koordinata tashlab yuboriladi). */
export function toMapPoints(rows: readonly RawSite[]): MapPoint[] {
  const points: MapPoint[] = [];
  for (const r of rows) {
    const lat = Number(r.lat);
    const lng = Number(r.lng);
    if (r.lat == null || r.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    points.push({ id: r.id, lat, lng, status: r.status ?? "new", name: r.name ?? "—" });
  }
  return points;
}

export function statusColor(status: string): string {
  return SITE_STATUS_COLORS[status as SiteStatus] ?? SITE_STATUS_COLORS.new;
}

export function statusCounts(points: readonly { status: string }[]): Record<SiteStatus, number> {
  const counts: Record<SiteStatus, number> = { new: 0, visited: 0, offer: 0, contract: 0 };
  for (const p of points) {
    if (p.status in counts) counts[p.status as SiteStatus] += 1;
  }
  return counts;
}

/** [[janub, g'arb], [shimol, sharq]] yoki nuqta bo'lmasa null. */
export function boundsOf(
  points: readonly { lat: number; lng: number }[],
): [[number, number], [number, number]] | null {
  if (points.length === 0) return null;
  let south = 90;
  let west = 180;
  let north = -90;
  let east = -180;
  for (const p of points) {
    south = Math.min(south, p.lat);
    north = Math.max(north, p.lat);
    west = Math.min(west, p.lng);
    east = Math.max(east, p.lng);
  }
  return [
    [south, west],
    [north, east],
  ];
}

export type FieldHint =
  | { key: "page.fieldMap.hintNew"; count: number }
  | { key: "page.fieldMap.hintOffer"; count: number }
  | { key: "page.fieldMap.hintOk"; count: number };

/** Raqam → tavsiya: borilmagan yangi obyektlar va shartnomasiz takliflar. */
export function fieldHints(counts: Record<SiteStatus, number>): FieldHint[] {
  const hints: FieldHint[] = [];
  if (counts.new > 0) hints.push({ key: "page.fieldMap.hintNew", count: counts.new });
  if (counts.offer > 0) hints.push({ key: "page.fieldMap.hintOffer", count: counts.offer });
  if (hints.length === 0) {
    hints.push({ key: "page.fieldMap.hintOk", count: counts.visited + counts.contract });
  }
  return hints;
}
