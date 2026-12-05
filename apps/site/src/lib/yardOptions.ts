/**
 * "Mening uyim" kalkulyatori uchun katalogdan tanlovlar (server'da tayyorlanadi):
 *  - bruschatka oilalari — m² bilan sotiladigan, o'lchami (yuzasi) ma'lum mahsulotlar;
 *  - bordyurlar — metr (yoki dona) bilan sotiladigan, uzunligi ma'lum `curb` mahsulotlari.
 * Narx — kompaniya valyutasida (bo'lmasa birinchisi); narxsiz mahsulot ham tanlanadi
 * ("narx so'rov bo'yicha").
 */

import { pickPrice } from "./content";
import {
  curbGeometry,
  groupFamilies,
  paverGeometry,
  type Dimensions,
  type VariantSource,
} from "./variants";

export interface YardProduct {
  sku: string;
  name: string;
  label: string;
  unit: string | null;
  dims: Dimensions;
  colorKey: string | null;
  sizeKey: string | null;
  colorHex: string | null;
  price: { currency: string; amount: string } | null;
  /** Plitka uzunligi / eni (chizma uchun). */
  ratio: number;
}

export interface YardFamily {
  key: string;
  name: string;
  colors: { key: string; label: string; hex: string }[];
  sizes: { key: string; label: string }[];
  variants: YardProduct[];
}

const CURB_RE = /curb|bordyur|бордюр|kerb/i;

function ratioOf(dims: Dimensions): number {
  const [a = 1, b = 1] = [...dims.mm].sort((x, y) => y - x);
  return b > 0 ? a / b : 1;
}

export function yardOptions(
  catalog: VariantSource[],
  currency: string,
): { pavers: YardFamily[]; curbs: YardProduct[] } {
  const curbs: YardProduct[] = [];
  const paverSources: VariantSource[] = [];
  for (const product of catalog) {
    const isCurb =
      CURB_RE.test(product.category ?? "") || (product.unit === "m" && CURB_RE.test(product.name));
    if (isCurb) {
      const families = groupFamilies([product]);
      const variant = families[0]?.variants[0];
      if (
        variant?.dims &&
        curbGeometry(variant.dims) &&
        (product.unit === "m" || product.unit === "pcs")
      ) {
        curbs.push({
          sku: product.sku,
          name: product.name,
          label: product.name,
          unit: product.unit,
          dims: variant.dims,
          colorKey: null,
          sizeKey: null,
          colorHex: null,
          price: pickPrice(product.price_from, currency),
          ratio: ratioOf(variant.dims),
        });
      }
      continue;
    }
    if (product.unit === "m2") paverSources.push(product);
  }
  const pavers: YardFamily[] = [];
  for (const family of groupFamilies(paverSources)) {
    const variants: YardProduct[] = [];
    for (const v of family.variants) {
      if (!v.dims || !paverGeometry(v.dims)) continue;
      variants.push({
        sku: v.product.sku,
        name: v.product.name,
        label: v.label,
        unit: v.product.unit,
        dims: v.dims,
        colorKey: v.colorKey,
        sizeKey: v.sizeKey,
        colorHex: v.colorHex,
        price: pickPrice(v.product.price_from, currency),
        ratio: ratioOf(v.dims),
      });
    }
    if (!variants.length) continue;
    const keys = new Set(variants.map((v) => v.sku));
    const kept = family.variants.filter((v) => keys.has(v.product.sku));
    pavers.push({
      key: family.key,
      name: family.name,
      colors: family.colors.filter((c) => kept.some((v) => v.colorKey === c.key)),
      sizes: family.sizes.filter((s) => kept.some((v) => v.sizeKey === s.key)),
      variants,
    });
  }
  return { pavers, curbs };
}
