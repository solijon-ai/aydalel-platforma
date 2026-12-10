/**
 * Mahsulotning haqiqiy fotosuratlari (kompaniyaning o'z namunalari, `public/media/real/`, manbasi —
 * `CREDITS.md`): kategoriya sahifasidagi galereya, ulashish rasmi va sitemap'dagi rasm yozuvlari
 * (Google/Yandex rasmlar qidiruvi uchun). Har surat ikki kenglikda (WebP): 640 px va asl o'lchami.
 *
 * Suratlar tosh mahsulotlariga xos — faqat `stone_tools` moduli yoqilgan kompaniyada ko'rsatiladi
 * (`realPhotosFor`), boshqa soha tenantida galereya bo'lmaydi.
 */

import type { SiteProfile } from "./api";
import type { LandingCode } from "./landings";
import { hasModule } from "./site";

export type RealPhoto = {
  /** Eng katta nusxa (asl o'lcham) */
  src: string;
  srcSet: string;
  width: number;
  height: number;
};

/** [kenglik, balandlik] — tartib galereyadagi tartib; birinchisi ulashish rasmi. */
const SIZES: Partial<Record<LandingCode, readonly (readonly [number, number])[]>> = {
  granite: [
    [1280, 853],
    [1280, 853],
    [853, 1280],
    [1280, 853],
    [1280, 853],
    [1280, 853],
    [1280, 853],
    [1280, 853],
    [1280, 853],
    [853, 1280],
    [1280, 1011],
    [1280, 853],
    [853, 1280],
    [1280, 853],
    [1280, 853],
    [853, 1280],
  ],
  paving: [
    [1280, 865],
    [1280, 853],
    [1280, 853],
  ],
  curb: [
    [1280, 853],
    [1280, 871],
    [968, 1280],
    [853, 1280],
    [954, 1280],
  ],
};

const SMALL = 640;

function photo(code: LandingCode, index: number, width: number, height: number): RealPhoto {
  const name = (w: number) => `/media/real/${code}-${String(index + 1).padStart(2, "0")}-${w}.webp`;
  return {
    src: name(width),
    srcSet: `${name(SMALL)} ${SMALL}w, ${name(width)} ${width}w`,
    width,
    height,
  };
}

/** Kategoriya suratlari (modulga qaramasdan) — sitemap va testlar uchun. */
export function realPhotos(code: LandingCode): RealPhoto[] {
  return (SIZES[code] ?? []).map(([w, h], i) => photo(code, i, w, h));
}

/** Sahifada ko'rsatiladigan suratlar: tosh moduli yoqilmagan kompaniyada — bo'sh ro'yxat. */
export function realPhotosFor(code: LandingCode, profile: SiteProfile | null): RealPhoto[] {
  return hasModule(profile, "stone_tools") ? realPhotos(code) : [];
}
