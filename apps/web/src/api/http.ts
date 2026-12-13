/**
 * HTTP qatlami: access token faqat xotirada, refresh — httpOnly cookie orqali.
 *
 * - Har so'rovga `Authorization: Bearer` va `Accept-Language` qo'shiladi.
 * - 401 bo'lsa bir marta refresh qilinadi va so'rov qayta yuboriladi; bo'lmasa sessiya tugadi.
 * - Bir vaqtda kelgan refreshlar bitta so'rovga birlashtiriladi (single-flight).
 * - `409 auth.refresh_race` (boshqa tab tokenni almashtirgan) — bir marta qayta urinish.
 * - 429, 5xx yoki tarmoq uzilishi — sessiya tugagani emas: kutib, yana 3 marta urinish
 *   (ofisda hamma bitta IP ortida — limitga urilgan xodim kirishdan chiqarilmasin).
 */

export interface ApiErrorBody {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message || body.code);
    this.name = "ApiError";
    this.status = status;
    this.code = body.code;
    this.details = body.details ?? {};
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

/** Javob tanasidan (allaqachon o'qilgan bo'lishi mumkin) xatoni yagona ko'rinishga keltiradi. */
export function normalizeError(body: unknown, response: Response): ApiErrorBody {
  if (typeof body === "object" && body !== null && "error" in body) {
    const err = (body as { error: Partial<ApiErrorBody> | null }).error ?? {};
    return {
      code: typeof err.code === "string" ? err.code : `http.${response.status}`,
      message: typeof err.message === "string" ? err.message : "",
      details: typeof err.details === "object" && err.details !== null ? err.details : {},
    };
  }
  return { code: `http.${response.status}`, message: response.statusText, details: {} };
}

export async function readError(response: Response): Promise<ApiErrorBody> {
  let body: unknown = null;
  try {
    body = await response.clone().json();
  } catch {
    // JSON emas yoki tana allaqachon o'qilgan.
  }
  return normalizeError(body, response);
}

export interface TokenPayload {
  access_token: string;
  expires_in: number;
  tenant_id: string;
  mfa_setup_required: boolean;
}

export interface AuthClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  getLanguage: () => string;
  /** Refresh muvaffaqiyatsiz — foydalanuvchini kirish sahifasiga qaytarish. */
  onSessionExpired?: () => void;
  /** Sinovlar uchun: kutish funksiyasi */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface AuthClient {
  fetch: (request: Request) => Promise<Response>;
  refresh: () => Promise<boolean>;
  setToken: (payload: TokenPayload | null) => void;
  getToken: () => string | null;
  /** Token muddati tugashiga qancha ms qoldi (token bo'lmasa null). */
  msUntilExpiry: () => number | null;
  setSessionExpiredHandler: (handler: (() => void) | undefined) => void;
  url: (path: string) => string;
}

const AUTH_PREFIX = "/api/v1/auth/";
/** Bu yo'llarda 401 — kirish xatosi, refresh qilinmaydi. */
const NO_REFRESH = ["login", "refresh", "logout", "telegram"];

function isNoRefreshPath(url: string): boolean {
  const idx = url.indexOf(AUTH_PREFIX);
  if (idx === -1) return false;
  const rest = url.slice(idx + AUTH_PREFIX.length);
  return NO_REFRESH.some((p) => rest === p || rest.startsWith(p + "?"));
}

/** Vaqtinchalik xato (429, 5xx, tarmoq)da refresh necha marta qayta uriniladi. */
const TRANSIENT_RETRIES = 3;

/** `Retry-After` (soniya, ko'pi bilan 10) yoki 1 → 2 → 4 soniya. */
function retryDelay(response: Response | null, attempt: number): number {
  const header = Number(response?.headers.get("Retry-After"));
  if (Number.isFinite(header) && header > 0) return Math.min(header, 10) * 1000;
  return 1000 * 2 ** attempt;
}

export function createAuthClient(options: AuthClientOptions): AuthClient {
  const doFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const now = options.now ?? (() => Date.now());
  let token: string | null = null;
  let expiresAt = 0;
  let inflight: Promise<boolean> | null = null;
  let onExpired = options.onSessionExpired;

  const url = (path: string) => `${options.baseUrl.replace(/\/$/, "")}${path}`;

  function setToken(payload: TokenPayload | null) {
    if (!payload) {
      token = null;
      expiresAt = 0;
      return;
    }
    token = payload.access_token;
    expiresAt = now() + payload.expires_in * 1000;
  }

  async function doRefresh(): Promise<boolean> {
    let raced = false;
    for (let transient = 0; transient <= TRANSIENT_RETRIES;) {
      let response: Response | null = null;
      try {
        response = await doFetch(url("/api/v1/auth/refresh"), {
          method: "POST",
          credentials: "include",
          headers: { "Accept-Language": options.getLanguage() },
        });
      } catch {
        response = null; // tarmoq uzildi — vaqtinchalik
      }
      if (response?.ok) {
        setToken((await response.json()) as TokenPayload);
        return true;
      }
      if (response?.status === 409 && !raced) {
        const err = await readError(response);
        if (err.code === "auth.refresh_race") {
          raced = true;
          await sleep(250);
          continue;
        }
      }
      const temporary = response === null || response.status === 429 || response.status >= 500;
      if (!temporary || transient === TRANSIENT_RETRIES) break;
      await sleep(retryDelay(response, transient));
      transient += 1;
    }
    setToken(null);
    return false;
  }

  function refresh(): Promise<boolean> {
    if (!inflight) {
      inflight = doRefresh().finally(() => {
        inflight = null;
      });
    }
    return inflight;
  }

  function prepare(request: Request): Request {
    request.headers.set("Accept-Language", options.getLanguage());
    if (token) request.headers.set("Authorization", `Bearer ${token}`);
    else request.headers.delete("Authorization");
    return request;
  }

  async function authFetch(request: Request): Promise<Response> {
    const retry = request.clone();
    const response = await doFetch(prepare(request));
    if (response.status !== 401 || isNoRefreshPath(request.url)) return response;
    const ok = await refresh();
    if (!ok) {
      onExpired?.();
      return response;
    }
    const second = await doFetch(prepare(retry));
    if (second.status === 401) onExpired?.();
    return second;
  }

  return {
    fetch: authFetch,
    refresh,
    setToken,
    getToken: () => token,
    msUntilExpiry: () => (token ? expiresAt - now() : null),
    setSessionExpiredHandler: (handler) => {
      onExpired = handler;
    },
    url,
  };
}
