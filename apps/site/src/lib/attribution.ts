/**
 * Reklama kuzatuvi (CLAUDE.md 7.8, 9): UTM, click ID va QR manba kodi birinchi tomon cookie'sida
 * 90 kun saqlanadi va har bir formaga qo'shiladi. Bu fayl sof funksiyalar — DOM'ga tegmaydi.
 *
 * Qoida (API standarti bilan bir xil — "oxirgi to'g'ridan-to'g'ri bo'lmagan tegish"):
 * - URL'da kampaniya parametri bo'lsa, saqlangan tegish yangisiga almashtiriladi;
 * - parametr bo'lmasa (to'g'ridan-to'g'ri kirish), avvalgi tegish o'zgarmaydi;
 * - hech narsa saqlanmagan bo'lsa, birinchi kirish sahifasi va referrer yoziladi.
 */

export const ATTRIBUTION_COOKIE = "_att";
export const ATTRIBUTION_MAX_AGE_DAYS = 90;
export const ATTRIBUTION_MAX_AGE_SECONDS = ATTRIBUTION_MAX_AGE_DAYS * 24 * 60 * 60;

/** API `Attribution` sxemasi (packages/shared-types/openapi.json). */
export interface Attribution {
  visitor_id: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  gclid: string | null;
  fbclid: string | null;
  ttclid: string | null;
  source_code: string | null;
  landing_url: string | null;
  referrer: string | null;
}

export const CAMPAIGN_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "gclid",
  "fbclid",
  "ttclid",
  "source_code",
] as const;
export type CampaignKey = (typeof CAMPAIGN_KEYS)[number];
export type CampaignParams = Partial<Record<CampaignKey, string>>;

/** Cookie'dagi holat: tashrifchi ID va oxirgi hisobga olingan tegish. */
export interface AttributionState {
  v: 1;
  visitor_id: string;
  touch: CampaignParams & { landing_url?: string; referrer?: string; ts?: number };
}

const LIMITS: Record<CampaignKey, number> = {
  utm_source: 200,
  utm_medium: 200,
  utm_campaign: 200,
  utm_content: 200,
  utm_term: 200,
  gclid: 300,
  fbclid: 300,
  ttclid: 300,
  source_code: 64,
};
/** Cookie hajmi (4 KB) sig'ishi uchun URL'lar qisqartiriladi (API chegarasi 2000). */
const URL_LIMIT_IN_COOKIE = 500;
const VISITOR_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const SOURCE_CODE_RE = /^[a-z0-9][a-z0-9_.-]*$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

function clean(value: string | null | undefined, limit: number): string | undefined {
  if (value === null || value === undefined) return undefined;
  const trimmed = value.replace(CONTROL_CHARS, "").trim();
  return trimmed ? trimmed.slice(0, limit) : undefined;
}

/** QR / oflayn manba kodi (`?src=`): API naqshiga mos bo'lmasa tashlab yuboriladi. */
export function normalizeSourceCode(value: string | null | undefined): string | undefined {
  const code = clean(value, LIMITS.source_code)?.toLowerCase();
  return code && SOURCE_CODE_RE.test(code) ? code : undefined;
}

/** URL query'dan kampaniya parametrlarini oladi (`src` → `source_code`). */
export function parseCampaignParams(search: string | URLSearchParams): CampaignParams {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const result: CampaignParams = {};
  for (const key of CAMPAIGN_KEYS) {
    if (key === "source_code") continue;
    const value = clean(params.get(key), LIMITS[key]);
    if (value) result[key] = value;
  }
  const source = normalizeSourceCode(params.get("src") ?? params.get("source_code"));
  if (source) result.source_code = source;
  return result;
}

export function hasCampaignParams(params: CampaignParams): boolean {
  return CAMPAIGN_KEYS.some((key) => Boolean(params[key]));
}

/** Tashqi referrer (o'z saytimizdan bo'lmasa); bo'sh yoki ichki bo'lsa `undefined`. */
export function externalReferrer(
  referrer: string | null | undefined,
  ownHost: string,
): string | undefined {
  const value = clean(referrer, URL_LIMIT_IN_COOKIE);
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    return url.host === ownHost ? undefined : value;
  } catch {
    return undefined;
  }
}

/** Kriptografik tasodifiy tashrifchi ID (API: `^[A-Za-z0-9_-]+$`, ≤ 64). */
export function generateVisitorId(random: () => string = () => crypto.randomUUID()): string {
  return random()
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 64);
}

export function parseAttributionCookie(raw: string | null | undefined): AttributionState | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(decodeURIComponent(raw));
    if (!data || typeof data !== "object") return null;
    const record = data as Record<string, unknown>;
    if (record.v !== 1 || typeof record.visitor_id !== "string") return null;
    if (!VISITOR_ID_RE.test(record.visitor_id)) return null;
    const touchRaw =
      record.touch && typeof record.touch === "object"
        ? (record.touch as Record<string, unknown>)
        : {};
    const touch: AttributionState["touch"] = {};
    for (const key of CAMPAIGN_KEYS) {
      const value = touchRaw[key];
      if (typeof value !== "string") continue;
      const cleaned =
        key === "source_code" ? normalizeSourceCode(value) : clean(value, LIMITS[key]);
      if (cleaned) touch[key] = cleaned;
    }
    for (const key of ["landing_url", "referrer"] as const) {
      const value = touchRaw[key];
      if (typeof value === "string") {
        const cleaned = clean(value, URL_LIMIT_IN_COOKIE);
        if (cleaned) touch[key] = cleaned;
      }
    }
    if (typeof touchRaw.ts === "number" && Number.isFinite(touchRaw.ts)) touch.ts = touchRaw.ts;
    return { v: 1, visitor_id: record.visitor_id, touch };
  } catch {
    return null;
  }
}

export function serializeAttributionCookie(state: AttributionState): string {
  return encodeURIComponent(JSON.stringify(state));
}

export interface LandingInput {
  /** To'liq joriy URL (`location.href`). */
  url: string;
  /** `document.referrer`. */
  referrer?: string | null;
  now?: number;
  newVisitorId?: () => string;
}

/**
 * Kirishdagi URL va saqlangan holatdan yangi holatni hisoblaydi.
 * `campaign` — shu kirishda URL'da kampaniya parametri bo'lganmi (tashrifni API'ga yuborish uchun).
 */
export function resolveLanding(
  previous: AttributionState | null,
  input: LandingInput,
): { state: AttributionState; campaign: boolean; changed: boolean } {
  const url = new URL(input.url);
  const params = parseCampaignParams(url.searchParams);
  const campaign = hasCampaignParams(params);
  const visitorId = previous?.visitor_id ?? generateVisitorId(input.newVisitorId);
  const landing = clean(url.toString(), URL_LIMIT_IN_COOKIE);
  const referrer = externalReferrer(input.referrer, url.host);

  if (campaign) {
    const touch: AttributionState["touch"] = { ...params, ts: input.now ?? Date.now() };
    if (landing) touch.landing_url = landing;
    if (referrer) touch.referrer = referrer;
    return { state: { v: 1, visitor_id: visitorId, touch }, campaign, changed: true };
  }
  if (previous) {
    return { state: previous, campaign, changed: false };
  }
  const touch: AttributionState["touch"] = { ts: input.now ?? Date.now() };
  if (landing) touch.landing_url = landing;
  if (referrer) touch.referrer = referrer;
  return { state: { v: 1, visitor_id: visitorId, touch }, campaign, changed: true };
}

/** Cookie holatidan API'ga yuboriladigan `attribution` obyekti (barcha maydonlar bilan). */
export function toAttribution(state: AttributionState | null): Attribution {
  const touch = state?.touch ?? {};
  return {
    visitor_id: state?.visitor_id ?? null,
    utm_source: touch.utm_source ?? null,
    utm_medium: touch.utm_medium ?? null,
    utm_campaign: touch.utm_campaign ?? null,
    utm_content: touch.utm_content ?? null,
    utm_term: touch.utm_term ?? null,
    gclid: touch.gclid ?? null,
    fbclid: touch.fbclid ?? null,
    ttclid: touch.ttclid ?? null,
    source_code: touch.source_code ?? null,
    landing_url: touch.landing_url ?? null,
    referrer: touch.referrer ?? null,
  };
}

/** `document.cookie` qatoridan bitta cookie qiymati. */
export function readCookie(cookieHeader: string, name: string): string | null {
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

export function cookieString(
  name: string,
  value: string,
  options: { maxAgeSeconds: number; secure: boolean },
): string {
  const parts = [`${name}=${value}`, "Path=/", `Max-Age=${options.maxAgeSeconds}`, "SameSite=Lax"];
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

const CONSENT_ZONES = new Set([
  "Atlantic/Canary",
  "Atlantic/Madeira",
  "Atlantic/Azores",
  "Atlantic/Reykjavik",
  "Atlantic/Faroe",
  "Asia/Nicosia",
  "Asia/Famagusta",
  "Arctic/Longyearbyen",
]);

/**
 * So'rov manbasini qurilmada 90 kun saqlash (cookie + tashrifchi ID) uchun oldindan rozilik kerakmi.
 * Yevropa (GDPR / ePrivacy va shunga o'xshash qonunlar) — ha: rozilikkacha manba faqat joriy
 * sessiyada turadi, doimiy ID yaratilmaydi, tashrif serverga yuborilmaydi. Hudud brauzer vaqt
 * zonasidan aniqlanadi (geo-IP so'rovisiz); aniqlab bo'lmasa — ehtiyotkor variant (kerak).
 */
export function attributionNeedsConsent(timeZone: string | null | undefined): boolean {
  if (!timeZone) return true;
  return timeZone.startsWith("Europe/") || CONSENT_ZONES.has(timeZone);
}

/** Bir sessiyada tashrifni bir marta yuborish uchun kalit (parametrlar to'plami bo'yicha). */
export function visitKey(params: CampaignParams): string {
  return CAMPAIGN_KEYS.map((key) => params[key] ?? "").join("|");
}
