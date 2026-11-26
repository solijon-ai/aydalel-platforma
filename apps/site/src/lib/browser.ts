/**
 * Faqat brauzerda ishlaydigan yordamchilar: cookie, rozilik, reklama hodisalari.
 * Sof mantiq `attribution.ts` va `leads.ts` da; bu yerda faqat DOM bilan bog'lash.
 */

import {
  ATTRIBUTION_COOKIE,
  ATTRIBUTION_MAX_AGE_SECONDS,
  attributionNeedsConsent,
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

function browserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * So'rov manbasini 90 kunlik cookie'da saqlash va tashrifni serverga yuborish mumkinmi:
 * rozilik talab qilinadigan hududda (Yevropa) — faqat "Roziman"dan keyin.
 */
export function attributionPersistAllowed(): boolean {
  return !attributionNeedsConsent(browserTimeZone()) || readConsent() === "granted";
}

function sessionAttribution(): AttributionState | null {
  try {
    return parseAttributionCookie(sessionStorage.getItem(ATTRIBUTION_COOKIE));
  } catch {
    return null;
  }
}

export function readAttributionState(): AttributionState | null {
  if (typeof document === "undefined") return null;
  return (
    parseAttributionCookie(readCookie(document.cookie, ATTRIBUTION_COOKIE)) ?? sessionAttribution()
  );
}

/**
 * Ruxsat bo'lsa — 90 kunlik cookie; bo'lmasa faqat joriy sessiya (yorliq yopilguncha), cookie
 * o'chiriladi. Sessiyada turgan manba forma yuborilganda so'rovga baribir qo'shiladi.
 */
export function writeAttributionState(state: AttributionState): void {
  const value = serializeAttributionCookie(state);
  const persist = attributionPersistAllowed();
  document.cookie = cookieString(ATTRIBUTION_COOKIE, persist ? value : "", {
    maxAgeSeconds: persist ? ATTRIBUTION_MAX_AGE_SECONDS : 0,
    secure: secure(),
  });
  try {
    if (persist) sessionStorage.removeItem(ATTRIBUTION_COOKIE);
    else sessionStorage.setItem(ATTRIBUTION_COOKIE, value);
  } catch {
    // sessionStorage yopiq (maxfiy rejim) — manba faqat shu sahifada qoladi
  }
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
