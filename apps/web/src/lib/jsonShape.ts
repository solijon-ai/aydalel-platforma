/**
 * Tuzilgan JSON muharriri uchun sof yordamchilar: qiymatni yo'l bo'yicha o'zgartirish va
 * ro'yxatga yangi element qo'shishda mavjud elementning "bo'sh nusxasi"ni yasash.
 */

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export type JsonPath = readonly (string | number)[];

export function isJsonObject(value: Json | undefined): value is { [key: string]: Json } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Shu shakldagi bo'sh qiymat: matn → "", son → 0, ro'yxat → [], obyekt → kalitlari saqlangan holda. */
export function emptyLike(value: Json): Json {
  if (typeof value === "string") return "";
  if (typeof value === "number") return 0;
  if (typeof value === "boolean") return false;
  if (value === null) return null;
  if (Array.isArray(value)) return [];
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, emptyLike(v)]));
}

/** Ro'yxatga qo'shiladigan yangi element: andaza → birinchi element shakli → bo'sh matn. */
export function newItemFor(list: readonly Json[], template?: Json): Json {
  if (template !== undefined) return structuredClone(template);
  const first = list[0];
  return first === undefined ? "" : emptyLike(first);
}

/** `path` dagi qiymatni almashtiradi (asl obyekt o'zgarmaydi). */
export function setAt(root: Json, path: JsonPath, value: Json): Json {
  if (path.length === 0) return value;
  const [head, ...rest] = path;
  if (Array.isArray(root) && typeof head === "number") {
    const copy = root.slice();
    copy[head] = setAt(copy[head] ?? null, rest, value);
    return copy;
  }
  if (isJsonObject(root) && typeof head === "string") {
    return { ...root, [head]: setAt(root[head] ?? null, rest, value) };
  }
  return root;
}

/** `path` dagi kalit yoki ro'yxat elementini olib tashlaydi. */
export function removeAt(root: Json, path: JsonPath): Json {
  if (path.length === 0) return root;
  const [head, ...rest] = path;
  if (rest.length === 0) {
    if (Array.isArray(root) && typeof head === "number") return root.filter((_, i) => i !== head);
    if (isJsonObject(root) && typeof head === "string") {
      const copy = { ...root };
      delete copy[head];
      return copy;
    }
    return root;
  }
  if (Array.isArray(root) && typeof head === "number") {
    const copy = root.slice();
    copy[head] = removeAt(copy[head] ?? null, rest);
    return copy;
  }
  if (isJsonObject(root) && typeof head === "string") {
    return { ...root, [head]: removeAt(root[head] ?? null, rest) };
  }
  return root;
}

const LANG_KEYS = new Set(["uz", "ru", "en", "tr", "zh"]);

/** Tarjimali matn ({uz, ru, en, …}) — ixcham ko'rinishda tahrirlanadi. */
export function isLocalizedText(value: Json): value is { [key: string]: string } {
  if (!isJsonObject(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length > 0 &&
    entries.every(([k, v]) => LANG_KEYS.has(k) && (typeof v === "string" || v === null))
  );
}

/** Matnni JSON sifatida o'qiydi; bo'sh matn — `fallback`; noto'g'ri bo'lsa `undefined`. */
export function parseJson(text: string, fallback: Json): Json | undefined {
  if (text.trim() === "") return fallback;
  try {
    return JSON.parse(text) as Json;
  } catch {
    return undefined;
  }
}
