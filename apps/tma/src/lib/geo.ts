export interface LatLng {
  lat: number;
  lng: number;
}

/** Ikki nuqta orasidagi masofa (metr), haversine formulasi. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Xaritada ochish (Yandex O'zbekistonda yaxshi ishlaydi). */
export function mapLink(lat: number, lng: number): string {
  return `https://yandex.uz/maps/?pt=${lng},${lat}&z=17&l=map`;
}

export function routeLink(lat: number, lng: number): string {
  return `https://yandex.uz/maps/?rtext=~${lat},${lng}&rtt=auto`;
}

/** Bir nechta nuqta orqali marshrut (joriy joydan boshlab, berilgan tartibda). */
export function routeLinkVia(points: LatLng[]): string {
  const stops = points.map((p) => `${p.lat},${p.lng}`).join("~");
  return `https://yandex.uz/maps/?rtext=~${stops}&rtt=auto`;
}
