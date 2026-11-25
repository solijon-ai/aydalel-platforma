/**
 * Protsedurali tosh vizuallari uchun sof funksiyalar (server/brauzerda bir xil, testlanadi):
 * barqaror (seed) tasodif, granit donalari, mahsulot → tosh rangi, "Bitta tosh hikoyasi"
 * bosqichlari va yotqizish (plitka) sxemasi. Chizish — `graniteTexture.ts` (faqat brauzer).
 */

// ---------------------------------------------------------------- matematika

export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(Math.max(value, min), max);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** `s` qiymati `[a, b]` oralig'ida 0 → 1 (silliq). */
export function segment(s: number, a: number, b: number): number {
  return smoothstep(a, b, s);
}

// ---------------------------------------------------------------- barqaror tasodif

/** mulberry32: bir xil `seed` → bir xil ketma-ketlik (Math.random ishlatilmaydi). */
export function createRng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a: satr → 32 bitli son (masalan, artikul bo'yicha naqsh). */
export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// ---------------------------------------------------------------- ranglar

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function hexToRgb(hex: string): [number, number, number] {
  const safe = HEX_RE.test(hex) ? hex : "#808080";
  return [
    Number.parseInt(safe.slice(1, 3), 16),
    Number.parseInt(safe.slice(3, 5), 16),
    Number.parseInt(safe.slice(5, 7), 16),
  ];
}

/** Ikki rangni aralashtirish: `t = 0` → `a`, `t = 1` → `b`. */
export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const k = clamp(t);
  return `#${ca
    .map((c, i) =>
      Math.round(lerp(c, cb[i] ?? c, k))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export interface StonePalette {
  /** Asosiy (dala feldshpati) rangi. */
  base: string;
  /** Qora slyuda donalari. */
  dark: string;
  /** Oq / och kristallar. */
  light: string;
  /** Oraliq (kvars) donalari. */
  mid: string;
}

export function paletteFrom(color: string, speckle: string): StonePalette {
  return {
    base: color,
    dark: mixHex(speckle, "#000000", 0.35),
    light: mixHex(color, "#f4f1ec", 0.72),
    mid: mixHex(color, speckle, 0.35),
  };
}

// ---------------------------------------------------------------- granit donalari

export interface Grain {
  /** Ko'pburchak uchlari: [x0, y0, x1, y1, ...] (teksturaning piksellarida). */
  points: number[];
  color: string;
  alpha: number;
}

export interface Cloud {
  x: number;
  y: number;
  r: number;
  color: string;
  alpha: number;
}

export interface GraniteSpec {
  seed: number;
  /** Teksturaning tomoni (px). */
  size: number;
  /** O'rtacha dona radiusi (px). */
  grain: number;
  palette: StonePalette;
}

export interface GranitePlan {
  clouds: Cloud[];
  grains: Grain[];
}

function crystal(rng: () => number, x: number, y: number, r: number): number[] {
  const sides = 4 + Math.floor(rng() * 4);
  const turn = rng() * Math.PI * 2;
  const stretch = 0.6 + rng() * 0.8;
  const points: number[] = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = turn + (i / sides) * Math.PI * 2 + (rng() - 0.5) * 0.6;
    const radius = r * (0.65 + rng() * 0.5);
    points.push(x + Math.cos(angle) * radius * stretch, y + Math.sin(angle) * radius);
  }
  return points;
}

/**
 * Granit "rejasi": yumshoq dog'lar (bulutlar) + kristall donalar. Natija faqat `seed`ga bog'liq —
 * server va brauzerda bir xil, testda tekshiriladi. Koordinatalar `[0, size)` ichida; chizuvchi
 * chetdagi donalarni qarama-qarshi tomonga ham chizadi (tekstura uzluksiz takrorlanadi).
 */
export function granitePlan({ seed, size, grain, palette }: GraniteSpec): GranitePlan {
  const rng = createRng(seed);
  const r = Math.max(grain, 0.5);
  const area = size * size;
  const clouds: Cloud[] = [];
  const cloudCount = 14 + Math.floor(rng() * 8);
  for (let i = 0; i < cloudCount; i += 1) {
    clouds.push({
      x: rng() * size,
      y: rng() * size,
      r: size * (0.12 + rng() * 0.28),
      color: rng() < 0.5 ? palette.light : palette.dark,
      alpha: 0.05 + rng() * 0.09,
    });
  }

  const grains: Grain[] = [];
  const unit = Math.PI * r * r;
  // Oraliq (kvars) donalari — fonni "kristall" qiladi
  const midCount = Math.round((area * 1.15) / unit);
  for (let i = 0; i < midCount; i += 1) {
    grains.push({
      points: crystal(rng, rng() * size, rng() * size, r * (0.7 + rng() * 0.9)),
      color: rng() < 0.5 ? palette.mid : mixHex(palette.base, palette.light, 0.25),
      alpha: 0.25 + rng() * 0.35,
    });
  }
  // Oq kristallar
  const lightCount = Math.round((area * 0.22) / unit);
  for (let i = 0; i < lightCount; i += 1) {
    grains.push({
      points: crystal(rng, rng() * size, rng() * size, r * (0.45 + rng() * 0.7)),
      color: palette.light,
      alpha: 0.3 + rng() * 0.4,
    });
  }
  // Qora slyuda: to'dalar bo'lib joylashadi
  const clusters = Math.round((area * 0.09) / (unit * 5));
  for (let i = 0; i < clusters; i += 1) {
    const cx = rng() * size;
    const cy = rng() * size;
    const pieces = 2 + Math.floor(rng() * 6);
    for (let j = 0; j < pieces; j += 1) {
      grains.push({
        points: crystal(
          rng,
          cx + (rng() - 0.5) * r * 3,
          cy + (rng() - 0.5) * r * 3,
          r * (0.3 + rng() * 0.55),
        ),
        color: palette.dark,
        alpha: 0.7 + rng() * 0.28,
      });
    }
  }
  // Mayda chang
  const dust = Math.round(area / (r * r * 6));
  for (let i = 0; i < dust; i += 1) {
    grains.push({
      points: crystal(rng, rng() * size, rng() * size, r * 0.18 + 0.4),
      color: rng() < 0.6 ? palette.dark : palette.light,
      alpha: 0.35 + rng() * 0.4,
    });
  }
  return { clouds, grains };
}

// ---------------------------------------------------------------- mahsulot → tosh ko'rinishi

export interface StoneVariant {
  name: string;
  color: string;
  speckle: string;
  code?: string;
}

interface StoneAttribute {
  key: string;
  value: unknown;
  raw: unknown;
}

export interface StoneSource {
  sku: string;
  attributes: StoneAttribute[];
}

const NEUTRAL: StoneVariant = { name: "", color: "#9a978f", speckle: "#4f4d48" };

function normalize(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
        .toLowerCase()
        .replace(/[\s'ʻ’`_-]+/g, "")
    : "";
}

/**
 * Mahsulot atributlaridan (`stone_type`) tosh rangi: sozlamadagi variantlar (kod yoki nom bo'yicha).
 * Topilmasa — neytral (beton/kulrang). `grade = b` bo'lsa biroz ochroq (rang farqi ko'proq).
 */
export function stoneLook(
  product: StoneSource,
  variants: StoneVariant[],
): { color: string; speckle: string; seed: number } {
  const attr = (key: string) => product.attributes.find((a) => a.key === key);
  const stone = attr("stone_type");
  const keys = stone ? [normalize(stone.raw), normalize(stone.value)].filter(Boolean) : [];
  const variant =
    variants.find((v) => keys.includes(normalize(v.code)) || keys.includes(normalize(v.name))) ??
    NEUTRAL;
  const grade = normalize(attr("grade")?.raw);
  const color = grade === "b" ? mixHex(variant.color, "#d8d2c8", 0.3) : variant.color;
  return { color, speckle: variant.speckle, seed: hashString(product.sku) };
}

// ---------------------------------------------------------------- hikoya bosqichlari

export interface StoryFrame {
  /** Uzluksiz holat: 0 → birinchi bosqich, `stages - 1` → oxirgisi. */
  x: number;
  /** Sahna holati: bosqich o'rtasida to'xtab turadi (o'qish uchun), o'tishlarda harakatlanadi. */
  s: number;
  /** Faol bosqich (matn). */
  index: number;
}

/**
 * Aylantirish (scroll) → sahna holati. `progress` — bosqichlar ro'yxatining "o'qish chizig'i"dan
 * o'tgan ulushi (0…1). Har bosqich ro'yxatning teng qismini egallaydi; uning markazida `x` butun son.
 * `reduced` (prefers-reduced-motion): faqat butun bosqichlar (statik kadrlar), oraliq harakatsiz.
 */
export function storyFrame(progress: number, stages: number, reduced = false): StoryFrame {
  const last = Math.max(stages - 1, 0);
  const x = clamp(progress * stages - 0.5, 0, last);
  const index = clamp(Math.round(x), 0, last);
  if (reduced) return { x: index, s: index, index };
  const base = Math.floor(x);
  const s = Math.min(base + smoothstep(0.22, 0.78, x - base), last);
  return { x, s, index };
}

// ---------------------------------------------------------------- yotqizish sxemasi

export interface PavingTile {
  /** Markazga nisbatan (maydon markazi = 0, 0). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Markazdan uzoqlik bo'yicha tartib: 0 (markaz) … 1 (chet). */
  order: number;
  /** Ichki maydon (birinchi yotqiziladigan) plitkami. */
  inner: boolean;
}

/**
 * "Yugurik" (running bond) yotqizish: toq qatorlar yarim plitkaga suriladi, chetlari yarim plitka.
 * `innerCols × innerRows` — markazdagi birinchi bosqich maydoni (plitka o'lchamida).
 */
export function pavingLayout(
  cols: number,
  rows: number,
  tileW: number,
  tileH: number,
  innerCols = cols,
  innerRows = rows,
): PavingTile[] {
  const width = cols * tileW;
  const height = rows * tileH;
  const tiles: PavingTile[] = [];
  for (let row = 0; row < rows; row += 1) {
    const offset = row % 2 === 1 ? tileW / 2 : 0;
    let left = 0;
    while (left < width - 0.001) {
      const w = left === 0 && offset ? offset : Math.min(tileW, width - left);
      const cx = left + w / 2 - width / 2;
      const cy = row * tileH + tileH / 2 - height / 2;
      tiles.push({ x: cx, y: cy, w, h: tileH, order: 0, inner: false });
      left += w;
    }
  }
  // Plitka markazi ichki maydonda bo'lsa — ichki
  const halfW = (innerCols * tileW) / 2;
  const halfH = (innerRows * tileH) / 2;
  const maxDist = Math.hypot(width / 2, height / 2) || 1;
  for (const tile of tiles) {
    tile.inner = Math.abs(tile.x) < halfW && Math.abs(tile.y) < halfH;
    tile.order = clamp(Math.hypot(tile.x, tile.y) / maxDist);
  }
  return tiles;
}
