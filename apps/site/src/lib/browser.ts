/**
 * Faqat brauzerda ishlaydigan yordamchilar: cookie, rozilik, reklama hodisalari.
 * Sof mantiq `attribution.ts` va `leads.ts` da; bu yerda faqat DOM bilan bog'lash.
 */

import {
  ATTRIBUTION_COOKIE,
  ATTRIBUTION_MAX_AGE_SECONDS,
  cookieString,
  parseAttributionCookie,
  readCookie,
  serializeAttributionCookie,
  toAttribution,
  type Attribution,
  type AttributionState,
} from "./attribution";
import { LOCALE_COOKIE } from "./i18n/locales";

export const CONSENT_COOKIE = "_consent";
export const CONSENT_EVENT = "site:consent";
const CONSENT_MAX_AGE = 180 * 24 * 60 * 60;

export type ConsentState = "granted" | "denied" | null;

function secure(): boolean {
  return typeof location !== "undefined" && location.protocol === "https:";
}

export function readAttributionState(): AttributionState | null {
  if (typeof document === "undefined") return null;
  return parseAttributionCookie(readCookie(document.cookie, ATTRIBUTION_COOKIE));
}

export function writeAttributionState(state: AttributionState): void {
  document.cookie = cookieString(ATTRIBUTION_COOKIE, serializeAttributionCookie(state), {
    maxAgeSeconds: ATTRIBUTION_MAX_AGE_SECONDS,
    secure: secure(),
  });
}

export function currentAttribution(): Attribution {
  return toAttribution(readAttributionState());
}

export function readConsent(): ConsentState {
  if (typeof document === "undefined") return null;
  const value = readCookie(document.cookie, CONSENT_COOKIE);
  return value === "granted" || value === "denied" ? value : null;
}

export function writeConsent(value: "granted" | "denied" | null): void {
  document.cookie = cookieString(CONSENT_COOKIE, value ?? "", {
    maxAgeSeconds: value ? CONSENT_MAX_AGE : 0,
    secure: secure(),
  });
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: value }));
}

/** Foydalanuvchi o'zi tanlagan til (keyingi kirishda `/` shu tilga yo'naltiriladi). */
export function rememberLocale(code: string): void {
  document.cookie = cookieString(LOCALE_COOKIE, code, {
    maxAgeSeconds: 365 * 24 * 60 * 60,
    secure: secure(),
  });
}

type Fbq = (...args: unknown[]) => void;
type Gtag = (...args: unknown[]) => void;

/** Muvaffaqiyatli forma: Pixel `Lead` va gtag `generate_lead` (event_id — CAPI dedup uchun). */
export function trackLead(reference: string, kind: string): void {
  if (readConsent() !== "granted" || !reference) return;
  const w = window as unknown as { fbq?: Fbq; gtag?: Gtag };
  w.fbq?.("track", "Lead", { content_category: kind }, { eventID: reference });
  w.gtag?.("event", "generate_lead", { event_id: reference, lead_kind: kind });
}
