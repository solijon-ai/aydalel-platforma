/** Jadvalni yuklangan qatorlar bo'yicha saralash (ustun sarlavhasini bosish). */

export type SortDir = "asc" | "desc";

export interface SortState {
  key: string;
  dir: SortDir;
}

const NUMERIC_KINDS: ReadonlySet<string> = new Set(["money", "decimal", "int", "ratio", "rate"]);

/** Qiymati oddiy (matn, son, sana, belgi) ustunlar; havola va JSON ustunlari saralanmaydi. */
const SORTABLE_KINDS: ReadonlySet<string> = new Set([
  "text",
  "money",
  "decimal",
  "int",
  "ratio",
  "rate",
  "date",
  "datetime",
  "month",
  "bool",
  "enum",
  "mono",
]);

export function isSortableKind(kind: string | undefined): boolean {
  return SORTABLE_KINDS.has(kind ?? "text");
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === "";
}

/** Ikki qiymatni ustun turiga qarab solishtiradi (o'sish tartibida). */
export function compareValues(a: unknown, b: unknown, kind: string | undefined): number {
  if (NUMERIC_KINDS.has(kind ?? "")) {
    // Faqat tartib uchun: summa hisoblanmaydi, shuning uchun Number yetarli
    return Number(a) - Number(b);
  }
  if (typeof a === "boolean" || typeof b === "boolean") {
    return Number(Boolean(a)) - Number(Boolean(b));
  }
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

/** Yangi massiv qaytaradi; bo'sh qiymatlar yo'nalishdan qat'i nazar oxirida turadi. */
export function sortRows<T extends Record<string, unknown>>(
  rows: readonly T[],
  key: string,
  kind: string | undefined,
  dir: SortDir,
): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((x, y) => {
      const a = x.row[key];
      const b = y.row[key];
      const blankA = isBlank(a);
      const blankB = isBlank(b);
      if (blankA || blankB) return blankA === blankB ? x.index - y.index : blankA ? 1 : -1;
      const result = compareValues(a, b, kind);
      return result === 0 ? x.index - y.index : result * sign;
    })
    .map((x) => x.row);
}

/** Sarlavha bosilganda: o'sish → kamayish → saralashsiz (asl tartib). */
export function nextSort(current: SortState | null, key: string): SortState | null {
  if (!current || current.key !== key) return { key, dir: "asc" };
  return current.dir === "asc" ? { key, dir: "desc" } : null;
}
