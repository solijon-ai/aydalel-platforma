/**
 * Forma → API so'rovi (`POST /api/v1/public/{slug}/leads`). Payload qurish va xatolarni
 * tasniflash sof funksiyalar (testlanadi); `submitLead` faqat brauzerdan chaqiriladi.
 */

import type { Attribution } from "./attribution";
import type { Locale } from "./i18n/locales";

export const LEAD_KINDS = [
  "price_request",
  "sample_request",
  "catalog_download",
  "partner_request",
  "callback",
  "calculator",
  "export_inquiry",
  "house_request",
  "chat",
] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

/** API `LeadIn` sxemasi. */
export interface LeadPayload {
  kind: LeadKind;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  country: string | null;
  city: string | null;
  message: string | null;
  product_skus: string[];
  quantity: string | null;
  lang: Locale;
  attribution: Attribution;
  consent: { marketing: boolean; processing: boolean };
  /** Bot tuzog'i: odam ko'rmaydi, doim bo'sh yuboriladi. */
  website: string;
}

export interface LeadFormValues {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  country?: string | null;
  city?: string | null;
  message?: string | null;
  quantity?: string | null;
  /** Yashirin maydon qiymati — to'ldirilgan bo'lsa bot. */
  website?: string | null;
}

export interface BuildLeadOptions {
  kind: LeadKind;
  lang: Locale;
  attribution: Attribution;
  /** Cookie bannerida reklama/marketing roziligi berilganmi. */
  marketingConsent: boolean;
  productSkus?: readonly string[];
  /** Forma matniga qo'shiladigan tizim qatori (masalan, kalkulyator natijasi). */
  extraMessage?: string | null;
}

function text(value: string | null | undefined, limit: number): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed ? trimmed.slice(0, limit) : null;
}

function multiline(value: string | null | undefined, limit: number): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.replace(/\r\n?/g, "\n").trim();
  return trimmed ? trimmed.slice(0, limit) : null;
}

/** Telefon: faqat raqam, `+`, bo'shliq, qavs va chiziqcha qoladi. */
export function normalizePhone(value: string | null | undefined): string | null {
  const cleaned = text(value, 40)?.replace(/[^\d+()\s-]/g, "") ?? "";
  const digits = cleaned.replace(/\D/g, "");
  return digits.length >= 7 ? cleaned.trim() : null;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export function normalizeEmail(value: string | null | undefined): string | null {
  const email = text(value, 320)?.toLowerCase() ?? null;
  return email && EMAIL_RE.test(email) ? email : null;
}

export function normalizeCountry(value: string | null | undefined): string | null {
  const code = text(value, 2)?.toUpperCase() ?? null;
  return code && /^[A-Z]{2}$/.test(code) ? code : null;
}

export function buildLeadPayload(values: LeadFormValues, options: BuildLeadOptions): LeadPayload {
  const message = [multiline(values.message, 3000), multiline(options.extraMessage, 1000)]
    .filter(Boolean)
    .join("\n\n");
  const skus = Array.from(
    new Set((options.productSkus ?? []).map((sku) => sku.trim()).filter(Boolean)),
  ).slice(0, 20);
  return {
    kind: options.kind,
    name: text(values.name, 300) ?? "",
    phone: normalizePhone(values.phone),
    email: normalizeEmail(values.email),
    company: text(values.company, 300),
    country: normalizeCountry(values.country),
    city: text(values.city, 300),
    message: message ? message.slice(0, 4000) : null,
    product_skus: skus,
    quantity: text(values.quantity, 40),
    lang: options.lang,
    attribution: options.attribution,
    consent: { marketing: options.marketingConsent, processing: true },
    website: "",
  };
}

export type LeadError =
  "name_required" | "contact_required" | "rate_limited" | "invalid" | "network";

/** Yuborishdan oldingi tekshiruv (server ham tekshiradi). */
export function validateLead(payload: LeadPayload): LeadError | null {
  if (!payload.name) return "name_required";
  if (!payload.phone && !payload.email) return "contact_required";
  return null;
}

/** API xato javobini (`{"error": {"code", ...}}`) forma xabari turiga o'giradi. */
export function classifyLeadError(status: number, body: unknown): LeadError {
  if (status === 429) return "rate_limited";
  const code =
    body && typeof body === "object" && "error" in body
      ? (body as { error?: { code?: unknown } }).error?.code
      : undefined;
  if (code === "site.contact_required") return "contact_required";
  if (status === 422 || status === 400) return "invalid";
  return "network";
}

export type LeadResult = { ok: true; reference: string } | { ok: false; error: LeadError };

export async function submitLead(
  apiUrl: string,
  slug: string,
  payload: LeadPayload,
  fetcher: typeof fetch = fetch,
): Promise<LeadResult> {
  const local = validateLead(payload);
  if (local) return { ok: false, error: local };
  try {
    const response = await fetcher(`${apiUrl}/api/v1/public/${encodeURIComponent(slug)}/leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      credentials: "omit",
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.status === 201 || response.ok) {
      const reference =
        body && typeof body === "object" && "reference" in body
          ? String((body as { reference: unknown }).reference)
          : "";
      return { ok: true, reference };
    }
    return { ok: false, error: classifyLeadError(response.status, body) };
  } catch {
    return { ok: false, error: "network" };
  }
}
