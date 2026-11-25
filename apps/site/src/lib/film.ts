/**
 * Scroll bilan boshqariladigan "film" (AI video → WebP kadrlar ketma-ketligi). Kadrlar
 * `public/media/film/<nom>/<kenglik>/NNN.webp` da; telefonga kichik, kompyuterga katta o'lcham.
 * Bu yerda — toza hisob-kitob (testlanadi), chizish komponentda.
 */

/**
 * Bosh sahifa filmi: 4 ta AI klip (Google Flow, Veo 3.1) — har biri oldingisining oxirgi kadridan
 * boshlangan, bitta uzluksiz kadr bo'lib ulangan: sayqallangan plita ustida suv → zavodda olmos
 * arra → zavod hovlisi → granit hovli → oqshomdagi uy. Kadrlar harakat bo'yicha teng tanlangan
 * (kamera sekinlashgan joyda scroll "qotib" qolmaydi), 298 kadr.
 */
export const STONE_FILM = {
  clips: [{ name: "stone", frames: 298 }],
  widths: [960, 1280] as [number, number],
  poster: "/media/film/stone/hero.webp",
  /** Scroll'gacha jonli halqa: filmning birinchi soniyalari, oxiri boshiga eriydi (2,5 s). */
  loop: "/media/film/stone/hero.mp4",
};

export function filmFrameSrc(name: string, width: number, index: number): string {
  return `/media/film/${name}/${width}/${String(index + 1).padStart(3, "0")}.webp`;
}

/** Ekranga mos kadr kengligi: mavjudlaridan ekran (DPR bilan) eniga yetadigan eng kichigi. */
export function pickWidth(widths: readonly number[], viewport: number, dpr: number): number {
  const need = viewport * Math.min(dpr, 2);
  const sorted = [...widths].sort((a, b) => a - b);
  return sorted.find((w) => w >= need * 0.85) ?? sorted[sorted.length - 1] ?? 1280;
}

/** Scroll ulushi (0…1) → kadr o'rni (kasr: ikki qo'shni kadr aralashadi). */
export function frameAt(progress: number, frames: number): number {
  if (frames <= 1) return 0;
  return Math.min(Math.max(progress, 0), 1) * (frames - 1);
}

/**
 * Yuklash tartibi: avval har 8-kadr (tez "eskiz" — scroll darhol ishlaydi), keyin har 4-, 2-,
 * so'ng qolganlari. Shunda sekin internetda ham film butun uzunligi bo'ylab tez paydo bo'ladi.
 */
export function loadOrder(frames: number): number[] {
  const order: number[] = [];
  const seen = new Set<number>();
  for (const step of [8, 4, 2, 1]) {
    for (let i = 0; i < frames; i += step) {
      if (!seen.has(i)) {
        seen.add(i);
        order.push(i);
      }
    }
  }
  if (frames > 0 && !seen.has(frames - 1)) order.push(frames - 1);
  return order;
}

/** Yuklangan kadrlardan `target` ga eng yaqini (hali yuklanmagan bo'lsa — qo'shnisi). */
export function nearestLoaded(loaded: readonly boolean[], target: number): number {
  const n = loaded.length;
  if (!n) return -1;
  const t = Math.min(Math.max(Math.round(target), 0), n - 1);
  for (let d = 0; d < n; d += 1) {
    if (t - d >= 0 && loaded[t - d]) return t - d;
    if (t + d < n && loaded[t + d]) return t + d;
  }
  return -1;
}

/** `object-fit: cover` — rasmni kanvasga to'ldirib chizish uchun manba kesimi. */
export function coverRect(
  imageW: number,
  imageH: number,
  boxW: number,
  boxH: number,
  focusX = 0.5,
  focusY = 0.5,
): { sx: number; sy: number; sw: number; sh: number } {
  const scale = Math.max(boxW / imageW, boxH / imageH);
  const sw = boxW / scale;
  const sh = boxH / scale;
  return {
    sx: (imageW - sw) * Math.min(Math.max(focusX, 0), 1),
    sy: (imageH - sh) * Math.min(Math.max(focusY, 0), 1),
    sw,
    sh,
  };
}
