import { NAV } from "./config";
import { findNavItem } from "./filter";

/**
 * Menyu guruhlari uchun yumshoq rang ohangi — sahifa sarlavhasidagi belgi shu rangda.
 * Ranglar `globals.css` dagi `--color-tone-*` va `--color-brand` tokenlari.
 */
const GROUP_TONE: Record<string, string> = {
  main: "--color-brand",
  sales: "--color-tone-sky",
  "sales-method": "--color-tone-violet",
  kpi: "--color-tone-amber",
  field: "--color-tone-teal",
  catalog: "--color-tone-rose",
  furniture: "--color-tone-amber",
  money: "--color-tone-teal",
  warehouse: "--color-tone-amber",
  marketing: "--color-tone-rose",
  partners: "--color-tone-violet",
  radar: "--color-tone-sky",
  reports: "--color-tone-violet",
  content: "--color-tone-rose",
  export: "--color-tone-teal",
  settings: "--color-brand",
  platform: "--color-brand",
};

export interface PageMeta {
  icon?: string;
  /** CSS o'zgaruvchi nomi, masalan `--color-tone-teal` */
  tone: string;
}

/** Joriy yo'l uchun menyu belgisi va guruh rangi (menyuda bo'lmasa — null). */
export function pageMetaFor(pathname: string): PageMeta | null {
  const item = findNavItem(NAV, pathname);
  if (!item) return null;
  const group = NAV.find((g) => g.items.includes(item));
  return { icon: item.icon, tone: GROUP_TONE[group?.key ?? ""] ?? "--color-brand" };
}
