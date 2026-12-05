/**
 * Katalog oilasi → mijoz komponentlari uchun oddiy ma'lumot (server'da tayyorlanadi: narx matni,
 * surat manzili, kategoriya surati). Brauzerga faqat keraklisi ketadi.
 */

import { priceFromText } from "@/components/ProductCard";

import type { Product, SiteProfile } from "./api";
import { mediaUrl } from "./config";
import { photoUrl } from "./content";
import type { Dictionary } from "./i18n";
import type { Locale } from "./i18n/locales";
import { productFallbackImage, type PedestalImage } from "./media";
import { groupFamilies, paverGeometry, type ProductFamily } from "./variants";

export interface VariantView {
  sku: string;
  href: string;
  name: string;
  label: string;
  colorKey: string | null;
  colorLabel: string | null;
  colorHex: string | null;
  sizeKey: string | null;
  sizeLabel: string | null;
  note: string | null;
  priceText: string | null;
  photos: string[];
  fallback: PedestalImage | null;
  availability: Product["availability"];
  /** Plitka uzunligi / eni (terish sxemasi uchun); o'lcham noma'lum — `null`. */
  ratio: number | null;
}

export interface FamilyView {
  key: string;
  name: string;
  categoryName: string | null;
  colors: ProductFamily["colors"];
  sizes: ProductFamily["sizes"];
  variants: VariantView[];
}

export function productHref(lang: Locale, sku: string): string {
  return `/${lang}/products/${encodeURIComponent(sku)}`;
}

export function familyView(
  family: ProductFamily<Product>,
  ctx: { lang: Locale; dict: Dictionary; currency: string; profile: SiteProfile | null },
): FamilyView {
  return {
    key: family.key,
    name: family.name,
    categoryName: family.categoryName,
    colors: family.colors,
    sizes: family.sizes,
    variants: family.variants.map((v) => {
      const photos = v.product.photos
        .map((p) => photoUrl(p, mediaUrl))
        .filter((u): u is string => Boolean(u));
      const geometry = paverGeometry(v.dims);
      const sorted = v.dims ? [...v.dims.mm].sort((a, b) => b - a) : [];
      return {
        sku: v.product.sku,
        href: productHref(ctx.lang, v.product.sku),
        name: v.product.name,
        label: v.label,
        colorKey: v.colorKey,
        colorLabel: v.colorLabel,
        colorHex: v.colorHex,
        sizeKey: v.sizeKey,
        sizeLabel: v.sizeLabel,
        note: v.note,
        priceText: priceFromText(v.product, ctx.currency, ctx.lang, ctx.dict),
        photos,
        fallback: photos.length
          ? null
          : productFallbackImage(v.product, ctx.profile, ctx.lang, ctx.dict),
        availability: v.product.availability,
        ratio: geometry && sorted[0] && sorted[1] ? sorted[0] / sorted[1] : null,
      };
    }),
  };
}

export function catalogFamilies(
  catalog: Product[],
  ctx: { lang: Locale; dict: Dictionary; currency: string; profile: SiteProfile | null },
): FamilyView[] {
  return groupFamilies(catalog).map((family) => familyView(family, ctx));
}
