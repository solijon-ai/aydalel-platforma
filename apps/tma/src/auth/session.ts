// Access token faqat xotirada (localStorage'ga yozilmaydi). Muddati tugashidan oldin va
// 401 kelganda sessiya refresh cookie bilan uzaytiriladi (2FA qayta so'ralmaydi, forma
// yo'qolmaydi); u ishlamasa — initData bilan jim qayta kirish. Bir vaqtdagi chaqiruvlar
// birlashtiriladi.
//
// Cookie: `refresh_token`, httpOnly, SameSite=Strict, yo'l `/api/v1/auth`. Prod'da Mini App
// API'ni o'z domeni orqali chaqiradi (Caddy: tma domeni `/api/*` → api), ya'ni so'rov bir xil
// manbali — cookie yuboriladi va `Origin` CORS ro'yxatida. Telegram Web (web.telegram.org
// ichidagi iframe) da SameSite=Strict cookie yuborilmaydi — u yerda initData'ga qaytiladi.

import { api, ApiError, configureClient, request } from "../api/client";
import type { TokenOut } from "../api/types";
import { currentLang } from "../i18n";
import { singleFlight } from "../lib/singleFlight";
import { getInitData, telegramUserId } from "../telegram/webapp";
import { loginWithTelegram, type LoginBody, type LoginResult } from "./login";
import { decodeAccessToken, renewWithRefreshCookie, type TokenPrincipal } from "./renew";

interface SessionState {
  token: string | null;
  tenantId: string | null;
  principal: TokenPrincipal | null;
  mfaSetupRequired: boolean;
}

const state: SessionState = {
  token: null,
  tenantId: null,
  principal: null,
  mfaSetupRequired: false,
};
const NETWORK_RETRY_MS = 30_000;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
type Listener = (result: LoginResult) => void;
let onReauthFailed: Listener = () => undefined;

function memoryStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  try {
    return window.localStorage;
  } catch {
    const map = new Map<string, string>();
    return {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
      removeItem: (k) => void map.delete(k),
    };
  }
}

export const storage = memoryStorage();

function postLogin(body: LoginBody): Promise<TokenOut> {
  // credentials: dev'da API boshqa manbada bo'lsa ham refresh cookie saqlansin.
  return request<TokenOut>("POST", "/auth/telegram", {
    body,
    anonymous: true,
    credentials: "include",
  });
}

function postRefresh(): Promise<TokenOut> {
  return request<TokenOut>("POST", "/auth/refresh", { anonymous: true, credentials: "include" });
}

function scheduleRenew(ms: number): void {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => void reauth(), ms);
}

export function setSession(token: TokenOut): void {
  state.token = token.access_token;
  state.tenantId = token.tenant_id;
  state.principal = decodeAccessToken(token.access_token);
  state.mfaSetupRequired = token.mfa_setup_required;
  // Muddatdan 60 s oldin yangilash (kamida 30 s keyin).
  scheduleRenew(Math.max(30, token.expires_in - 60) * 1000);
}

export function clearSession(): void {
  state.token = null;
  state.principal = null;
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = null;
}

export function currentTenantId(): string | null {
  return state.tenantId;
}

/** Joriy sessiya egasi (access token'dan); sessiya yo'q bo'lsa `null`. */
export function sessionPrincipal(): TokenPrincipal | null {
  return state.token ? state.principal : null;
}

export function userKey(): string | null {
  return telegramUserId(getInitData().initData);
}

export async function login(params: {
  tenantId?: string | null;
  totpCode?: string | null;
}): Promise<LoginResult> {
  const { initData } = getInitData();
  if (!initData) {
    return { kind: "error", error: new ApiError(0, "tma.no_init_data", "") };
  }
  const result = await loginWithTelegram(
    { post: postLogin, storage },
    { initData, userKey: userKey(), tenantId: params.tenantId, totpCode: params.totpCode },
  );
  if (result.kind === "ok") setSession(result.token);
  return result;
}

/**
 * Sessiyani uzaytirish: avval refresh cookie (2FA qayta so'ralmaydi), bo'lmasa initData bilan
 * o'sha kompaniyaga jim qayta kirish. Tarmoq yo'q bo'lsa sessiya va ekran saqlanadi (to'ldirilgan
 * forma yo'qolmaydi) — keyinroq yana urinadi. Boshqa muvaffaqiyatsizlikda — UI'ga xabar.
 */
export const reauth = singleFlight(async (): Promise<boolean> => {
  const renewed = await renewWithRefreshCookie(postRefresh, state.principal);
  if (renewed.kind === "ok") {
    setSession(renewed.token);
    return true;
  }
  if (renewed.kind === "network") {
    scheduleRenew(NETWORK_RETRY_MS);
    return false;
  }
  const result = await login({ tenantId: state.tenantId });
  if (result.kind === "ok") return true;
  if (result.kind === "error" && result.error.isNetwork && result.error.code === "network") {
    scheduleRenew(NETWORK_RETRY_MS);
    return false;
  }
  clearSession();
  onReauthFailed(result);
  return false;
});

export function onSessionLost(listener: Listener): void {
  onReauthFailed = listener;
}

configureClient({
  getToken: () => state.token,
  getLang: () => currentLang.value,
  reauth,
});

export { api };
