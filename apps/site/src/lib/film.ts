/**
 * Scroll bilan boshqariladigan "film" (AI video → WebP kadrlar ketma-ketligi). Kadrlar
 * `public/media/film/<nom>/<kenglik>/NNN.webp` da; telefonga kichik, kompyuterga katta o'lcham.
 * Bu yerda — toza hisob-kitob (testlanadi), chizish komponentda.
 */

/**
 * Bosh sahifa "sahna" filmi (Kling 4.0, 5 ta kalit kadr, 15 s, 1080p): sof fonda bitta granit
 * obyekt o'zgaradi — kon bloki → kesilgan plitalar → sayqallangan plita va suv → plitkalar
 * naqsh bo'lib teriladi → suzuvchi hovli va uy. Fon `background` ga keltirilgan (sahifa rangi).
 */
export const FLOAT_FILM = {
  clips: [{ name: "float", frames: 291 }],
  widths: [960, 1280] as [number, number],
  poster: "/media/film/float/poster.webp",
  background: "#121417",
  /**
   * Scroll → film. Film sahnalari (ulushda): blok 0–0.10, plitalar yelpig'ichi 0.12–0.32, plitalar
   * sekin bitta plitaga yig'iladi 0.32–0.46 (Kling "ko'prik" klipi), sayqallangan plita va suv
   * 0.48–0.66, plitkalar terilishi 0.68–0.88, hovli va uy 0.9–1. Blok hero + sarlavha + "Kon"
   * matni davomida ushlab turiladi, keyin har bir sahna o'z matni ekran o'rtasida turganda.
   */
  timeline: [
    [0, 0],
    [0.24, 0.1],
    [0.36, 0.28],
    [0.46, 0.47],
    [0.6, 0.64],
    [0.7, 0.7],
    [0.82, 0.86],
    [0.92, 0.97],
    [1, 1],
  ] as [number, number][],
  /** Hikoya sarlavhasi va bosqich matnlari ekranda turadigan scroll ulushlari (tartib bilan). */
  intro: 0.14,
  chapters: [0.21, 0.33, 0.52, 0.76, 0.95],
};

/**
 * "Blokdan uygacha" filmi (Kling 4.0: 5 s kirish + 15 s asosiy klip, 1080p, chokisiz ulangan):
 * sof fonda suzuvchi yer bo'lagi — poydevor → bloklar to'dasi uchib kelib devor bo'ladi →
 * armatura → beton belbog' → tom → suvoq, derazalar, chiroqlar va bog'.
 */
export const HOUSE_FILM = {
  clips: [{ name: "house", frames: 301 }],
  widths: [960, 1280] as [number, number],
  poster: "/media/film/house/poster.webp",
  background: "#121417",
  /**
   * Film sahnalari (ulushda): poydevor 0–0.04, bloklar to'dasi va devorlar 0.06–0.36, armatura
   * 0.38–0.46, beton belbog' 0.48–0.56, tom 0.56–0.68, suvoq 0.72–0.84, chiroqlar va bog' 0.88–1.
   */
  timeline: [
    [0, 0],
    [0.24, 0.02],
    [0.38, 0.22],
    [0.5, 0.45],
    [0.64, 0.51],
    [0.78, 0.66],
    [0.9, 0.92],
    [1, 1],
  ] as [number, number][],
  intro: 0.1,
  chapters: [0.2, 0.34, 0.48, 0.62, 0.76, 0.92],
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

/**
 * Scroll ulushi → film ulushi, bo'lakli-chiziqli (`[scroll, film]` nuqtalari, ikkalasi ham o'suvchi).
 * Matn o'qilayotgan joyda film sekinlashadi ("ushlab turadi"), sahnalar orasida tezlashadi.
 */
export function remap(progress: number, timeline?: readonly (readonly [number, number])[]): number {
  const p = Math.min(Math.max(progress, 0), 1);
  if (!timeline || timeline.length < 2) return p;
  const first = timeline[0]!;
  if (p <= first[0]) return first[1];
  for (let i = 1; i < timeline.length; i++) {
    const [s1, f1] = timeline[i]!;
    const [s0, f0] = timeline[i - 1]!;
    if (p <= s1) return s1 > s0 ? f0 + ((p - s0) / (s1 - s0)) * (f1 - f0) : f1;
  }
  return timeline[timeline.length - 1]![1];
}

/** Scroll ulushi (0…1) → kadr o'rni (kasr: ikki qo'shni kadr aralashadi). */
export function frameAt(progress: number, frames: number): number {
  if (frames <= 1) return 0;
  return Math.min(Math.max(progress, 0), 1) * (frames - 1);
}

/**
 * Qurilma va tarmoqqa qarab film zichligi:
 *  - `full`   — barcha kadrlar (kuchli qurilma, yaxshi tarmoq);
 *  - `lite`   — har 2-kadr (xotirasi kam yoki kuchsiz telefon, 3G) — hajm ikki baravar kam;
 *  - `sketch` — har 8-kadr (trafikni tejash, 2G, "harakatni kamaytirish") — hajmning ~1/8 qismi,
 *    film bosqichma-bosqich almashadi.
 */
export type FilmTier = "full" | "lite" | "sketch";

export interface FilmHints {
  saveData?: boolean;
  /** `navigator.connection.effectiveType`: "slow-2g" | "2g" | "3g" | "4g". */
  effectiveType?: string;
  reducedMotion?: boolean;
  cores?: number;
  /** `navigator.deviceMemory` (GB; faqat Chromium). */
  memoryGb?: number;
  /** Tor ekran (telefon). */
  narrow?: boolean;
}

export function filmTier(hints: FilmHints): FilmTier {
  const net = hints.effectiveType;
  if (hints.saveData || hints.reducedMotion || net === "slow-2g" || net === "2g") return "sketch";
  if (net === "3g" || (hints.memoryGb ?? 8) <= 4 || (hints.narrow && (hints.cores ?? 8) <= 4)) {
    return "lite";
  }
  return "full";
}

/**
 * 3D ko'rgich (WebGL, three.js) o'zi yuklansinmi: faqat `full` darajadagi qurilmada. Kuchsiz
 * telefon, kam xotira, sekin tarmoq yoki trafikni tejashda — statik namuna va "3D ko'rinishni
 * ochish" tugmasi (CLAUDE.md 9.4).
 */
export function viewerAutoLoad(hints: FilmHints): boolean {
  return filmTier(hints) === "full";
}

/** Daraja → kadrlar qadami (`loadOrder` ning `minStep` i). */
export const FILM_TIER_STEP: Record<FilmTier, number> = { full: 1, lite: 2, sketch: 8 };

/** "Eskiz" bosqichidagi kadrlar soni (har 8-kadr + oxirgi kadr) — bular darhol yuklanadi. */
export function sketchCount(frames: number): number {
  if (frames <= 0) return 0;
  const every8 = Math.ceil(frames / 8);
  return (frames - 1) % 8 === 0 ? every8 : every8 + 1;
}

/**
 * Yuklash tartibi: avval har 8-kadr (tez "eskiz" — scroll darhol ishlaydi), keyin har 4-, 2-,
 * so'ng qolganlari. Shunda sekin internetda ham film butun uzunligi bo'ylab tez paydo bo'ladi.
 * Oxirgi kadr (yakuniy holat) doim eskiz bosqichida. `minStep` — eng zich qadam: 2 bo'lsa
 * faqat juft kadrlar, 8 bo'lsa faqat eskiz yuklanadi (`filmTier`).
 */
export function loadOrder(frames: number, minStep = 1): number[] {
  const order: number[] = [];
  const seen = new Set<number>();
  for (const step of [8, 4, 2, 1]) {
    if (step < minStep) break;
    for (let i = 0; i < frames; i += step) {
      if (!seen.has(i)) {
        seen.add(i);
        order.push(i);
      }
    }
    // Yakuniy holat (masalan, tayyor uy) eskizning o'zida aniq bo'lsin.
    if (step === 8 && frames > 0 && !seen.has(frames - 1)) {
      seen.add(frames - 1);
      order.push(frames - 1);
    }
  }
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

/**
 * "Sahna" rejimi (obyekt sof rangli fonda): kanvasga rasm qayerga chiziladi. Keng ekranda —
 * to'ldirib (cover) va obyekt matnga joy qoldirish uchun `shiftX` ulushga o'ngga suriladi; tor
 * (tik) ekranda — kadrning markaziy `focusW` qismi (obyekt turgan joy) ekran eniga sig'adi,
 * chetdagi bo'sh fon kesiladi; balandlik ekranning 60% idan oshmaydi, kadr yuqoriroqqa (`liftY`)
 * ko'tariladi. Bo'sh joy fon rangi bilan to'ladi — video foni bilan bir xil, chegara ko'rinmaydi.
 */
export function stageRect(
  imageW: number,
  imageH: number,
  boxW: number,
  boxH: number,
  shiftX = 0.12,
  liftY = 0.12,
  focusW = 0.64,
  wideScale = 1,
): { dx: number; dy: number; dw: number; dh: number } {
  const wide = boxW / boxH >= 1.2;
  const scale = wide
    ? Math.max(boxW / imageW, boxH / imageH) * wideScale
    : Math.min(boxW / (imageW * focusW), (boxH * 0.6) / imageH);
  const dw = imageW * scale;
  const dh = imageH * scale;
  const dx = (boxW - dw) / 2 + (wide ? boxW * shiftX : 0);
  const dy = (boxH - dh) / 2 - (wide ? 0 : boxH * liftY);
  return { dx, dy, dw, dh };
}
