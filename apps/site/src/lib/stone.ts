/**
 * Tosh vizuallari uchun sof funksiyalar (server/brauzerda bir xil, testlanadi): matematika,
 * mahsulot → haqiqiy tekstura (PBR) tanlash, "Kondan obyektgacha" kino sahnasining aylantirish
 * (scroll) xaritasi va ishlov (silliqlangan → termo → matlangan) material parametrlari.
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

/** Kino uslubidagi silliq tezlanish/sekinlanish (easeInOutCubic). */
export function easeInOut(t: number): number {
  const k = clamp(t);
  return k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
}

// ---------------------------------------------------------------- ranglar

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function hexToRgb(hex: string): [number, number, number] {
  const safe = HEX_RE.test(hex) ? hex : "#808080";
  return [
    Number.parseInt(safe.slice(1, 3), 16),
    Number.parseInt(safe.slice(3, 5), 16),
    Number.parseInt(safe.slice(5, 7), 16),
  ];
}

/** Nisbiy yorqinlik (sRGB, 0…1) — taxminiy, faqat "och/qorong'i" tanlash uchun. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

// ---------------------------------------------------------------- teksturalar

/**
 * Haqiqiy granit teksturalari (CC0, `public/media/tex`): `ks` — ko'k-kulrang, `bd` — qora.
 * O'rtacha rangi tekstura faylidan o'lchangan (tusni moslash uchun).
 */
export const GRANITE_TEXTURES = {
  ks: {
    map: "/media/tex/granite-ks.webp",
    thumb: "/media/tex/granite-ks-sm.webp",
    mean: "#85929e",
  },
  bd: {
    map: "/media/tex/granite-bd.webp",
    thumb: "/media/tex/granite-bd-sm.webp",
    mean: "#313539",
  },
} as const;

export const GRANITE_NORMAL = "/media/tex/granite-nor.webp";
export const GRANITE_ROUGHNESS = "/media/tex/granite-rough.webp";

export const PAVING_TEXTURES = {
  map: "/media/tex/paving.webp",
  thumb: "/media/tex/paving-sm.webp",
  normal: "/media/tex/paving-nor.webp",
  roughness: "/media/tex/paving-rough.webp",
} as const;

export type GraniteKey = keyof typeof GRANITE_TEXTURES;

export interface GraniteLook {
  texture: GraniteKey;
  /** Teksturaga ko'paytiriladigan sRGB koeffitsiyentlar (1 — o'zgarishsiz). */
  tint: [number, number, number];
}

/**
 * Sozlamadagi rang (variant) → eng yaqin haqiqiy tekstura + tus. Qorong'i rang — qora granit,
 * qolgani — ko'k-kulrang; farq yumshoq (ildiz) koeffitsiyent bilan beriladi, shuning uchun
 * "B nav" kabi och variant ham haqiqiy donali tosh bo'lib qoladi.
 */
export function graniteLook(color: string): GraniteLook {
  const texture: GraniteKey = luminance(color) < 0.22 ? "bd" : "ks";
  const target = hexToRgb(color);
  const mean = hexToRgb(GRANITE_TEXTURES[texture].mean);
  const tint = target.map((c, i) => {
    const ratio = Math.sqrt(Math.max(c, 1) / Math.max(mean[i] ?? 128, 1));
    return Math.round(clamp(ratio, 0.6, 1.6) * 1000) / 1000;
  }) as [number, number, number];
  return { texture, tint };
}

// ---------------------------------------------------------------- mahsulot → yuza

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
  category?: string | null;
  unit?: string | null;
  attributes: StoneAttribute[];
}

export type SurfaceKind = "ks" | "bd" | "paving" | "plain";

export interface StoneSurface {
  /** Qaysi haqiqiy tekstura: granit (ko'k/qora), bruschatka yoki neytral (bordyur, blok). */
  kind: SurfaceKind;
  /** Yaltiroq (silliqlangan) yoki xira (termo, matlangan, arralangan). */
  gloss: boolean;
  /** CSS `filter` (B nav — ochroq, neytral — rangsizroq); bo'sh — o'zgarishsiz. */
  filter: string;
  /** Tosh turi sozlamadagi variantlardan biriga mos keldimi. */
  matched: boolean;
}

function normalize(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
        .toLowerCase()
        .replace(/[\s'ʻ’`_-]+/g, "")
    : "";
}

/** Mahsulot `stone_type` atributiga mos variant (kod yoki nom bo'yicha). */
export function matchVariant<T extends StoneVariant>(
  product: StoneSource,
  variants: T[],
): T | undefined {
  const stone = product.attributes.find((a) => a.key === "stone_type");
  const keys = stone ? [normalize(stone.raw), normalize(stone.value)].filter(Boolean) : [];
  if (!keys.length) return undefined;
  return variants.find((v) => keys.includes(normalize(v.code)) || keys.includes(normalize(v.name)));
}

/**
 * Galereyadagi namuna yuzasi: bruschatka kategoriyasi — tosh yo'lak teksturasi; metr bilan
 * sotiladigan (bordyur, polosa) va tosh turi noma'lum mahsulotlar — neytral granit; qolgani —
 * variant rangiga eng yaqin granit. Ishlov `finish` atributidan.
 */
export function stoneSurface(product: StoneSource, variants: StoneVariant[]): StoneSurface {
  const attr = (key: string) => product.attributes.find((a) => a.key === key);
  const finish = normalize(attr("finish")?.raw);
  const gloss = finish === "polished";
  const lighter = normalize(attr("grade")?.raw) === "b";
  const variant = matchVariant(product, variants);
  let kind: SurfaceKind;
  if (normalize(product.category) === "paving") kind = "paving";
  else if (!variant || product.unit === "m") kind = "plain";
  else kind = graniteLook(variant.color).texture;
  const filters: string[] = [];
  if (kind === "plain") filters.push("saturate(0.35)", "brightness(1.06)");
  if (lighter) filters.push("brightness(1.16)", "saturate(0.7)");
  // Termo / bujarda: yuza oqaradi va rangi so'nadi (3D'dagi ishlov bilan bir xil yo'nalishda)
  if (finish === "flamed" || finish === "bushhammered") {
    filters.push("brightness(1.1)", "saturate(0.8)");
  }
  return { kind, gloss, filter: filters.join(" "), matched: Boolean(variant) };
}

// ---------------------------------------------------------------- kino sahnasi (scroll)

export interface CinemaFrame {
  /** Hozirgi (asosiy) bosqich: to'liq ko'rinib turgan yoki chiqib ketayotgan. */
  stage: number;
  /** Bosqich ichidagi "turish" qismining ulushi (0…1): 3D ishlov/kamera shu bilan yuradi. */
  dwell: number;
  /** Keyingi bosqichga o'tish (parda) ulushi (0…1), silliqlangan. 0 — o'tish yo'q. */
  wipe: number;
  /** Matn va navigatsiya uchun faol bosqich (o'tish yarmidan keyin — keyingisi). */
  index: number;
}

/**
 * Aylantirish ulushi (0…1) → kino kadri. Har bosqich `weights[i]` uzunlikdagi "turish" va
 * (oxirgisidan tashqari) `transition` uzunlikdagi o'tishdan iborat. `reduced` — faqat butun
 * bosqichlar (statik kadrlar, oraliq harakat yo'q).
 */
export function cinemaFrame(
  progress: number,
  weights: number[],
  transition = 0.6,
  reduced = false,
): CinemaFrame {
  const count = weights.length;
  if (!count) return { stage: 0, dwell: 0, wipe: 0, index: 0 };
  const dwells = weights.map((w) => Math.max(w, 0.01));
  const total = dwells.reduce((sum, w) => sum + w, 0) + transition * (count - 1);
  let u = clamp(progress) * total;
  for (let i = 0; i < count; i += 1) {
    const dwell = dwells[i] ?? 1;
    const last = i === count - 1;
    if (u <= dwell || last) {
      const d = clamp(u / dwell);
      return reduced
        ? { stage: i, dwell: 0, wipe: 0, index: i }
        : { stage: i, dwell: d, wipe: 0, index: i };
    }
    u -= dwell;
    if (u < transition) {
      const raw = u / transition;
      if (reduced) {
        const next = raw < 0.5 ? i : i + 1;
        return { stage: next, dwell: 0, wipe: 0, index: next };
      }
      return { stage: i, dwell: 1, wipe: easeInOut(raw), index: raw < 0.5 ? i : i + 1 };
    }
    u -= transition;
  }
  return { stage: count - 1, dwell: 1, wipe: 0, index: count - 1 };
}

export interface LayerState {
  visible: boolean;
  /** Parda: 1 — to'liq ochiq, 0…1 — kirayotgan kadrning pastki qismi ko'rinadi. */
  reveal: number;
  /** Kadr ichidagi masshtab ("kamera itarilishi"). */
  scale: number;
  /** Chiqib ketayotgan kadrning qorayishi (0…1). */
  dim: number;
}

/**
 * Bitta qatlam (`first…last` bosqichlarni ko'rsatadi) uchun kadr holati: oldingi bosqichdan
 * o'tishda pastdan "parda" bilan ochiladi (o'zi biroz kattaroqdan 1 ga keladi), o'z bosqichida
 * sekin yaqinlashadi (`push`), keyingisiga o'tishda kattalashib qorayadi.
 */
export function layerState(f: CinemaFrame, first: number, last = first, push = true): LayerState {
  if (f.stage === first - 1 && f.wipe > 0) {
    return { visible: true, reveal: f.wipe, scale: 1.14 - 0.14 * f.wipe, dim: 0 };
  }
  if (f.stage >= first && f.stage < last) return { visible: true, reveal: 1, scale: 1, dim: 0 };
  if (f.stage === last) {
    const drift = push ? 0.035 * f.dwell : 0;
    return { visible: true, reveal: 1, scale: 1 + drift + 0.08 * f.wipe, dim: 0.7 * f.wipe };
  }
  return { visible: false, reveal: 0, scale: 1, dim: 0 };
}

// ---------------------------------------------------------------- ishlov (PBR)

export type FinishCode = "polished" | "flamed" | "honed";

export const STORY_FINISHES: FinishCode[] = ["polished", "flamed", "honed"];

export interface FinishParams {
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  normalScale: number;
  envIntensity: number;
  /** Rang koeffitsiyenti (termo — ochroq va rangsizroq). */
  tint: [number, number, number];
  sheen: number;
}

const POLISHED: FinishParams = {
  roughness: 0.06,
  clearcoat: 1,
  clearcoatRoughness: 0.03,
  normalScale: 0.12,
  envIntensity: 1.25,
  // Sayqallangan tosh to'qroq va rangliroq ko'rinadi ("ho'l" effekt)
  tint: [0.8, 0.85, 0.92],
  sheen: 0,
};
const HONED: FinishParams = {
  roughness: 0.45,
  clearcoat: 0.12,
  clearcoatRoughness: 0.45,
  normalScale: 0.45,
  envIntensity: 0.85,
  tint: [1.06, 1.06, 1.05],
  sheen: 0.35,
};
const SAWN: FinishParams = {
  roughness: 0.62,
  clearcoat: 0,
  clearcoatRoughness: 0.6,
  normalScale: 0.8,
  envIntensity: 0.7,
  tint: [1.08, 1.07, 1.05],
  sheen: 0.15,
};
const FLAMED: FinishParams = {
  roughness: 0.85,
  clearcoat: 0,
  clearcoatRoughness: 0.8,
  normalScale: 1.25,
  envIntensity: 0.6,
  tint: [1.14, 1.12, 1.08],
  sheen: 0,
};
const BUSH_HAMMERED: FinishParams = {
  roughness: 0.95,
  clearcoat: 0,
  clearcoatRoughness: 0.9,
  normalScale: 1.6,
  envIntensity: 0.55,
  tint: [1.3, 1.26, 1.2],
  sheen: 0,
};

export const FINISH_PRESETS: Record<string, FinishParams> = {
  polished: POLISHED,
  honed: HONED,
  sawn: SAWN,
  flamed: FLAMED,
  bush_hammered: BUSH_HAMMERED,
};

export function finishPreset(code: string): FinishParams {
  return FINISH_PRESETS[code] ?? SAWN;
}

function mixParams(a: FinishParams, b: FinishParams, t: number): FinishParams {
  return {
    roughness: lerp(a.roughness, b.roughness, t),
    clearcoat: lerp(a.clearcoat, b.clearcoat, t),
    clearcoatRoughness: lerp(a.clearcoatRoughness, b.clearcoatRoughness, t),
    normalScale: lerp(a.normalScale, b.normalScale, t),
    envIntensity: lerp(a.envIntensity, b.envIntensity, t),
    tint: a.tint.map((c, i) => lerp(c, b.tint[i] ?? c, t)) as [number, number, number],
    sheen: lerp(a.sheen, b.sheen, t),
  };
}

export interface FinishState {
  params: FinishParams;
  /** Yorliq uchun: eng og'ir ishlov (0 — silliqlangan, 1 — termo, 2 — matlangan). */
  index: number;
  /** Uchala ishlovning og'irligi (yorliqlarni almashtirish uchun). */
  weights: [number, number, number];
}

/**
 * 3-bosqich ichidagi ulush (0…1) → bitta plitaning ishlovi: silliqlangan → termo → matlangan.
 * Har ishlov o'z qismida to'xtab turadi, oralarida qisqa silliq o'tish.
 */
export function finishAt(t: number): FinishState {
  const k = clamp(t);
  const a = smoothstep(0.26, 0.4, k);
  const b = smoothstep(0.6, 0.74, k);
  const params = b > 0 ? mixParams(FLAMED, HONED, b) : mixParams(POLISHED, FLAMED, a);
  const weights: [number, number, number] = [1 - a, a - b, b];
  const index = weights.indexOf(Math.max(...weights));
  return { params, index, weights };
}
