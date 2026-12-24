/**
 * Saytdan mijozlar botiga yo'naltirish: `https://t.me/<bot>?start=site-<sahifa>[-<visitor_id>]`.
 *
 * Bot `/start` parametridan so'rov manbasini "sayt" (qaysi sahifa) deb yozadi va shu brauzerning
 * oldingi anonim tashriflarini (UTM, reklama) mijozga bog'laydi (`services/attribution`).
 * Telegram parametri: 64 belgigacha, faqat `A-Z a-z 0-9 _ -`.
 */

const BOT_USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;
const VISITOR_RE = /^[A-Za-z0-9_-]{8,40}$/;
const PAGE_RE = /^[a-z0-9]{1,16}$/;

/** Sahifa yo'li → qisqa kod: `/uz` → home, `/ru/hovli` → yard, `/en/products/x` → product. */
export function pageCode(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  const first = (segments[1] ?? "").toLowerCase();
  if (!first) return "home";
  if (first === "hovli") return "yard";
  if (first === "products") return "product";
  const code = first.replace(/[^a-z0-9]/g, "").slice(0, 16);
  return code || "page";
}

export function isBotUsername(value: unknown): value is string {
  return typeof value === "string" && BOT_USERNAME_RE.test(value);
}

export function botStartPayload(page: string, visitorId?: string | null): string {
  const safePage = PAGE_RE.test(page) ? page : "page";
  const payload = `site-${safePage}`;
  return visitorId && VISITOR_RE.test(visitorId) ? `${payload}-${visitorId}` : payload;
}

export function botStartLink(username: string, page: string, visitorId?: string | null): string {
  return `https://t.me/${username}?start=${botStartPayload(page, visitorId)}`;
}
