/**
 * "Mening mebelim" — sayt tomonidagi sof yordamchilar (testlanadi; DOM va `server-only` yo'q):
 * API javoblarini tekshirish, o'lchamlarni chegaraga moslash, izometrik ko'rinish geometriyasi,
 * oldindan buyurtma payload'i va xatolarni tasniflash.
 *
 * Hisobning o'zi (detallar, listlar soni, narx) faqat serverda: formulalar va narxlar brauzerga
 * berilmaydi, sayt `POST /public/{slug}/furniture/calculate` natijasini ko'rsatadi.
 */

import { formatMoney as siteFormatMoney } from "./content";
import type { Attribution } from "./attribution";
import type { Locale } from "./i18n/locales";
import { normalizePhone } from "./leads";

export const DIMENSIONS = ["L", "H", "D"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type Dimensions = Record<Dimension, number>;

export const PAYMENT_METHODS = ["cash", "uzum_nasiya", "alif_nasiya"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface ParamRange {
  min: number;
  max: number;
  default: number;
  step: number;
}

export interface FurnitureStyle {
  code: string;
  name: string;
}

export interface FurnitureTemplate {
  code: string;
  kind: string;
  /** `sheet` — listlar bo'yicha hisob; `consult` — divan, kreslo: narx so'rov bo'yicha. */
  calcMode: "sheet" | "consult";
  name: string;
  description: string;
  params: Record<Dimension, ParamRange> | null;
  styles: FurnitureStyle[];
}

export interface FurnitureCatalog {
  currency: string;
  paymentMethods: PaymentMethod[];
  templates: FurnitureTemplate[];
}

export interface CalcMaterial {
  code: string;
  name: string;
  kind: string;
  sheets: number;
  subtotal: string | null;
}

export interface CalcPart {
  code: string;
  name: string;
  role: string;
  count: number;
  w: number;
  h: number;
}

export interface CalcResult {
  template: string;
  style: string;
  params: Dimensions;
  currency: string;
  parts: CalcPart[];
  partsCount: number;
  materials: CalcMaterial[];
  sheetsByKind: Record<string, number>;
  total: string | null;
  priceComplete: boolean;
  warnings: string[];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function int(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function parseRange(value: unknown): ParamRange | null {
  const raw = record(value);
  const min = int(raw.min);
  const max = int(raw.max);
  const def = int(raw.default);
  const step = int(raw.step) ?? 10;
  if (min === null || max === null || def === null || min > max || step <= 0) return null;
  return { min, max, default: Math.min(max, Math.max(min, def)), step };
}

export function parseTemplate(value: unknown): FurnitureTemplate | null {
  const raw = record(value);
  const code = str(raw.code);
  if (!code) return null;
  const calcMode = raw.calc_mode === "consult" ? "consult" : "sheet";
  let params: FurnitureTemplate["params"] = null;
  if (calcMode === "sheet") {
    const source = record(raw.params);
    const ranges = DIMENSIONS.map((d) => parseRange(source[d]));
    if (ranges.some((r) => r === null)) return null; // hisoblab bo'lmaydigan shablon ko'rsatilmaydi
    const [L, H, D] = ranges as ParamRange[];
    params = { L: L!, H: H!, D: D! };
  }
  const styles = Array.isArray(raw.styles)
    ? raw.styles
        .map(record)
        .filter((s) => typeof s.code === "string" && s.code)
        .map((s) => ({ code: s.code as string, name: str(s.name, s.code as string) }))
    : [];
  return {
    code,
    kind: str(raw.kind, "other"),
    calcMode,
    name: str(raw.name, code) || code,
    description: str(raw.description),
    params,
    styles,
  };
}

export function parseCatalog(value: unknown): FurnitureCatalog | null {
  const raw = record(value);
  if (!Array.isArray(raw.templates)) return null;
  const payments = Array.isArray(raw.payment_methods)
    ? raw.payment_methods.filter((p): p is PaymentMethod =>
        (PAYMENT_METHODS as readonly unknown[]).includes(p),
      )
    : [];
  return {
    currency: /^[A-Z]{3}$/.test(str(raw.currency)) ? str(raw.currency) : "USD",
    paymentMethods: payments.length ? payments : ["cash"],
    templates: raw.templates.map(parseTemplate).filter((t): t is FurnitureTemplate => t !== null),
  };
}

export function parseCalcResult(value: unknown): CalcResult | null {
  const raw = record(value);
  if (typeof raw.template !== "string" || !Array.isArray(raw.materials)) return null;
  const params = record(raw.params);
  const sheetsByKind: Record<string, number> = {};
  for (const [kind, count] of Object.entries(record(raw.sheets_by_kind))) {
    const n = int(count);
    if (n !== null) sheetsByKind[kind] = n;
  }
  const amount = (v: unknown) => (typeof v === "string" && /^\d+(\.\d+)?$/.test(v) ? v : null);
  return {
    template: raw.template,
    style: str(raw.style),
    params: { L: int(params.L) ?? 0, H: int(params.H) ?? 0, D: int(params.D) ?? 0 },
    currency: str(raw.currency, "USD"),
    parts: Array.isArray(raw.parts)
      ? raw.parts.map(record).map((p) => ({
          code: str(p.code),
          name: str(p.name),
          role: str(p.role, "other"),
          count: int(p.count) ?? 0,
          w: int(p.w) ?? 0,
          h: int(p.h) ?? 0,
        }))
      : [],
    partsCount: int(raw.parts_count) ?? 0,
    materials: raw.materials.map(record).map((m) => ({
      code: str(m.code),
      name: str(m.name),
      kind: str(m.kind, "other"),
      sheets: int(m.sheets) ?? 0,
      subtotal: amount(m.subtotal),
    })),
    sheetsByKind,
    total: amount(raw.total),
    priceComplete: raw.price_complete === true,
    warnings: Array.isArray(raw.warnings)
      ? raw.warnings.map((w) => str(record(w).code)).filter(Boolean)
      : [],
  };
}

/** Qiymatni chegaraga va qadamga moslaydi (slayder ham, qo'lda yozilgan son ham). */
export function clampParam(value: number, range: ParamRange): number {
  if (!Number.isFinite(value)) return range.default;
  const stepped = range.min + Math.round((value - range.min) / range.step) * range.step;
  return Math.min(range.max, Math.max(range.min, stepped));
}

export function defaultDimensions(template: FurnitureTemplate): Dimensions | null {
  if (!template.params) return null;
  return {
    L: template.params.L.default,
    H: template.params.H.default,
    D: template.params.D.default,
  };
}

/** Mijoz santimetrda ko'radi, API millimetr oladi. */
export function mmToCm(mm: number): number {
  return Math.round(mm) / 10;
}

export function cmToMm(cm: number): number {
  return Math.round(cm * 10);
}

/** Ko'rinish uchun: eshiklar va tokchalar soni (hisob natijasidan, bo'lmasa — taxmin). */
export function previewCounts(
  kind: string,
  dims: Dimensions,
  result: CalcResult | null,
): { doors: number; shelves: number } {
  if (result) {
    const count = (role: string) =>
      result.parts.filter((p) => p.role === role).reduce((sum, p) => sum + p.count, 0);
    return { doors: count("door"), shelves: count("shelf") };
  }
  if (kind === "wardrobe") return { doors: 2, shelves: Math.max(1, Math.floor(dims.H / 450) - 1) };
  if (kind === "kitchen") return { doors: dims.L <= 500 ? 1 : 2, shelves: 1 };
  return { doors: 0, shelves: 0 };
}

export type Point = readonly [number, number];
export type Segment = readonly [Point, Point];

export interface IsoGeometry {
  width: number;
  height: number;
  front: Point[];
  side: Point[];
  top: Point[];
  /** Eshik/fasad oralig'i chiziqlari (old yuzada). */
  doorLines: Segment[];
  /** Tutqichlar (eshik o'rtasida, qisqa vertikal chiziq). */
  handles: Segment[];
  /** Tokchalar sathi (old yuzada, punktir — "ichini ko'rish"). */
  shelfLines: Segment[];
  /** Stol: oyoqlar (old yuzadan pastga). */
  legs: Point[][];
}

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = 0.5;

/**
 * Izometrik ko'rinish: L (x, o'ngga-pastga), H (y, tepaga), D (z, ichkariga — o'ngga-tepaga).
 * Ko'rinadigan yuzalar: old (z = 0), o'ng yon (x = L) va tom (y = H). Hamma nuqta `width × height`
 * ichiga proporsional sig'diriladi (shkaf balandligi va chuqurligi nisbati saqlanadi).
 * Stol uchun: yupqa stol usti + ikki panel oyoq.
 */
export function isoGeometry(
  kind: string,
  dims: Dimensions,
  counts: { doors: number; shelves?: number },
  size: { width: number; height: number; padding?: number } = { width: 320, height: 280 },
): IsoGeometry {
  const pad = size.padding ?? 16;
  const L = Math.max(1, dims.L);
  const H = Math.max(1, dims.H);
  const D = Math.max(1, dims.D);
  const project = (x: number, y: number, z: number): [number, number] => [
    (x + z) * COS30,
    (x - z) * SIN30 - y,
  ];
  // Chegaralar: ekrandagi eng chap/o'ng/yuqori/past nuqtalar.
  const corners = [
    project(0, 0, 0),
    project(L, 0, 0),
    project(0, 0, D),
    project(L, 0, D),
    project(0, H, 0),
    project(L, H, 0),
    project(0, H, D),
    project(L, H, D),
  ];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const scale = Math.min(
    (size.width - 2 * pad) / Math.max(1, maxX - minX),
    (size.height - 2 * pad) / Math.max(1, maxY - minY),
  );
  const offX = (size.width - (maxX - minX) * scale) / 2;
  const offY = (size.height - (maxY - minY) * scale) / 2;
  const p = (x: number, y: number, z: number): Point => {
    const [px, py] = project(x, y, z);
    const round = (v: number) => Math.round(v * 10) / 10;
    return [round((px - minX) * scale + offX), round((py - minY) * scale + offY)];
  };

  if (kind === "table") {
    const t = Math.min(H * 0.06, 40);
    const legW = Math.min(D * 0.08, 60);
    const inset = L * 0.06;
    const legs: Point[][] = [inset, L - inset - legW].map((x) => [
      p(x, 0, 0),
      p(x + legW, 0, 0),
      p(x + legW, H - t, 0),
      p(x, H - t, 0),
    ]);
    return {
      width: size.width,
      height: size.height,
      front: [p(0, H - t, 0), p(L, H - t, 0), p(L, H, 0), p(0, H, 0)],
      side: [p(L, H - t, 0), p(L, H - t, D), p(L, H, D), p(L, H, 0)],
      top: [p(0, H, 0), p(L, H, 0), p(L, H, D), p(0, H, D)],
      doorLines: [],
      handles: [],
      shelfLines: [],
      legs,
    };
  }

  const doors = Math.max(0, Math.min(8, Math.round(counts.doors)));
  const doorLines: Segment[] = [];
  const handles: Segment[] = [];
  for (let i = 1; i < doors; i++) {
    const x = (L * i) / doors;
    doorLines.push([p(x, 0, 0), p(x, H, 0)]);
  }
  for (let i = 0; i < doors; i++) {
    // Juft eshiklarda tutqich o'rtadagi chokka yaqin, bitta eshikda — o'ng chetga.
    const left = i % 2 === 0;
    const x = doors === 1 ? L * 0.9 : (L * (i + (left ? 0.88 : 0.12))) / doors;
    const yMid = H * 0.55;
    const half = Math.min(H * 0.06, 120);
    handles.push([p(x, yMid - half, 0), p(x, yMid + half, 0)]);
  }
  const shelves = Math.max(0, Math.min(12, Math.round(counts.shelves ?? 0)));
  const shelfLines: Segment[] = Array.from({ length: shelves }, (_, i) => {
    const y = (H * (i + 1)) / (shelves + 1);
    return [p(0, y, 0), p(L, y, 0)] as const;
  });
  return {
    width: size.width,
    height: size.height,
    front: [p(0, 0, 0), p(L, 0, 0), p(L, H, 0), p(0, H, 0)],
    side: [p(L, 0, 0), p(L, 0, D), p(L, H, D), p(L, H, 0)],
    top: [p(0, H, 0), p(L, H, 0), p(L, H, D), p(0, H, D)],
    doorLines,
    handles,
    shelfLines,
    legs: [],
  };
}

export function points(poly: readonly Point[]): string {
  return poly.map(([x, y]) => `${x},${y}`).join(" ");
}

/** Pul — faqat ko'rsatish uchun (hisob serverda Decimal'da). */
/** Narx: saytning umumiy formatlovchisi (server va brauzerda bir xil — hydration xatosiz). */
export function formatMoney(amount: string, currency: string, intlLocale: string): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${amount} ${currency}`;
  // Butun son bo'lsa kasr qismi ko'rsatilmaydi (oldingi xatti-harakat saqlanadi).
  const text = value % 1 === 0 ? String(Math.trunc(value)) : amount;
  return siteFormatMoney(text, currency, intlLocale);
}

// --- So'rovlar -------------------------------------------------------------------------------

export interface CalcRequest extends Dimensions {
  template: string;
  style: string | null;
  lang: Locale;
}

export type FurnitureError =
  | "range"
  | "rate_limited"
  | "name_required"
  | "phone_invalid"
  | "consent_required"
  | "payment_unavailable"
  | "invalid"
  | "network";

export function classifyFurnitureError(status: number, body: unknown): FurnitureError {
  if (status === 429) return "rate_limited";
  const code = str(record(record(body).error).code);
  if (code === "furniture.param_range") return "range";
  if (code === "furniture.payment_unavailable") return "payment_unavailable";
  if (code === "furniture.consent_required") return "consent_required";
  if (code === "validation.phone" || code === "site.contact_required") return "phone_invalid";
  if (status === 422 || status === 400) return "invalid";
  return "network";
}

type Fetcher = typeof fetch;

export async function requestCalculation(
  apiUrl: string,
  slug: string,
  request: CalcRequest,
  options: { fetcher?: Fetcher; signal?: AbortSignal } = {},
): Promise<{ ok: true; result: CalcResult } | { ok: false; error: FurnitureError }> {
  const fetcher = options.fetcher ?? fetch;
  try {
    const response = await fetcher(
      `${apiUrl}/api/v1/public/${encodeURIComponent(slug)}/furniture/calculate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(request),
        credentials: "omit",
        signal: options.signal,
      },
    );
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, error: classifyFurnitureError(response.status, body) };
    const result = parseCalcResult(body);
    return result ? { ok: true, result } : { ok: false, error: "network" };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { ok: false, error: "network" };
  }
}

export interface PreorderValues {
  name?: string | null;
  phone?: string | null;
  city?: string | null;
  message?: string | null;
  payment: PaymentMethod;
  consent: boolean;
  website?: string | null;
}

export interface PreorderPayload extends CalcRequest {
  name: string;
  phone: string;
  city: string | null;
  message: string | null;
  payment: PaymentMethod;
  attribution: Attribution;
  consent: { processing: boolean; marketing: boolean };
  website: string;
}

function clean(value: string | null | undefined, limit: number): string | null {
  const trimmed = (value ?? "").replace(/\s+/g, " ").trim();
  return trimmed ? trimmed.slice(0, limit) : null;
}

/** Yuborishdan oldin tekshiruv: ism, to'g'ri telefon, rozilik (server ham tekshiradi). */
export function validatePreorder(values: PreorderValues): FurnitureError[] {
  const errors: FurnitureError[] = [];
  if (!clean(values.name, 300)) errors.push("name_required");
  if (!normalizePhone(values.phone)) errors.push("phone_invalid");
  if (!values.consent) errors.push("consent_required");
  return errors;
}

export function buildPreorderPayload(
  request: CalcRequest,
  values: PreorderValues,
  options: { attribution: Attribution; marketingConsent: boolean },
): PreorderPayload {
  const message = (values.message ?? "").replace(/\r\n?/g, "\n").trim();
  return {
    ...request,
    name: clean(values.name, 300) ?? "",
    phone: normalizePhone(values.phone) ?? "",
    city: clean(values.city, 300),
    message: message ? message.slice(0, 2000) : null,
    payment: values.payment,
    attribution: options.attribution,
    consent: { processing: values.consent, marketing: options.marketingConsent },
    website: "",
  };
}

export async function submitPreorder(
  apiUrl: string,
  slug: string,
  payload: PreorderPayload,
  fetcher: Fetcher = fetch,
): Promise<{ ok: true; reference: string } | { ok: false; error: FurnitureError }> {
  try {
    const response = await fetcher(
      `${apiUrl}/api/v1/public/${encodeURIComponent(slug)}/furniture/preorders`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
        credentials: "omit",
      },
    );
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, error: classifyFurnitureError(response.status, body) };
    return { ok: true, reference: str(record(body).reference) };
  } catch {
    return { ok: false, error: "network" };
  }
}

/** `"{name}: {L} sm"` + qiymatlar → matn (lug'at shablonlari uchun). */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/** Mijozga ko'rsatiladigan qisqa raqam (to'liq kalit — Pixel/CAPI event_id). */
export function shortRef(reference: string): string {
  return reference ? `#${reference.slice(-6).toUpperCase()}` : "—";
}
