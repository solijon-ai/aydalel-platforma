/** Kategoriya nomi: API tarjimasi → lug'atdagi umumiy kod → odam o'qiy oladigan kod. */

import type { Dictionary } from "./i18n";

function normalize(code: string): string {
  return code
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

/** Lug'atdagi nom (birlik/ko'plik farqi hisobga olinadi: `curb` ↔ `curbs`), topilmasa `null`. */
export function dictCategoryLabel(
  code: string,
  dict: Pick<Dictionary, "categories">,
): string | null {
  const labels = dict.categories as Record<string, string | undefined>;
  const key = normalize(code);
  if (!key) return null;
  const candidates = [key, key.endsWith("s") ? key.slice(0, -1) : `${key}s`];
  for (const candidate of candidates) {
    const label = labels[candidate];
    if (label) return label;
  }
  return null;
}

/** `paving_stones` → `Paving stones` (oxirgi chora, xom kod sahifaga chiqmasin). */
export function humanizeCode(code: string): string {
  const text = code.trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

/** Sahifa va JSON-LD uchun kategoriya nomi; kod bo'sh bo'lsa `null`. */
export function categoryLabel(
  code: string | null | undefined,
  categoryName: string | null | undefined,
  dict: Pick<Dictionary, "categories">,
): string | null {
  if (categoryName?.trim()) return categoryName.trim();
  if (!code?.trim()) return null;
  return dictCategoryLabel(code, dict) ?? humanizeCode(code);
}
