/** Sahifalash yordamchilari (sof funksiyalar, test qilinadi). */
import type { Page } from "./types";

/** Sahifalarni bitta ro'yxatga yig'adi; `total` birinchi sahifadan (keyingilarida yo'q). */
export function flattenPages<T>(pages: readonly Page<T>[] | undefined): {
  items: T[];
  total: number | null;
} {
  if (!pages || pages.length === 0) return { items: [], total: null };
  const seen = new Set<unknown>();
  const items: T[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      // Sahifalar orasida yozuv qo'shilsa/o'chsa takror chiqmasin.
      const id = (item as { id?: unknown }).id;
      if (id !== undefined) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      items.push(item);
    }
  }
  const total = pages[0]?.total;
  return { items, total: typeof total === "number" ? total : null };
}

/** Takrorsiz, saralangan ID'lar `size` talik bo'laklarda, vergul bilan (`ids=` parametri). */
export function chunkIds(ids: readonly (string | null | undefined)[], size: number): string[] {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort();
  const chunks: string[] = [];
  for (let i = 0; i < unique.length; i += size) chunks.push(unique.slice(i, i + size).join(","));
  return chunks;
}

/** "Ko'proq yuklash" yozuvi uchun: yuklangan / jami (jami noma'lum bo'lsa null). */
export function shownOfTotal(shown: number, total: number | null): string | null {
  if (total === null || total <= shown) return null;
  return `${shown} / ${total}`;
}
