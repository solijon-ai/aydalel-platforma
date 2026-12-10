/**
 * Forma maydonlari va qiymatlarni API tanasiga o'girish (sof funksiyalar, test qilinadi).
 * Pul/miqdor qiymatlari satr bo'lib qoladi (float yo'q).
 */
import type { Json } from "@/lib/jsonShape";
import type { ListParams, ResourceKey } from "@/api/types";
import { normalizeDecimalInput } from "@/lib/decimal";
import { getTenantCurrency, getUiLang } from "@/lib/uiContext";
import { isoToLocalInput, localInputToIso } from "@/lib/format";
import type { MessageKey } from "@/i18n/messages";

export type FieldKind =
  | "text"
  | "textarea"
  | "email"
  | "tel"
  | "url"
  | "int"
  | "decimal"
  | "date"
  | "datetime"
  /** Oy (qiymat — oyning birinchi kuni, YYYY-MM-01); interfeys tilidagi oy tanlagich */
  | "month"
  | "bool"
  | "select"
  | "json"
  | "localized"
  | "ref"
  | "member"
  | "tags"
  | "password"
  | "currency"
  /** Rasmlar (ommaviy fayl kalitlari ro'yxati): yuklash, tartib, olib tashlash */
  | "photos";

export interface FormField {
  name: string;
  kind: FieldKind;
  label?: MessageKey;
  /** Dinamik (tarjima qilingan) yorliq — sozlanadigan maydonlar uchun */
  labelText?: string;
  required?: boolean;
  /** select: qiymatlar ro'yxati; tarjima `enum.<enumGroup>.<value>` */
  options?: readonly string[];
  enumGroup?: string;
  /** select: qiymat → yorliq (enumGroup o'rniga) */
  optionLabels?: Record<string, string>;
  ref?: {
    resource: ResourceKey;
    valueKey?: "id" | "code";
    params?: ListParams;
    /** Boshqa maydonlarga bog'liq filtr (masalan, bosqichlar — tanlangan voronka bo'yicha) */
    paramsFrom?: (values: FormValues) => ListParams;
  };
  /** Faqat yaratishda ko'rsatiladi (masalan, kod yoki bog'lanish) */
  createOnly?: boolean;
  /** Ko'rsatish sharti (boshqa qiymatlarga qarab) */
  visible?: (values: FormValues) => boolean;
  default?: unknown;
  hint?: MessageKey;
  /** To'liq kenglik (grid'da 2 ustun) */
  wide?: boolean;
  /** Kam ishlatiladigan maydon: "Qo'shimcha maydonlar" bo'limida (yopiq) turadi */
  advanced?: boolean;
  /** JSON maydon uchun bo'sh qiymat ([] yoki {}) */
  jsonEmpty?: "array" | "object";
  /** json (ro'yxat): "Qo'shish" bosilganda yangi element shakli (bo'sh ro'yxat uchun) */
  jsonTemplate?: Json;
  /** text: yozishda taklif qilinadigan qiymatlar (`<datalist>`; erkin matn ham qabul qilinadi) */
  suggestions?: readonly string[];
}

export type FormValues = Record<string, unknown>;

export const LOCALIZED_LANGS = ["uz", "ru", "en"] as const;

function asString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}

/** Obyektdan forma boshlang'ich qiymatlari. */
export function initialValues(
  fields: readonly FormField[],
  source?: FormValues | null,
): FormValues {
  const out: FormValues = {};
  for (const f of fields) {
    const raw = source ? source[f.name] : undefined;
    // Valyuta maydoni: standart — kompaniyaning asosiy valyutasi (kodga yozilmaydi)
    const fallback = f.default ?? (f.kind === "currency" ? getTenantCurrency() : undefined);
    const v = raw === undefined || raw === null ? fallback : raw;
    switch (f.kind) {
      case "bool":
        out[f.name] = Boolean(v);
        break;
      case "json":
        out[f.name] =
          v === undefined || v === null
            ? f.jsonEmpty === "array"
              ? "[]"
              : "{}"
            : JSON.stringify(v, null, 2);
        break;
      case "localized": {
        const obj = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
        out[f.name] = Object.fromEntries(LOCALIZED_LANGS.map((l) => [l, asString(obj[l])]));
        break;
      }
      case "tags":
        out[f.name] = Array.isArray(v) ? v.join(", ") : asString(v);
        break;
      case "photos":
        out[f.name] = Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
        break;
      case "datetime":
        out[f.name] = isoToLocalInput(asString(v));
        break;
      case "password":
        out[f.name] = "";
        break;
      default:
        out[f.name] = asString(v);
    }
  }
  return out;
}

export interface ConvertResult {
  body: FormValues;
  errors: Record<
    string,
    "required" | "invalid_number" | "invalid_json" | "invalid_int" | "invalid_phone"
  >;
}

/**
 * Forma qiymatlari → API tanasi.
 * - create: bo'sh ixtiyoriy maydonlar yuborilmaydi (server standart qiymati ishlaydi).
 * - patch: faqat o'zgargan maydonlar; bo'shatilgani `null`.
 */
export function toBody(
  fields: readonly FormField[],
  values: FormValues,
  mode: "create" | "patch",
  initial?: FormValues,
): ConvertResult {
  const body: FormValues = {};
  const errors: ConvertResult["errors"] = {};
  for (const f of fields) {
    if (f.visible && !f.visible(values)) continue;
    if (mode === "patch" && f.createOnly) continue;
    const raw = values[f.name];
    if (mode === "patch" && initial && JSON.stringify(initial[f.name]) === JSON.stringify(raw)) {
      continue;
    }
    let value: unknown;
    let empty = false;
    switch (f.kind) {
      case "bool":
        value = Boolean(raw);
        break;
      case "int": {
        const s = asString(raw).trim();
        if (s === "") empty = true;
        else if (!/^-?\d+$/.test(s)) errors[f.name] = "invalid_int";
        else value = Number.parseInt(s, 10);
        break;
      }
      case "tel": {
        // "+998 90 123-45-67" → "+998901234567"; harf yoki 7–15 raqamdan tashqari — xato
        const s = asString(raw).trim();
        const compact = s.replace(/[\s().-]/g, "");
        if (s === "") empty = true;
        else if (!/^\+?\d{7,15}$/.test(compact)) errors[f.name] = "invalid_phone";
        else value = compact;
        break;
      }
      case "decimal": {
        const text = asString(raw).trim();
        const s = normalizeDecimalInput(text, getUiLang());
        if (text === "") empty = true;
        else if (s === null) errors[f.name] = "invalid_number";
        else value = s;
        break;
      }
      case "json": {
        const s = asString(raw).trim();
        if (s === "") empty = true;
        else {
          try {
            value = JSON.parse(s);
          } catch {
            errors[f.name] = "invalid_json";
          }
        }
        break;
      }
      case "localized": {
        const obj = (raw ?? {}) as Record<string, string>;
        const cleaned: Record<string, string> = {};
        for (const l of LOCALIZED_LANGS) {
          const text = (obj[l] ?? "").trim();
          if (text) cleaned[l] = text;
        }
        if (Object.keys(cleaned).length === 0) empty = true;
        else value = cleaned;
        break;
      }
      case "tags": {
        const list = asString(raw)
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
        value = list;
        empty = list.length === 0 && mode === "create";
        break;
      }
      case "photos": {
        const list = Array.isArray(raw)
          ? raw.filter((x): x is string => typeof x === "string")
          : [];
        value = list;
        empty = list.length === 0 && mode === "create";
        break;
      }
      case "datetime": {
        const s = asString(raw);
        if (s === "") empty = true;
        else value = localInputToIso(s);
        break;
      }
      case "password": {
        const s = asString(raw);
        if (s === "") {
          // Sir bo'sh qoldirilsa — o'zgarmaydi (hech qachon ko'rsatilmaydi).
          continue;
        }
        value = s;
        break;
      }
      case "currency": {
        const s = asString(raw).trim().toUpperCase();
        if (s === "") empty = true;
        else value = s;
        break;
      }
      default: {
        const s = asString(raw).trim();
        if (s === "") empty = true;
        else value = s;
      }
    }
    if (errors[f.name]) continue;
    if (empty) {
      if (f.required) errors[f.name] = "required";
      else if (mode === "patch")
        body[f.name] = f.kind === "tags" || f.kind === "photos" ? [] : null;
      continue;
    }
    body[f.name] = value;
  }
  return { body, errors };
}
