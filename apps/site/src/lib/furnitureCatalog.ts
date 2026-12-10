/**
 * "Mening mebelim" katalogi — sayt tomonidagi sof yordamchilar (testlanadi; DOM va `server-only`
 * yo'q): xonalar/modullar, to'plamlar, to'plam narxi so'rovi va buyurtma payload'i, JSON-LD.
 *
 * To'plam narxi faqat serverda hisoblanadi (`POST .../collections/{code}/quote`): brauzer
 * miqdorlarni yuboradi va javobdagi jami summani ko'rsatadi — o'zi qo'shib chiqmaydi.
 */

import type { Attribution } from "./attribution";
import {
  PAYMENT_METHODS,
  classifyFurnitureError,
  type FurnitureError,
  type PaymentMethod,
} from "./furniture";
import type { Locale } from "./i18n/locales";
import { normalizePhone } from "./leads";

export type NodeKind = "room" | "category";

export interface FurnitureNode {
  kind: NodeKind;
  code: string;
  name: string;
  description: string;
  image: string | null;
  productsCount: number;
  collectionsCount: number;
}

export interface FurnitureProduct {
  sku: string;
  name: string;
  description: string;
  unit: string;
  photos: string[];
  price: string | null;
  currency: string;
}

export interface Installment {
  months: number;
  markupPercent: string;
  total: string;
  monthlyPayment: string;
}

export interface CollectionCard {
  code: string;
  name: string;
  room: string | null;
  roomName: string | null;
  photo: string | null;
  photosCount: number;
  itemsCount: number;
  isPopular: boolean;
  priceFrom: string | null;
  currency: string;
  installment: Installment | null;
}

export interface NodePage {
  node: FurnitureNode;
  products: FurnitureProduct[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  collections: CollectionCard[];
}

export interface CollectionItem {
  sku: string;
  name: string;
  unit: string;
  photo: string | null;
  unitPrice: string | null;
  defaultQty: number;
  minQty: number;
  maxQty: number;
  optional: boolean;
}

export interface CharacteristicGroup {
  title: string;
  items: { label: string; value: string }[];
}

export interface QuoteLine {
  sku: string;
  name: string;
  qty: number;
  unitPrice: string | null;
  lineTotal: string | null;
}

export interface SetQuote {
  collection: string;
  currency: string;
  lines: QuoteLine[];
  itemsCount: number;
  total: string | null;
  priceComplete: boolean;
  installment: Installment | null;
}

export interface CollectionDetail extends CollectionCard {
  description: string;
  photos: string[];
  characteristics: CharacteristicGroup[];
  deliveryNote: string;
  items: CollectionItem[];
  paymentMethods: PaymentMethod[];
  quote: SetQuote | null;
}

// --- Tekshiruv (API javobi ishonchsiz: noto'g'ri yozuv tashlab yuboriladi) --------------------

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function optStr(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function int(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isInteger(value) ? value : fallback;
}

/** Pul summasi — satr (Decimal), faqat raqam ko'rinishida bo'lsa. */
function money(value: unknown): string | null {
  return typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) ? value : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string" && v.length > 0)
    : [];
}

function list<T>(value: unknown, parse: (item: unknown) => T | null): T[] {
  return Array.isArray(value) ? value.map(parse).filter((v): v is T => v !== null) : [];
}

export function parseNode(value: unknown): FurnitureNode | null {
  const raw = record(value);
  const code = str(raw.code);
  if (!code || (raw.kind !== "room" && raw.kind !== "category")) return null;
  return {
    kind: raw.kind,
    code,
    name: str(raw.name) || code,
    description: str(raw.description),
    image: optStr(raw.image),
    productsCount: int(raw.products_count),
    collectionsCount: int(raw.collections_count),
  };
}

export function parseNodes(value: unknown): FurnitureNode[] {
  return list(value, parseNode);
}

export function parseFurnitureProduct(value: unknown): FurnitureProduct | null {
  const raw = record(value);
  const sku = str(raw.sku);
  if (!sku) return null;
  return {
    sku,
    name: str(raw.name) || sku,
    description: str(raw.description),
    unit: str(raw.unit),
    photos: strings(raw.photos),
    price: money(raw.price),
    currency: str(raw.currency, "USD"),
  };
}

export function parseInstallment(value: unknown): Installment | null {
  const raw = record(value);
  const months = int(raw.months);
  const total = money(raw.total);
  const monthly = money(raw.monthly_payment);
  if (months <= 0 || total === null || monthly === null) return null;
  return {
    months,
    markupPercent: str(raw.markup_percent, "0"),
    total,
    monthlyPayment: monthly,
  };
}

export function parseCollectionCard(value: unknown): CollectionCard | null {
  const raw = record(value);
  const code = str(raw.code);
  if (!code) return null;
  return {
    code,
    name: str(raw.name) || code,
    room: optStr(raw.room),
    roomName: optStr(raw.room_name),
    photo: optStr(raw.photo),
    photosCount: int(raw.photos_count),
    itemsCount: int(raw.items_count),
    isPopular: raw.is_popular === true,
    priceFrom: money(raw.price_from),
    currency: str(raw.currency, "USD"),
    installment: parseInstallment(raw.installment),
  };
}

export function parseCollectionCards(value: unknown): CollectionCard[] {
  return list(value, parseCollectionCard);
}

export function parseNodePage(value: unknown): NodePage | null {
  const raw = record(value);
  const node = parseNode(raw.node);
  if (!node) return null;
  const pageSize = Math.max(1, int(raw.page_size, 24));
  return {
    node,
    products: list(raw.products, parseFurnitureProduct),
    total: Math.max(0, int(raw.total)),
    page: Math.max(1, int(raw.page, 1)),
    pageSize,
    pages: Math.max(1, int(raw.pages, 1)),
    collections: parseCollectionCards(raw.collections),
  };
}

function parseQuoteLine(value: unknown): QuoteLine | null {
  const raw = record(value);
  const sku = str(raw.sku);
  if (!sku) return null;
  return {
    sku,
    name: str(raw.name) || sku,
    qty: int(raw.qty),
    unitPrice: money(raw.unit_price),
    lineTotal: money(raw.line_total),
  };
}

export function parseQuote(value: unknown): SetQuote | null {
  const raw = record(value);
  if (!Array.isArray(raw.lines)) return null;
  const total = money(raw.total);
  return {
    collection: str(raw.collection),
    currency: str(raw.currency, "USD"),
    lines: list(raw.lines, parseQuoteLine),
    itemsCount: int(raw.items_count),
    total,
    priceComplete: raw.price_complete === true && total !== null,
    installment: parseInstallment(raw.installment),
  };
}

function parseItem(value: unknown): CollectionItem | null {
  const raw = record(value);
  const sku = str(raw.sku);
  if (!sku) return null;
  const minQty = Math.max(0, int(raw.min_qty));
  const maxQty = Math.max(minQty, int(raw.max_qty, minQty));
  const defaultQty = Math.min(maxQty, Math.max(minQty, int(raw.default_qty, minQty)));
  return {
    sku,
    name: str(raw.name) || sku,
    unit: str(raw.unit),
    photo: optStr(raw.photo),
    unitPrice: money(raw.unit_price),
    defaultQty,
    minQty,
    maxQty,
    optional: minQty === 0,
  };
}

function parseGroup(value: unknown): CharacteristicGroup | null {
  const raw = record(value);
  const items = list(raw.items, (item) => {
    const r = record(item);
    const label = str(r.label);
    const val = str(r.value);
    return label && val ? { label, value: val } : null;
  });
  return items.length ? { title: str(raw.title), items } : null;
}

export function parseCollection(value: unknown): CollectionDetail | null {
  const card = parseCollectionCard(value);
  if (!card) return null;
  const raw = record(value);
  const payments = Array.isArray(raw.payment_methods)
    ? raw.payment_methods.filter((p): p is PaymentMethod =>
        (PAYMENT_METHODS as readonly unknown[]).includes(p),
      )
    : [];
  return {
    ...card,
    description: str(raw.description),
    photos: strings(raw.photos),
    characteristics: list(raw.characteristics, parseGroup),
    deliveryNote: str(raw.delivery_note),
    items: list(raw.items, parseItem),
    paymentMethods: payments.length ? [...new Set(payments)] : ["cash"],
    quote: parseQuote(raw.quote),
  };
}

// --- Miqdorlar --------------------------------------------------------------------------------

export type Quantities = Record<string, number>;

export function defaultQuantities(items: readonly CollectionItem[]): Quantities {
  return Object.fromEntries(items.map((item) => [item.sku, item.defaultQty]));
}

/** −/+ tugmasi: chegaradan chiqmaydi (server ham tekshiradi). */
export function stepQuantity(
  quantities: Quantities,
  item: CollectionItem,
  delta: number,
): Quantities {
  const current = quantities[item.sku] ?? item.defaultQty;
  const next = Math.min(item.maxQty, Math.max(item.minQty, current + delta));
  return next === current ? quantities : { ...quantities, [item.sku]: next };
}

export function quoteItems(
  items: readonly CollectionItem[],
  quantities: Quantities,
): { sku: string; qty: number }[] {
  return items.map((item) => ({ sku: item.sku, qty: quantities[item.sku] ?? item.defaultQty }));
}

export function selectedCount(items: readonly CollectionItem[], quantities: Quantities): number {
  return quoteItems(items, quantities).reduce((sum, line) => sum + line.qty, 0);
}

/** Barqaror kalit (eski javobni yangisidan ajratish uchun). */
export function quantitiesKey(items: readonly CollectionItem[], quantities: Quantities): string {
  return quoteItems(items, quantities)
    .map((line) => `${line.sku}:${line.qty}`)
    .join("|");
}

// --- So'rovlar --------------------------------------------------------------------------------

type Fetcher = typeof fetch;

function collectionUrl(apiUrl: string, slug: string, code: string, action: string): string {
  return `${apiUrl}/api/v1/public/${encodeURIComponent(slug)}/furniture/collections/${encodeURIComponent(code)}/${action}`;
}

export function classifySetError(status: number, body: unknown): FurnitureError {
  const code = str(record(record(body).error).code);
  if (code === "furniture.qty_range" || code === "furniture.empty_set") return "range";
  return classifyFurnitureError(status, body);
}

export async function requestSetQuote(
  apiUrl: string,
  slug: string,
  code: string,
  body: { items: { sku: string; qty: number }[]; lang: Locale },
  options: { fetcher?: Fetcher; signal?: AbortSignal } = {},
): Promise<{ ok: true; quote: SetQuote } | { ok: false; error: FurnitureError }> {
  const fetcher = options.fetcher ?? fetch;
  try {
    const response = await fetcher(collectionUrl(apiUrl, slug, code, "quote"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      credentials: "omit",
      signal: options.signal,
    });
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, error: classifySetError(response.status, data) };
    const quote = parseQuote(data);
    return quote ? { ok: true, quote } : { ok: false, error: "network" };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { ok: false, error: "network" };
  }
}

export interface SetOrderValues {
  name?: string | null;
  phone?: string | null;
  city?: string | null;
  message?: string | null;
  payment: PaymentMethod;
  consent: boolean;
}

export interface SetOrderPayload {
  items: { sku: string; qty: number }[];
  lang: Locale;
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

export function validateSetOrder(values: SetOrderValues, count: number): FurnitureError[] {
  const errors: FurnitureError[] = [];
  if (count <= 0) errors.push("range");
  if (!clean(values.name, 300)) errors.push("name_required");
  if (!normalizePhone(values.phone)) errors.push("phone_invalid");
  if (!values.consent) errors.push("consent_required");
  return errors;
}

export function buildSetOrderPayload(
  items: { sku: string; qty: number }[],
  lang: Locale,
  values: SetOrderValues,
  options: { attribution: Attribution; marketingConsent: boolean },
): SetOrderPayload {
  const message = (values.message ?? "").replace(/\r\n?/g, "\n").trim();
  return {
    items,
    lang,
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

export async function submitSetOrder(
  apiUrl: string,
  slug: string,
  code: string,
  payload: SetOrderPayload,
  fetcher: Fetcher = fetch,
): Promise<{ ok: true; reference: string } | { ok: false; error: FurnitureError }> {
  try {
    const response = await fetcher(collectionUrl(apiUrl, slug, code, "order"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      credentials: "omit",
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, error: classifySetError(response.status, body) };
    return { ok: true, reference: str(record(body).reference) };
  } catch {
    return { ok: false, error: "network" };
  }
}

// --- Yo'llar, sahifalash, JSON-LD ------------------------------------------------------------

export const MEBEL_PATH = "/mebel";

export function nodePath(node: { kind: NodeKind; code: string }): string {
  return `${MEBEL_PATH}/${node.kind === "room" ? "xona" : "modul"}/${encodeURIComponent(node.code)}`;
}

export function collectionPath(code: string): string {
  return `${MEBEL_PATH}/toplam/${encodeURIComponent(code)}`;
}

/** `?page=` — butun musbat son, aks holda 1. */
export function parsePage(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !/^\d{1,4}$/.test(value)) return 1;
  return Math.max(1, Number.parseInt(value, 10));
}

/**
 * Raqamli sahifalash: birinchi, oxirgi, joriy ±1 va orasida "…" (`null`).
 * Masalan 10 sahifa, joriy 5 → [1, null, 4, 5, 6, null, 10].
 */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  const set = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const sorted = [...set].sort((a, b) => a - b);
  const result: (number | null)[] = [];
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && p - prev > 1) result.push(null);
    result.push(p);
  });
  return result;
}

/** ItemList: har bir element — saytdagi sahifa (mutlaq manzil). Bo'sh ro'yxatga — null. */
export function catalogItemList(
  base: string,
  lang: Locale,
  name: string,
  entries: { name: string; path: string }[],
): unknown | null {
  if (!entries.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: entries.length,
    itemListElement: entries.map((entry, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: `${base}/${lang}${entry.path}`,
      name: entry.name,
    })),
  };
}

/**
 * To'plam uchun Product JSON-LD: `offers` faqat server hisoblagan haqiqiy narx bo'lsa (narx
 * o'ylab topilmaydi; narxsiz Product Google uchun yaroqsiz — `null`).
 */
export function collectionJsonLd(input: {
  base: string;
  lang: Locale;
  collection: CollectionDetail;
  images: string[];
  brand: string;
}): unknown | null {
  const { collection } = input;
  if (!collection.priceFrom) return null;
  const url = `${input.base}/${input.lang}${collectionPath(collection.code)}`;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    sku: collection.code,
    name: collection.name,
    url,
    ...(collection.description ? { description: collection.description } : {}),
    ...(collection.roomName ? { category: collection.roomName } : {}),
    ...(input.images.length ? { image: input.images } : {}),
    brand: { "@type": "Brand", name: input.brand },
    offers: {
      "@type": "Offer",
      price: collection.priceFrom,
      priceCurrency: collection.currency,
      url,
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@id": `${input.base}/#organization` },
    },
  };
}

/** Rasm bo'lmaganda chiziladigan siluet (faqat ko'rinish; kod — tenant ma'lumoti, taxmin). */
export type Silhouette = "bed" | "wardrobe" | "dresser" | "desk" | "sofa" | "kitchen" | "set";

export function silhouetteFor(hint: string): Silhouette {
  const text = hint.toLowerCase();
  if (/sofa|divan|upholster|yumshoq|armchair|kreslo|living|mehmon/.test(text)) return "sofa";
  if (/kitchen|oshxona/.test(text)) return "kitchen";
  if (/wardrobe|shkaf|javon|shelv|stellaj|hall|dahliz/.test(text)) return "wardrobe";
  if (/night|tumba|dresser|komod|mirror|ko.zgu|tv/.test(text)) return "dresser";
  if (/desk|stol|table|kids|bolalar/.test(text)) return "desk";
  if (/bed|karavot|mattress|matras|yotoq/.test(text)) return "bed";
  return "set";
}
