// Access token faqat xotirada (localStorage'ga yozilmaydi). Muddati tugashidan oldin va
// 401 kelganda initData bilan jim qayta kirish; bir vaqtdagi chaqiruvlar birlashtiriladi.

import { api, ApiError, configureClient, request } from "../api/client";
import type { TokenOut } from "../api/types";
import { currentLang } from "../i18n";
import { singleFlight } from "../lib/singleFlight";
import { getInitData, telegramUserId } from "../telegram/webapp";
import { loginWithTelegram, type LoginBody, type LoginResult } from "./login";

interface SessionState {
  token: string | null;
  tenantId: string | null;
  mfaSetupRequired: boolean;
}

const state: SessionState = { token: null, tenantId: null, mfaSetupRequired: false };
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
  return request<TokenOut>("POST", "/auth/telegram", { body, anonymous: true });
}

export function setSession(token: TokenOut): void {
  state.token = token.access_token;
  state.tenantId = token.tenant_id;
  state.mfaSetupRequired = token.mfa_setup_required;
  if (refreshTimer) clearTimeout(refreshTimer);
  // Muddatdan 60 s oldin yangilash (kamida 30 s keyin).
  const ms = Math.max(30, token.expires_in - 60) * 1000;
  refreshTimer = setTimeout(() => void reauth(), ms);
}

export function clearSession(): void {
  state.token = null;
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = null;
}

export function currentTenantId(): string | null {
  return state.tenantId;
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

/** Jim qayta kirish (o'sha kompaniyaga). Muvaffaqiyatsiz bo'lsa — UI'ga xabar. */
export const reauth = singleFlight(async (): Promise<boolean> => {
  const result = await login({ tenantId: state.tenantId });
  if (result.kind === "ok") return true;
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
