/**
 * Mahsulot oilalari: bir xil mahsulotning rang va o'lcham variantlari bitta kartaga birlashadi
 * ("Bruschatka" → qizil / oq / qora / kulrang × 200×100×60 / 400×200×60). SKU'lar kodga
 * yozilmaydi — oila va o'qlar katalog ma'lumotidan aniqlanadi (ustuvorlik bilan):
 *   1. atributlar: `family`/`series`/`model`, `color`/`colour`, `color_hex`, `size`,
 *      `length_mm`/`width_mm`/`thickness_mm` (yoki `height_mm`);
 *   2. mahsulot nomidagi o'lcham ("200×100×60", "1200×2444 mm");
 *   3. SKU tuzilishi: birinchi bo'lak — oila, `200x100x60` — o'lcham, oxirgi harfli bo'lak — rang.
 * Birliksiz o'lcham: eng katta son ≥ 100 bo'lsa — mm, aks holda — sm (taxmin; aniq birlikni
 * atribut beradi). Hammasi sof funksiyalar (server va brauzerda bir xil, testlanadi).
 */

import { NEUTRAL_SWATCH, SWATCH_COLORS } from "./siteDefaults";

export interface VariantSource {
  sku: string;
  name: string;
  category: string | null;
  categoryName?: string | null;
  unit: string | null;
  attributes: { key: string; label?: string; value: unknown; raw: unknown }[];
  price_from: Record<string, string>;
  photos: string[];
}

export interface Dimensions {
  /** mm, kiritilgan tartibda (masalan, uzunlik × eni × qalinlik). */
  mm: number[];
  /** Birlik nomda/atributda aniq ko'rsatilmagan — taxmin qilingan. */
  assumedUnit: boolean;
  /** Ekrandagi yozuv: nomdagi ko'rinishda ("200×100×60"). */
  label: string;
}

export interface Variant<P extends VariantSource = VariantSource> {
  product: P;
  sizeKey: string | null;
  sizeLabel: string | null;
  dims: Dimensions | null;
  colorKey: string | null;
  colorLabel: string | null;
  colorHex: string | null;
  /** Variantni boshqalaridan ajratadigan qisqa yozuv (rang + o'lcham yoki qolgan so'zlar). */
  label: string;
  /** Nomdagi qavs ichidagi izoh ("ko'chma g'isht"). */
  note: string | null;
}

export interface ProductFamily<P extends VariantSource = VariantSource> {
  key: string;
  name: string;
  category: string | null;
  categoryName: string | null;
  unit: string | null;
  variants: Variant<P>[];
  colors: { key: string; label: string; hex: string }[];
  sizes: { key: string; label: string }[];
}

const SEP = "[×xX*хХ]";
const NUM = "(\\d+(?:[.,]\\d+)?)";
const DIMS_RE = new RegExp(
  `${NUM}\\s*${SEP}\\s*${NUM}(?:\\s*${SEP}\\s*${NUM})?(?:\\s*(mm|мм|sm|cm|см|m|м)\\b)?`,
  "u",
);
const SKU_SIZE_RE = /^\d+(?:[.,]\d+)?(?:[xX]\d+(?:[.,]\d+)?){1,2}$/;
const SKU_COLOR_RE = /^[A-Za-z]{2,12}$/;
const UNIT_WORD_RE = /^(mm|мм|sm|cm|см|m|м|kg|кг|t|т)[.,;]?$/iu;

function attr(product: VariantSource, ...keys: string[]) {
  return product.attributes.find((a) => keys.includes(a.key));
}

function toNum(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value.replace(",", ".")) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

function unitFactor(unit: string | undefined): number | null {
  if (!unit) return null;
  const u = unit.toLowerCase();
  if (u === "mm" || u === "мм") return 1;
  if (u === "sm" || u === "cm" || u === "см") return 10;
  if (u === "m" || u === "м") return 1000;
  return null;
}

function fmt(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** "200×100×60" (yoki "12x6x60 sm") → mm; birliksiz bo'lsa taxmin (≥ 100 → mm, aks holda sm). */
export function parseDimensions(text: string): Dimensions | null {
  const match = DIMS_RE.exec(text);
  if (!match) return null;
  const nums = [match[1], match[2], match[3]]
    .filter((v): v is string => Boolean(v))
    .map((v) => Number(v.replace(",", ".")));
  if (nums.some((n) => !Number.isFinite(n) || n <= 0)) return null;
  const explicit = unitFactor(match[4]);
  const factor = explicit ?? (Math.max(...nums) >= 100 ? 1 : 10);
  return {
    mm: nums.map((n) => Math.round(n * factor * 100) / 100),
    assumedUnit: explicit === null,
    label: nums.map(fmt).join("×"),
  };
}

/** Mahsulot o'lchami: atributlar → nom → SKU. */
export function productDimensions(product: VariantSource): Dimensions | null {
  const length = toNum(attr(product, "length_mm")?.raw ?? attr(product, "length_mm")?.value);
  const width = toNum(attr(product, "width_mm")?.raw ?? attr(product, "width_mm")?.value);
  const thick = toNum(
    attr(product, "thickness_mm", "height_mm")?.raw ??
      attr(product, "thickness_mm", "height_mm")?.value,
  );
  if (length && width) {
    const mm = thick ? [length, width, thick] : [length, width];
    return { mm, assumedUnit: false, label: mm.map(fmt).join("×") };
  }
  const size = attr(product, "size", "dimensions");
  for (const candidate of [size?.value, size?.raw]) {
    if (typeof candidate === "string") {
      const parsed = parseDimensions(candidate);
      if (parsed) return parsed;
    }
  }
  const fromName = parseDimensions(product.name);
  if (fromName) return fromName;
  const token = product.sku.split(/[-_\s/]+/).find((t) => SKU_SIZE_RE.test(t));
  return token ? parseDimensions(token) : null;
}

function skuTokens(sku: string): string[] {
  return sku.split(/[-_\s/]+/).filter(Boolean);
}

function stripName(name: string): string {
  return name
    .replace(new RegExp(DIMS_RE.source, "gu"), " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[,;]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

function capitalize(text: string): string {
  return text ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : text;
}

function noteOf(name: string): string | null {
  const match = /\(([^)]+)\)/.exec(name);
  return match?.[1]?.trim() || null;
}

/** Rang kodi/nomi → ekrandagi rang (faqat ko'rinish uchun). */
export function swatchHex(...candidates: (string | null | undefined)[]): string {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const key = candidate.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(key)) return key;
    const hit = SWATCH_COLORS[key];
    if (hit) return hit;
  }
  return NEUTRAL_SWATCH;
}

function familyKey(product: VariantSource): string {
  const explicit = attr(product, "family", "series", "model");
  const value = explicit ? String(explicit.raw ?? explicit.value ?? "").trim() : "";
  const category = product.category ?? "";
  if (value) return `${category}|attr:${value.toLowerCase()}`;
  const tokens = skuTokens(product.sku);
  // SKU bitta bo'lakdan iborat bo'lsa — mahsulot o'zi alohida oila
  if (tokens.length < 2) return `${category}|sku:${product.sku}`;
  return `${category}|${(tokens[0] ?? "").toUpperCase()}`;
}

function colorOf(product: VariantSource): { key: string; raw: string | null } | null {
  const color = attr(product, "color", "colour", "rang");
  if (color) {
    const raw = color.raw ?? color.value;
    if (typeof raw === "string" && raw.trim())
      return { key: raw.trim().toLowerCase(), raw: raw.trim() };
  }
  const tokens = skuTokens(product.sku);
  const last = tokens[tokens.length - 1];
  // Oxirgi harfli bo'lak faqat o'lchamdan keyin kelsa rang deb hisoblanadi (BRS-200x100x60-RED)
  const sizeIndex = tokens.findIndex((t) => SKU_SIZE_RE.test(t));
  if (
    tokens.length >= 3 &&
    last &&
    SKU_COLOR_RE.test(last) &&
    sizeIndex >= 0 &&
    sizeIndex < tokens.length - 1
  ) {
    return { key: last.toLowerCase(), raw: last };
  }
  return null;
}

/** Variant nomidagi boshqa variantlarda yo'q so'zlar (birlik so'zi oldingi songa qo'shiladi). */
function distinctWords(own: string[], others: string[][]): string[] {
  if (!others.length) return [];
  const common = (word: string) =>
    others.every((o) => o.some((w) => w.toLowerCase() === word.toLowerCase()));
  const result: string[] = [];
  own.forEach((word, i) => {
    if (!common(word)) result.push(word);
    else if (UNIT_WORD_RE.test(word) && i > 0 && result.at(-1) === own[i - 1])
      result.push(word.replace(/[.,;]$/, ""));
  });
  return result;
}

/** Katalog → oilalar (tartib — katalogdagi birinchi uchrash tartibi). */
export function groupFamilies<P extends VariantSource>(products: P[]): ProductFamily<P>[] {
  const groups = new Map<string, P[]>();
  for (const product of products) {
    const key = familyKey(product);
    const list = groups.get(key);
    if (list) list.push(product);
    else groups.set(key, [product]);
  }
  return Array.from(groups, ([key, members]) => buildFamily(key, members));
}

function buildFamily<P extends VariantSource>(key: string, members: P[]): ProductFamily<P> {
  const first = members[0] as P;
  const stripped = members.map((p) => words(stripName(p.name)));
  const commonWords = (stripped[0] ?? []).filter((word) =>
    stripped.every((list) => list.some((w) => w.toLowerCase() === word.toLowerCase())),
  );
  const single = members.length === 1;
  const name = single
    ? first.name
    : capitalize(
        commonWords.filter((w) => !UNIT_WORD_RE.test(w) && !/^[\d.,]+$/.test(w)).join(" "),
      ) ||
      first.categoryName ||
      first.name;

  const variants: Variant<P>[] = members.map((product, index) => {
    const dims = productDimensions(product);
    const color = colorOf(product);
    const own = stripped[index] ?? [];
    const leftover = single
      ? []
      : own.filter((w) => !commonWords.some((c) => c.toLowerCase() === w.toLowerCase()));
    const colorAttr = attr(product, "color", "colour", "rang");
    const colorLabel = color
      ? capitalize(
          (typeof colorAttr?.value === "string" && colorAttr.value.trim()) ||
            leftover.join(" ") ||
            color.raw ||
            "",
        ) || null
      : null;
    const hexAttr = attr(product, "color_hex");
    const colorHex = color
      ? swatchHex(
          typeof hexAttr?.raw === "string"
            ? hexAttr.raw
            : typeof hexAttr?.value === "string"
              ? hexAttr.value
              : null,
          color.key,
          colorLabel,
          ...leftover,
        )
      : null;
    const sizeLabel = dims?.label ?? null;
    const sizeKey = dims ? dims.mm.join("x") : null;
    const parts = [colorLabel, sizeLabel].filter((v): v is string => Boolean(v));
    const label = parts.length ? parts.join(" · ") : product.name;
    return {
      product,
      sizeKey,
      sizeLabel,
      dims,
      colorKey: color?.key ?? null,
      colorLabel,
      colorHex,
      label,
      note: noteOf(product.name),
    };
  });

  // O'lcham o'qi faqat oila ichida farq qilsa (DSP: bir xil 1200×2444, farq — qalinlik)
  const sizeKeys = new Set(variants.map((v) => v.sizeKey));
  const useSizes = sizeKeys.size > 1 && !sizeKeys.has(null);
  if (!useSizes && !single) {
    // O'lcham farq qilmaydi: variant — rang yoki nomdagi farqli so'zlar ("16 mm")
    const nameWords = variants.map((v) => words(v.product.name.replace(/[(),;]/g, " ")));
    variants.forEach((v, i) => {
      if (v.colorLabel) {
        v.label = v.colorLabel;
        return;
      }
      const own = nameWords[i] ?? [];
      const distinct = distinctWords(
        own,
        nameWords.filter((_, j) => j !== i),
      );
      v.label = distinct.join(" ") || v.product.name;
    });
  }
  const colors: ProductFamily<P>["colors"] = [];
  const sizes: ProductFamily<P>["sizes"] = [];
  for (const v of variants) {
    if (v.colorKey && v.colorLabel && !colors.some((c) => c.key === v.colorKey)) {
      colors.push({ key: v.colorKey, label: v.colorLabel, hex: v.colorHex ?? NEUTRAL_SWATCH });
    }
    if (useSizes && v.sizeKey && v.sizeLabel && !sizes.some((s) => s.key === v.sizeKey)) {
      sizes.push({ key: v.sizeKey, label: v.sizeLabel });
    }
  }
  if (!useSizes) for (const v of variants) v.sizeKey = null;
  return {
    key,
    name,
    category: first.category,
    categoryName: first.categoryName ?? null,
    unit: first.unit,
    variants,
    colors,
    sizes,
  };
}

/** Oila ichida tanlangan rang/o'lchamga eng mos variant. */
export function pickVariant<P extends VariantSource>(
  family: ProductFamily<P>,
  want: { colorKey?: string | null; sizeKey?: string | null },
): Variant<P> | undefined {
  const { variants } = family;
  const exact = variants.find(
    (v) =>
      (want.colorKey === undefined || v.colorKey === want.colorKey) &&
      (want.sizeKey === undefined || v.sizeKey === want.sizeKey),
  );
  if (exact) return exact;
  if (want.colorKey !== undefined) {
    const byColor = variants.find((v) => v.colorKey === want.colorKey);
    if (byColor) return byColor;
  }
  if (want.sizeKey !== undefined) {
    const bySize = variants.find((v) => v.sizeKey === want.sizeKey);
    if (bySize) return bySize;
  }
  return variants[0];
}

/** Oila ichida variant bormi (chip'ni "mavjud emas" deb belgilash uchun). */
export function hasVariant(
  family: ProductFamily,
  colorKey: string | null,
  sizeKey: string | null,
): boolean {
  return family.variants.some(
    (v) =>
      (colorKey === null || v.colorKey === colorKey) && (sizeKey === null || v.sizeKey === sizeKey),
  );
}

/**
 * Yuza (m²) bo'yicha sotiladigan plitka: yuqori yuza — ikki katta o'lcham, qalinlik — eng kichigi.
 * Bordyur (metr): uzunlik — eng katta o'lcham, kesim — qolgan ikkitasi.
 */
export function paverGeometry(
  dims: Dimensions | null,
): { faceMm2: number; thicknessMm: number | null } | null {
  if (!dims || dims.mm.length < 2) return null;
  const sorted = [...dims.mm].sort((a, b) => b - a);
  const [a = 0, b = 0, c] = sorted;
  if (a <= 0 || b <= 0) return null;
  return { faceMm2: a * b, thicknessMm: c ?? null };
}

export function curbGeometry(
  dims: Dimensions | null,
): { lengthMm: number; sectionMm2: number | null } | null {
  if (!dims || dims.mm.length < 2) return null;
  const sorted = [...dims.mm].sort((a, b) => b - a);
  const [length = 0, b = 0, c] = sorted;
  if (length <= 0) return null;
  return { lengthMm: length, sectionMm2: c ? b * c : null };
}

/** 1 m² dagi dona (geometriya: 1 / (eni × bo'yi), chok hisobga olinmagan). */
export function piecesPerM2(dims: Dimensions | null): number | null {
  const geometry = paverGeometry(dims);
  return geometry ? 1_000_000 / geometry.faceMm2 : null;
}
