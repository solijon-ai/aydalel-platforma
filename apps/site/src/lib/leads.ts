/**
 * Forma → API so'rovi (`POST /api/v1/public/{slug}/leads`). Payload qurish va xatolarni
 * tasniflash sof funksiyalar (testlanadi); `submitLead` faqat brauzerdan chaqiriladi.
 */

import type { Attribution } from "./attribution";
import { isCountryCode } from "./countries";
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
  /** Formadagi "ma'lumotlarimni qayta ishlashga roziman" belgisi qo'yilganmi. */
  processingConsent: boolean;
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

/**
 * Telefon → server qabul qiladigan ko'rinish yoki `null` (xato ko'rsatiladi).
 *
 *  - `+` yoki `00` bilan boshlangan xalqaro raqam (7–15 raqam) → `+998901234567`;
 *  - `+` siz, lekin mamlakat kodi bilan to'liq yozilgan raqam: 12–15 raqam (`998901234567`) yoki
 *    `7` bilan boshlangan 11 raqam (Rossiya/Qozog'iston) → `+…`;
 *  - mahalliy 9 xonali raqam (`90 123 45 67`) — o'zgarishsiz raqamlar ko'rinishida yuboriladi:
 *    mamlakat kodini server kompaniya sozlamasidan (`phone_country_code`) qo'shadi. Ichki bozor
 *    mijozi raqamini odatda kodsiz yozadi — uni rad etish so'rovni yo'qotish demak.
 * Boshqa qisqa/ikki ma'noli raqamlar (`0` yoki `8` bilan boshlangan mahalliy yozuvlar) va harf
 * aralashgan qiymat rad etiladi — forma to'liq raqamni so'raydi.
 */
export function normalizePhone(value: string | null | undefined): string | null {
  const raw = text(value, 40);
  if (!raw || !/^[\d+()\s.\-/]+$/.test(raw)) return null;
  if ((raw.match(/\+/g) ?? []).length > 1) return null;
  let digits = raw.replace(/\D/g, "");
  let explicit = /^[^\d]*\+/.test(raw);
  if (!explicit && raw.includes("+")) return null;
  if (!explicit && digits.startsWith("00")) {
    digits = digits.slice(2);
    explicit = true;
  }
  if (!explicit && /^[1-9]\d{8}$/.test(digits)) return digits;
  const valid = explicit
    ? /^[1-9]\d{6,14}$/.test(digits)
    : /^[1-9]\d{11,14}$/.test(digits) || /^7\d{10}$/.test(digits);
  return valid ? `+${digits}` : null;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export function normalizeEmail(value: string | null | undefined): string | null {
  const email = text(value, 320)?.toLowerCase() ?? null;
  return email && EMAIL_RE.test(email) ? email : null;
}

/** ISO 3166-1 alpha-2 kodi (katta harf); ro'yxatda yo'q yoki 2 harf bo'lmasa — `null`. */
export function normalizeCountry(value: string | null | undefined): string | null {
  const code = text(value, 10)?.toUpperCase() ?? null;
  return code && isCountryCode(code) ? code : null;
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
    consent: { marketing: options.marketingConsent, processing: options.processingConsent },
    website: "",
  };
}

export type LeadError =
  | "name_required"
  | "contact_required"
  | "phone_invalid"
  | "email_invalid"
  | "consent_required"
  | "rate_limited"
  | "invalid"
  | "network";

/** Maydonga bog'lanadigan xatolar (forma har birini o'z maydoni ostida ko'rsatadi). */
export interface LeadFieldErrors {
  name?: "name_required";
  phone?: "contact_required" | "phone_invalid";
  email?: "email_invalid";
  consent?: "consent_required";
}

export const LEAD_FIELD_ORDER = ["name", "phone", "email", "consent"] as const;
export type LeadErrorField = (typeof LEAD_FIELD_ORDER)[number];

function filled(value: string | null | undefined): boolean {
  return Boolean(value && value.trim());
}

/**
 * Yuborishdan oldingi tekshiruv — foydalanuvchi yozgan qiymatlar bo'yicha (payload'da noto'g'ri
 * telefon/email allaqachon `null` bo'ladi, shuning uchun xato shu yerda ushlanadi, jim tashlab
 * yuborilmaydi). Ism shart; telefon yoki email — kamida bittasi va yozilgani to'g'ri bo'lishi shart.
 */
export function validateLeadForm(
  values: LeadFormValues,
  options: { processingConsent: boolean },
): LeadFieldErrors {
  const errors: LeadFieldErrors = {};
  if (!text(values.name, 300)) errors.name = "name_required";
  const hasPhone = filled(values.phone);
  const hasEmail = filled(values.email);
  if (hasPhone && !normalizePhone(values.phone)) errors.phone = "phone_invalid";
  if (hasEmail && !normalizeEmail(values.email)) errors.email = "email_invalid";
  if (!hasPhone && !hasEmail) errors.phone = "contact_required";
  if (!options.processingConsent) errors.consent = "consent_required";
  return errors;
}

/** Birinchi xatoli maydon (fokus shu maydonga o'tadi); xato yo'q bo'lsa `null`. */
export function firstInvalidField(errors: LeadFieldErrors): LeadErrorField | null {
  return LEAD_FIELD_ORDER.find((field) => errors[field] !== undefined) ?? null;
}

/** Payload darajasidagi oxirgi tekshiruv (server ham tekshiradi). */
export function validateLead(payload: LeadPayload): LeadError | null {
  if (!payload.name) return "name_required";
  if (!payload.phone && !payload.email) return "contact_required";
  if (!payload.consent.processing) return "consent_required";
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
  if (code === "validation.phone") return "phone_invalid";
  if (code === "validation.email") return "email_invalid";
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
