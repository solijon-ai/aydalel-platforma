/**
 * Sayt bilan birga keladigan vizuallar (`public/media`, manbalari — `CREDITS.md`). Har surat bir
 * nechta kenglikda (WebP); `srcSet` brauzerga ekranga mosini tanlatadi.
 */

import { stoneSurface, type StoneSource, type StoneVariant } from "./stone";

/** 16:9 suratlar va ularning mavjud kengliklari (kichigidan kattasiga). */
export const PHOTOS = {
  "hero-granite": [1200, 2400],
  quarry: [1200, 2400],
  cutting: [1200, 2400],
  courtyard: [1200, 2400],
  finishes: [800, 1376],
  house: [800, 1376],
  export: [800, 1376],
  craftsman: [800, 1376],
} as const;

export type StoryPhoto = keyof typeof PHOTOS;

export function photoSrc(name: StoryPhoto, width?: number): string {
  const widths: readonly number[] = PHOTOS[name];
  const w = width && widths.includes(width) ? width : widths[0];
  return `/media/story/${name}-${w}.webp`;
}

export function photoSrcSet(name: StoryPhoto): string {
  return PHOTOS[name].map((w) => `${photoSrc(name, w)} ${w}w`).join(", ");
}

/** Eng katta kenglik (img `width`/`height` atributlari uchun, 16:9). */
export function photoWidth(name: StoryPhoto): number {
  const widths = PHOTOS[name];
  return widths[widths.length - 1] ?? 1200;
}

/**
 * Hero: telefonda (≤ 767px) 1200 px (LCP uchun yengil), kattaroq ekranda — ekran kengligi.
 * `preload` va `<img>` bir xil `sizes` ishlatadi, aks holda brauzer ikki marta yuklaydi.
 */
export const HERO_SIZES = "(max-width: 767px) 400px, 100vw";

/**
 * Arkadagi postament suratlari (3:4): ko'k-kulrang plita (sayqallangan / termo), B nav,
 * qora plita, bruschatka + bordyur.
 */
export const PEDESTAL = {
  ks: { src: "/media/story/pedestal-1200.webp", width: 1200, height: 1600 },
  ksFlamed: { src: "/media/story/pedestal-flamed-896.webp", width: 896, height: 1200 },
  grade: { src: "/media/story/pedestal-b-896.webp", width: 896, height: 1200 },
  bd: { src: "/media/story/pedestal-bd-896.webp", width: 896, height: 1195 },
  paving: { src: "/media/story/pedestal-paving-896.webp", width: 896, height: 1195 },
  strip: { src: "/media/story/pedestal-strip-896.webp", width: 896, height: 1200 },
  curb: { src: "/media/story/pedestal-curb-896.webp", width: 896, height: 1200 },
  block: { src: "/media/story/pedestal-block-896.webp", width: 896, height: 1200 },
} as const;

export type PedestalKey = keyof typeof PEDESTAL;

/**
 * Postament kliplari (AI video, `public/media/pedestal/<kalit>.mp4`): plita suratning o'zidan
 * boshlanib sekin aylanib suzadi va yana suratga qaytadi. Promptlar va yaratish tartibi —
 * `marketing/reels/mahsulot-kliplari.md`. Klip yo'q bo'lsa — surat.
 */
export const PEDESTAL_CLIPS: Partial<Record<PedestalKey, string>> = {};

/**
 * Mahsulotga mos postament surati: bruschatka, bordyur va polosalar (tosh turi ma'lum, metr
 * bilan) — bruschatka surati; granit plita — rangiga qarab ko'k yoki qora. Mos kelmasa
 * (masalan, tosh turi yo'q blok) — `null`, galereyada haqiqiy teksturali CSS plita chiziladi.
 */
export function pedestalFor(product: StoneSource, variants: StoneVariant[]): PedestalKey | null {
  const surface = stoneSurface(product, variants);
  if (product.category === "curb") return "curb";
  if (surface.kind === "paving") return "paving";
  if (surface.kind === "bd") return "bd";
  if (surface.kind === "ks") {
    // Bir xil tosh — har xil kartochka: B nav va termo ishlov o'z suratida
    const raw = (key: string) =>
      String(product.attributes.find((a) => a.key === key)?.raw ?? "").toLowerCase();
    if (raw("grade") === "b") return "grade";
    if (["flamed", "bush_hammered", "sawn"].includes(raw("finish"))) return "ksFlamed";
    return "ks";
  }
  // Metr bilan sotiladigan tosh (polosa, zinapoya qirrasi) — polosa; donalab blok — blok
  if (surface.matched && product.unit === "m") return "strip";
  if (product.category === "blocks" || product.unit === "pcs") return "block";
  return null;
}
