/**
 * «Mening hovlim»: zona → o'lcham → tosh → taxminiy smeta → menejerga (API: `/public/{slug}/yard`).
 *
 * Hisob mantig'i API'da (narx faqat narx bazasidan). Bu fayl — sof funksiyalar (testlanadi):
 * javoblarni tekshirish, kiritilgan o'lchamni API ko'rinishiga keltirish, payload va xatolar,
 * Telegram Mini App ma'lumotini (`tgWebAppData`) o'qish. Brauzer chaqiruvlari `fetcher` bilan.
 */

import type { Attribution } from "./attribution";
import type { Locale } from "./i18n/locales";
import { normalizePhone } from "./leads";

/** Sahifa yo'li (har tilda bir xil): saytda va bot Mini App tugmasida (`services/yard.SITE_PATH`). */
export const YARD_PATH = "/hovli";

export type ZoneKind = "area" | "length" | "steps";

export interface YardProduct {
  sku: string;
  name: string;
  unit: string;
  category: string | null;
  thicknessCm: string | null;
  photo: string | null;
  attributes: string[];
  priceFrom: Record<string, string>;
}

export interface YardZone {
  code: string;
  kind: ZoneKind;
  name: string;
  products: YardProduct[];
}

export interface YardConfig {
  zones: YardZone[];
  wastePct: string;
  measureVisit: boolean;
}

export interface YardZoneResult {
  code: string;
  name: string;
  sku: string | null;
  product: string | null;
  areaM2: string | null;
  lengthM: string | null;
  count: number | null;
  quantity: string | null;
  unit: string | null;
  unitPrice: Record<string, string>;
  total: Record<string, string>;
  weightKg: string | null;
}

export interface YardEstimate {
  zones: YardZoneResult[];
  totals: Record<string, string>;
  pricePartial: boolean;
  weightKg: string | null;
  weightPartial: boolean;
  pallets: number;
  vehicle: string | null;
  vehiclesNeeded: number;
  wastePct: string;
}

// --- Javoblarni tekshirish ----------------------------------------------------------------------

type Rec = Record<string, unknown>;

function rec(value: unknown): Rec {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : {};
}

function str(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function money(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [currency, amount] of Object.entries(rec(value))) {
    if (/^[A-Z]{3}$/.test(currency) && typeof amount === "string" && /^-?\d+(\.\d+)?$/.test(amount))
      out[currency] = amount;
  }
  return out;
}

const KINDS: readonly ZoneKind[] = ["area", "length", "steps"];

export function parseYardConfig(value: unknown): YardConfig | null {
  const body = rec(value);
  if (!Array.isArray(body.zones)) return null;
  const zones: YardZone[] = [];
  for (const raw of body.zones) {
    const zone = rec(raw);
    const code = str(zone.code);
    const kind = KINDS.find((k) => k === zone.kind);
    if (!code || !kind) continue;
    const products: YardProduct[] = [];
    for (const p of Array.isArray(zone.products) ? zone.products : []) {
      const item = rec(p);
      const sku = str(item.sku);
      if (!sku) continue;
      products.push({
        sku,
        name: str(item.name) ?? sku,
        unit: str(item.unit) ?? "",
        category: str(item.category),
        thicknessCm: str(item.thickness_cm),
        photo: str(item.photo),
        attributes: Array.isArray(item.attributes)
          ? item.attributes.filter((a): a is string => typeof a === "string").slice(0, 4)
          : [],
        priceFrom: money(item.price_from),
      });
    }
    zones.push({ code, kind, name: str(zone.name) ?? code, products });
  }
  if (!zones.length) return null;
  return {
    zones,
    wastePct: str(body.waste_pct) ?? "0",
    measureVisit: body.measure_visit !== false,
  };
}

function numOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function parseYardEstimate(value: unknown): YardEstimate | null {
  const body = rec(value);
  if (!Array.isArray(body.zones)) return null;
  return {
    zones: body.zones.map((raw) => {
      const z = rec(raw);
      return {
        code: str(z.code) ?? "",
        name: str(z.name) ?? "",
        sku: str(z.sku),
        product: str(z.product),
        areaM2: str(z.area_m2),
        lengthM: str(z.length_m),
        count: numOrNull(z.count),
        quantity: str(z.quantity),
        unit: str(z.unit),
        unitPrice: money(z.unit_price),
        total: money(z.total),
        weightKg: str(z.weight_kg),
      };
    }),
    totals: money(body.totals),
    pricePartial: body.price_partial === true,
    weightKg: str(body.weight_kg),
    weightPartial: body.weight_partial === true,
    pallets: numOrNull(body.pallets) ?? 0,
    vehicle: str(body.vehicle),
    vehiclesNeeded: numOrNull(body.vehicles_needed) ?? 0,
    wastePct: str(body.waste_pct) ?? "0",
  };
}

// --- Kiritilgan o'lcham -------------------------------------------------------------------------

/** Formadagi qiymatlar (matn: "12,5" ham qabul qilinadi). */
export interface ZoneDraft {
  sku: string | null;
  /** Maydon: to'g'ridan-to'g'ri m² yoki bo'yi × eni. */
  areaMode: "m2" | "dims";
  area: string;
  length: string;
  width: string;
  count: string;
  depth: string;
}

export const EMPTY_DRAFT: ZoneDraft = {
  sku: null,
  areaMode: "dims",
  area: "",
  length: "",
  width: "",
  count: "",
  depth: "",
};

/** "12,5" → "12.5"; son emas, nol yoki chegaradan katta bo'lsa `null` (float'ga o'girilmaydi). */
export function decimalInput(value: string, max: number): string | null {
  const text = value.replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(text)) return null;
  const number = Number(text);
  return number > 0 && number <= max ? text : null;
}

export function countInput(value: string): number | null {
  const text = value.trim();
  if (!/^\d{1,4}$/.test(text)) return null;
  const number = Number(text);
  return number >= 1 && number <= 1000 ? number : null;
}

export interface ZonePayload {
  code: string;
  sku?: string;
  area_m2?: string;
  length_m?: string;
  width_m?: string;
  count?: number;
  depth_m?: string;
}

/** Zona qoralamasi → API so'rovi. Noto'g'ri maydonlar yuborilmaydi (o'lcham "kiritilmagan"). */
export function zonePayload(code: string, kind: ZoneKind, draft: ZoneDraft): ZonePayload {
  const out: ZonePayload = { code };
  if (draft.sku) out.sku = draft.sku;
  if (kind === "area") {
    if (draft.areaMode === "m2") {
      const area = decimalInput(draft.area, 100_000);
      if (area) out.area_m2 = area;
    } else {
      const length = decimalInput(draft.length, 10_000);
      const width = decimalInput(draft.width, 1_000);
      if (length && width) {
        out.length_m = length;
        out.width_m = width;
      }
    }
  } else if (kind === "length") {
    const length = decimalInput(draft.length, 10_000);
    if (length) out.length_m = length;
  } else {
    const count = countInput(draft.count);
    const width = decimalInput(draft.width, 1_000);
    const depth = decimalInput(draft.depth, 5);
    if (count) out.count = count;
    if (width) out.width_m = width;
    if (depth) out.depth_m = depth;
  }
  return out;
}

/** O'lcham to'liq kiritilganmi (zona turi bo'yicha). */
export function hasSize(kind: ZoneKind, payload: ZonePayload): boolean {
  if (kind === "area") return Boolean(payload.area_m2 || (payload.length_m && payload.width_m));
  if (kind === "length") return Boolean(payload.length_m);
  return Boolean(payload.count && payload.width_m);
}

/** Hisob uchun barqaror kalit: bir xil so'rov qayta yuborilmaydi. */
export function estimateKey(zones: readonly ZonePayload[]): string {
  return JSON.stringify(zones);
}

/** Smetada ko'rsatiladigan valyuta: jami bor birinchi (afzal — kompaniya asosiy valyutasi). */
export function displayCurrency(
  totals: Record<string, string>,
  preferred: readonly string[] = ["USD", "UZS"],
): string | null {
  return preferred.find((c) => c in totals) ?? Object.keys(totals)[0] ?? null;
}

// --- Telegram Mini App --------------------------------------------------------------------------

export interface TelegramLaunch {
  initData: string;
  channelId: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Bot ichida ochilganmi: Telegram `#tgWebAppData=...` (imzolangan initData) qo'shadi, bot tugmasi
 * esa `?ch=<kanal>` beradi. Imzoni server tekshiradi — bu yerda faqat o'qiladi.
 */
export function telegramLaunch(search: string, hash: string): TelegramLaunch | null {
  const channelId = new URLSearchParams(search).get("ch") ?? "";
  const initData = new URLSearchParams(hash.replace(/^#/, "")).get("tgWebAppData") ?? "";
  if (!UUID_RE.test(channelId) || !initData || initData.length > 8192) return null;
  return { initData, channelId };
}

// --- So'rovlar ----------------------------------------------------------------------------------

export type YardError =
  | "name_required"
  | "phone_invalid"
  | "consent_required"
  | "size_required"
  | "rate_limited"
  | "invalid"
  | "network";

export function classifyYardError(status: number, body: unknown): YardError {
  if (status === 429) return "rate_limited";
  const code = str(rec(rec(body).error).code);
  if (code === "yard.size_required") return "size_required";
  if (code === "yard.consent_required") return "consent_required";
  if (code === "validation.phone" || code === "site.contact_required") return "phone_invalid";
  if (status === 422 || status === 400) return "invalid";
  return "network";
}

type Fetcher = typeof fetch;

function url(apiUrl: string, slug: string, path: string): string {
  return `${apiUrl}/api/v1/public/${encodeURIComponent(slug)}/yard${path}`;
}

export async function requestEstimate(
  apiUrl: string,
  slug: string,
  lang: Locale,
  zones: readonly ZonePayload[],
  options: { fetcher?: Fetcher; signal?: AbortSignal } = {},
): Promise<{ ok: true; estimate: YardEstimate } | { ok: false; error: YardError }> {
  const fetcher = options.fetcher ?? fetch;
  try {
    const response = await fetcher(url(apiUrl, slug, "/estimate"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ lang, zones }),
      credentials: "omit",
      signal: options.signal,
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, error: classifyYardError(response.status, body) };
    const estimate = parseYardEstimate(body);
    return estimate ? { ok: true, estimate } : { ok: false, error: "network" };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { ok: false, error: "network" };
  }
}

export interface ContactValues {
  name: string;
  phone: string;
  city: string;
  message: string;
  measureVisit: boolean;
  consent: boolean;
}

export function validateContact(values: ContactValues): YardError[] {
  const errors: YardError[] = [];
  if (!values.name.trim()) errors.push("name_required");
  if (!normalizePhone(values.phone)) errors.push("phone_invalid");
  if (!values.consent) errors.push("consent_required");
  return errors;
}

export interface SubmitPayload {
  lang: Locale;
  zones: ZonePayload[];
  name: string;
  phone: string;
  city: string | null;
  message: string | null;
  measure_visit: boolean;
  attribution: Attribution;
  consent: { processing: boolean; marketing: boolean };
  telegram: { init_data: string; channel_id: string } | null;
  website: string;
}

export function buildSubmitPayload(
  lang: Locale,
  zones: readonly ZonePayload[],
  values: ContactValues,
  options: { attribution: Attribution; marketingConsent: boolean; telegram: TelegramLaunch | null },
): SubmitPayload {
  const clean = (v: string, limit: number) => v.replace(/\s+/g, " ").trim().slice(0, limit) || null;
  return {
    lang,
    zones: [...zones],
    name: values.name.replace(/\s+/g, " ").trim().slice(0, 300),
    phone: normalizePhone(values.phone) ?? values.phone.trim(),
    city: clean(values.city, 300),
    message: values.message.trim().slice(0, 2000) || null,
    measure_visit: values.measureVisit,
    attribution: options.attribution,
    consent: { processing: values.consent, marketing: options.marketingConsent },
    telegram: options.telegram
      ? { init_data: options.telegram.initData, channel_id: options.telegram.channelId }
      : null,
    website: "",
  };
}

export async function submitYard(
  apiUrl: string,
  slug: string,
  payload: SubmitPayload,
  fetcher: Fetcher = fetch,
): Promise<{ ok: true; reference: string; pdfSent: boolean } | { ok: false; error: YardError }> {
  try {
    const response = await fetcher(url(apiUrl, slug, "/submit"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      credentials: "omit",
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, error: classifyYardError(response.status, body) };
    const data = rec(body);
    return { ok: true, reference: str(data.reference) ?? "", pdfSent: data.pdf_sent === true };
  } catch {
    return { ok: false, error: "network" };
  }
}
