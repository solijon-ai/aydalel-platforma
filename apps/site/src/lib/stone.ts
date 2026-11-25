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

// ---------------------------------------------------------------- ishlov (PBR)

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

/** Ikki ishlov orasidagi silliq o'tish (sahnada yuza asta o'zgaradi). */
export function mixParams(a: FinishParams, b: FinishParams, t: number): FinishParams {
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
