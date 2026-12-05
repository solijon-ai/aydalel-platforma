// Tashrif joylashuvi (`VisitIn.location_source`): GPS bo'lsa — koordinata; GPS yo'q, lekin
// obyekt tanlangan — `object` (koordinatani server obyekt yozuvidan oladi, telefon nusxa
// ko'chirmaydi); ikkalasi ham yo'q — `none` (tashrif baribir saqlanadi).

import type { LocationSource, VisitIn } from "../api/types";

export interface DevicePosition {
  lat: number;
  lng: number;
  accuracy: number | null;
}

export type VisitLocation = Required<
  Pick<VisitIn, "location_source" | "lat" | "lng" | "accuracy_m" | "site_object_id">
> & { location_source: LocationSource };

/** Backend 6 kasr xonagacha qabul qiladi (`VisitIn.lat/lng`: decimal_places=6). */
export function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

export function visitLocation(
  pos: DevicePosition | null,
  siteObjectId: string | null,
): VisitLocation {
  if (pos) {
    return {
      location_source: "gps",
      lat: round6(pos.lat),
      lng: round6(pos.lng),
      accuracy_m: pos.accuracy !== null ? Math.round(pos.accuracy) : null,
      site_object_id: siteObjectId,
    };
  }
  if (siteObjectId) {
    return {
      location_source: "object",
      lat: null,
      lng: null,
      accuracy_m: null,
      site_object_id: siteObjectId,
    };
  }
  return { location_source: "none", lat: null, lng: null, accuracy_m: null, site_object_id: null };
}

/**
 * Navbatdagi yozuv joylashuvi manbasi. Eski yozuvlarda maydon yo'q: koordinata bor — `gps`
 * (oldingi versiya obyekt koordinatasini ham shu yerga yozardi, `no_gps` belgisi alohida).
 */
export function payloadLocationSource(payload: VisitIn): LocationSource {
  if (payload.location_source) return payload.location_source;
  if (payload.lat !== null && payload.lat !== undefined) return "gps";
  return payload.site_object_id ? "object" : "none";
}
