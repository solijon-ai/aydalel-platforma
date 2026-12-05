// Sessiyani yangi kirishsiz uzaytirish (CLAUDE.md 4.2): refresh token httpOnly cookie'da,
// `/api/v1/auth/refresh` uni almashtiradi va yangi access token beradi. Bu yangi sessiya emas —
// 2FA kodi qayta so'ralmaydi. initData bilan qayta kirish esa har safar yangi sessiya ochadi va
// 2FA'li rollarda (owner/admin/accountant) kodni qayta so'raydi — shuning uchun avval shu yo'l.

import { ApiError } from "../api/client";
import type { TokenOut } from "../api/types";

/** Access token ichidagi identifikatorlar (imzo serverda tekshiriladi; bu yerda faqat solishtirish). */
export interface TokenPrincipal {
  accountId: string;
  tenantId: string;
  membershipId: string;
}

function base64UrlDecode(part: string): string {
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function decodeAccessToken(token: string): TokenPrincipal | null {
  try {
    const [, payload] = token.split(".");
    if (!payload) return null;
    const claims = JSON.parse(base64UrlDecode(payload)) as Record<string, unknown>;
    const { sub, tid, mid } = claims;
    if (typeof sub !== "string" || typeof tid !== "string" || typeof mid !== "string") return null;
    return { accountId: sub, tenantId: tid, membershipId: mid };
  } catch {
    return null;
  }
}

export type RenewResult =
  | { kind: "ok"; token: TokenOut; principal: TokenPrincipal }
  /** Cookie yo'q/eskirgan/boshqa shaxsniki — initData bilan kirishga o'tiladi. */
  | { kind: "unavailable" }
  /** Server javob bermadi — sessiya tashlanmaydi, keyinroq yana urinadi. */
  | { kind: "network" };

/**
 * Refresh cookie bilan yangilash. Yangi token aynan shu sessiya egasiniki bo'lishi shart
 * (bir xil hisob va kompaniya): umumiy cookie omboridagi boshqa Telegram akkaunt yoki boshqa
 * kompaniya sessiyasi bu ilova nusxasiga "yopishib" qolmasin.
 */
export async function renewWithRefreshCookie(
  post: () => Promise<TokenOut>,
  previous: TokenPrincipal | null,
): Promise<RenewResult> {
  if (!previous) return { kind: "unavailable" };
  let token: TokenOut;
  try {
    token = await post();
  } catch (e) {
    if (e instanceof ApiError && e.isNetwork) return { kind: "network" };
    return { kind: "unavailable" };
  }
  const principal = decodeAccessToken(token.access_token);
  if (
    !principal ||
    principal.accountId !== previous.accountId ||
    principal.tenantId !== previous.tenantId ||
    principal.membershipId !== previous.membershipId
  ) {
    return { kind: "unavailable" };
  }
  return { kind: "ok", token, principal };
}
