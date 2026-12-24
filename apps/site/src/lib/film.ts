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
 * "Poydevordan uygacha" filmi (monolit uy, `marketing/reels/house-monolit.ps1`): sof fonda
 * suzuvchi yer bo'lagi, texnika va ustalar bilan — beton mikser poydevor quyadi → kran armatura
 * tushiradi → beton nasosi qolipga quyadi → kran qolipni olib ketadi, tom → kechki chiroqlar,
 * oila uyga kiradi. Ikki Kling 2.5 klipi + kalit kadrlar orasida silliq almashinuv.
 */
export const HOUSE_FILM = {
  clips: [{ name: "house", frames: 339 }],
  widths: [960, 1280] as [number, number],
  poster: "/media/film/house/poster.webp",
  background: "#121417",
  /**
   * Film sahnalari (ulushda; butun film davomida kamera sekin yaqinlashadi): mikser 0–0.05,
   * poydevor → armatura 0.05–0.29, kran 0.29–0.34, nasos va qolip 0.34–0.45, beton quyish →
   * monolit qobiq 0.45–0.69, kran qolipni oladi 0.69–0.74, tayyor uy 0.8–0.83, kechki chiroqlar
   * va oila 0.9–1.
   */
  timeline: [
    [0, 0],
    [0.22, 0.035],
    [0.3, 0.28],
    [0.37, 0.32],
    [0.46, 0.37],
    [0.52, 0.4],
    [0.6, 0.44],
    [0.68, 0.66],
    [0.74, 0.72],
    [0.82, 0.82],
    [0.88, 0.92],
    [1, 1],
  ] as [number, number][],
  intro: 0.1,
  chapters: [0.2, 0.34, 0.46, 0.58, 0.72, 0.88],
  /** Film yig'ilganda kamera yaqinlashuvi (`house-monolit.ps1 -Push`) — yorliqlar shunga ergashadi. */
  push: 0.1,
  /**
   * Texnika va odamlar ustidagi yorliqlar: nima qilayotgani darhol tushunarli bo'lsin. `x`, `y` —
   * kalit kadrdagi nuqta (kadr ulushida, kamera yaqinlashuvigacha), `from`…`to` — film ulushi.
   * Matnlar lug'atda (`houses.build.markers[key]`).
   */
  markers: [
    { key: "mixer", x: 0.355, y: 0.455, from: 0, to: 0.065 },
    { key: "crane", x: 0.468, y: 0.17, from: 0.27, to: 0.365 },
    { key: "workers", x: 0.51, y: 0.45, from: 0.27, to: 0.365 },
    { key: "pump", x: 0.4, y: 0.52, from: 0.375, to: 0.47 },
    { key: "pour", x: 0.58, y: 0.19, from: 0.375, to: 0.47 },
    { key: "strip", x: 0.453, y: 0.39, from: 0.675, to: 0.77 },
    { key: "wall", x: 0.7, y: 0.38, from: 0.675, to: 0.77 },
    { key: "family", x: 0.43, y: 0.49, from: 0.9, to: 1.01 },
  ] satisfies FilmMarker[],
};

/** Film ustidagi yorliq: kadrdagi nuqta va u ko'rinadigan film oralig'i. */
export interface FilmMarker {
  key: string;
  x: number;
  y: number;
  from: number;
  to: number;
}

export interface FilmMarkerLabel extends FilmMarker {
  title: string;
  text: string;
}

/** Kamera kadr markaziga `push` ulushda yaqinlashgan filmda nuqtaning film ulushi `f` dagi o'rni. */
export function markerPoint(
  x: number,
  y: number,
  push: number,
  f: number,
): { x: number; y: number } {
  const z = 1 + push * Math.min(Math.max(f, 0), 1);
  return { x: 0.5 + (x - 0.5) * z, y: 0.5 + (y - 0.5) * z };
}

/** Yorliq shaffofligi: `from`…`to` oralig'ida 1, chetlarida `ramp` uzunlikda yumshoq. */
export function markerOpacity(f: number, from: number, to: number, ramp = 0.012): number {
  const a = Math.min(Math.max((f - from) / ramp, 0), 1);
  const b = Math.min(Math.max((to - f) / ramp, 0), 1);
  return Math.min(a, b);
}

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
 *  - `lite`   — har 2-kadr (har qanday telefon, xotirasi kam qurilma, 3G) — hajm va decode ikki
 *    baravar kam; kadrlar orasidagi aralashtirish (blend) farqni sezdirmaydi;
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
  /**
   * `navigator.connection.downlink` (Mbit/s, brauzer bahosi). `effectiveType` asosan kechikishga
   * (RTT) qaraydi: 0,45 Mbit/s aloqa ham "4g" deb ko'rsatilishi mumkin — shuning uchun alohida.
   */
  downlinkMbps?: number;
}

/** Shundan sekin aloqada faqat eskiz (har 8-kadr): 1 Mbit/s da 9 MB film ~1,5 daqiqa yuklanadi. */
export const SKETCH_BELOW_MBPS = 1;
/** Shundan sekin aloqada har 2-kadr. */
export const LITE_BELOW_MBPS = 2;

export function filmTier(hints: FilmHints): FilmTier {
  const net = hints.effectiveType;
  const mbps = hints.downlinkMbps;
  const known = typeof mbps === "number" && Number.isFinite(mbps) && mbps > 0;
  if (hints.saveData || hints.reducedMotion || net === "slow-2g" || net === "2g") return "sketch";
  if (known && mbps < SKETCH_BELOW_MBPS) return "sketch";
  // Telefon (tor ekran) — doim `lite`: "kuchli" telefonda ham 300+ kadrni decode qilish scroll'ni
  // qotiradi, mobil trafik ham qimmat
  if (net === "3g" || (hints.memoryGb ?? 8) <= 4 || hints.narrow) return "lite";
  if (known && mbps < LITE_BELOW_MBPS) return "lite";
  return "full";
}

/**
 * Foydalanuvchi hech narsa qilmasa ham (bir necha soniya jimlikdan keyin) film eskizi yuklana
 * boshlasinmi. Faqat `full` darajada (kompyuter, yaxshi aloqa): telefon va sekin aloqada kadrlar
 * faqat haqiqiy harakatdan (scroll, teginish, klaviatura) keyin — sahifani ochib qo'ygan odamning
 * trafigi va birinchi ekran tezligi filmga sarflanmasin.
 */
export function filmAutoStart(tier: FilmTier): boolean {
  return tier === "full";
}

/**
 * 3D ko'rgich (WebGL, three.js) o'zi yuklansinmi: faqat `full` darajadagi qurilmada (kompyuter).
 * Telefon, kam xotira, sekin tarmoq yoki trafikni tejashda — statik namuna va "3D ko'rinishni
 * ochish" tugmasi (CLAUDE.md 9.4): three.js'ni o'zi yuklash telefonda sahifani bir soniyaga qotiradi.
 */
export function viewerAutoLoad(hints: FilmHints): boolean {
  return filmTier(hints) === "full";
}

/** Daraja → kadrlar qadami (`loadOrder` ning `minStep` i). */
export const FILM_TIER_STEP: Record<FilmTier, number> = { full: 1, lite: 2, sketch: 8 };

/**
 * Haqiqiy tezlikka qarab zichlik: eskiz kadrlari qanchalik tez kelganidan (bayt / ms ≈ KB/s)
 * keyingi kadrlar qadami. Sekin aloqada 300 kadrning hammasini kutish o'rniga har 2- yoki 4-kadr
 * yuklanadi — film butun uzunligi bo'ylab tezroq "to'ladi" va scroll'da qotmaydi
 * (oraliq kadrlar qo'shni kadrlarni aralashtirib chiziladi). `baseStep` dan zichroq bo'lmaydi.
 */
export function densityStep(bytesPerMs: number | null, baseStep: number): number {
  if (bytesPerMs === null || !Number.isFinite(bytesPerMs)) return baseStep;
  if (bytesPerMs < 120) return Math.max(baseStep, 4);
  if (bytesPerMs < 350) return Math.max(baseStep, 2);
  return baseStep;
}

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
