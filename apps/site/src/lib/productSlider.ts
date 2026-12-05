/**
 * Bosh sahifadagi mahsulotlar slayderi: bitta oila (rang/o'lcham variantlari) — bitta karta.
 * Karta narxi — oiladagi eng arzon variant ("…dan"), surati — birinchi suratli variant.
 */

import { pickPrice } from "./content";
import type { ProductFamily, VariantSource } from "./variants";

export interface FamilyLead {
  /** Eng arzon variant (narxi bor variant bo'lmasa — `null`). */
  cheapest: number | null;
  /** Karta surati va havolasi uchun variant: suratli bo'lsa — o'sha, aks holda eng arzoni. */
  cover: number;
}

export function familyLead<P extends VariantSource>(
  family: ProductFamily<P>,
  currency: string,
): FamilyLead {
  const priced = family.variants
    .map((variant, index) => ({ index, price: pickPrice(variant.product.price_from, currency) }))
    .filter(
      (entry): entry is { index: number; price: { currency: string; amount: string } } =>
        entry.price !== null && Number.isFinite(Number(entry.price.amount)),
    );
  // Turli valyutadagi narxlar solishtirilmaydi: asosiy valyutadagisi, bo'lmasa birinchisi
  const currencyUsed = priced.some((e) => e.price.currency === currency)
    ? currency
    : priced[0]?.price.currency;
  let cheapest: number | null = null;
  let best = Infinity;
  for (const entry of priced) {
    if (entry.price.currency !== currencyUsed) continue;
    const amount = Number(entry.price.amount);
    if (amount < best) {
      best = amount;
      cheapest = entry.index;
    }
  }
  const withPhoto = family.variants.findIndex((v) => v.product.photos.length > 0);
  return { cheapest, cover: withPhoto >= 0 ? withPhoto : (cheapest ?? 0) };
}
