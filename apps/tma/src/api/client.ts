// API mijozi: Bearer token xotirada, `Accept-Language` joriy tildan, 401 bo'lsa bir marta
// qayta kirib (Telegram initData hali mavjud) so'rov takrorlanadi.

export type Query = Record<string, string | number | boolean | null | undefined>;

export interface ErrorBody {
  error?: { code?: string; message?: string; details?: Record<string, unknown> };
  detail?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Tarmoq yo'q / server javob bermadi — oflayn navbat uchun qayta urinish mumkin. */
  get isNetwork(): boolean {
    return this.status === 0;
  }

  /** 404: obyekt yo'q yoki endpoint hali qurilmagan (rejadagi API) — UI "tez orada" deydi. */
  get isNotFound(): boolean {
    return this.status === 404;
  }
}

export async function toApiError(res: Response): Promise<ApiError> {
  const body = await res
    .json()
    .then((v: unknown) => v as ErrorBody)
    .catch(() => null);
  const err = body?.error;
  if (err?.code) return new ApiError(res.status, err.code, err.message ?? err.code, err.details);
  const fallback = typeof body?.detail === "string" ? body.detail : res.statusText;
  return new ApiError(
    res.status,
    res.status === 404 ? "error.not_found" : `http.${res.status}`,
    fallback,
  );
}

export interface ClientConfig {
  baseUrl: string;
  getToken: () => string | null;
  getLang: () => string;
  /** Token eskirganda chaqiriladi; true — yangi token olindi. */
  reauth: () => Promise<boolean>;
  fetch?: typeof fetch;
}

let config: ClientConfig = {
  baseUrl: (import.meta.env.VITE_API_URL || "http://127.0.0.1:8010").replace(/\/$/, ""),
  getToken: () => null,
  getLang: () => "uz",
  reauth: async () => false,
};

export function configureClient(patch: Partial<ClientConfig>): void {
  config = { ...config, ...patch };
}

export function apiUrl(path: string, query?: Query): string {
  const url = `${config.baseUrl}/api/v1${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

interface RequestOptions {
  query?: Query;
  body?: unknown;
  /** Fayl yuklash (multipart) — `body` o'rniga. */
  form?: FormData;
  /** Javobni JSON emas, matn sifatida qaytarish (masalan, HTML hujjat). */
  text?: boolean;
  /** Token qo'shmaslik (kirish endpointi). */
  anonymous?: boolean;
  /** Cookie yuborish/qabul qilish (refresh token — faqat `/auth/*`). */
  credentials?: RequestCredentials;
  signal?: AbortSignal;
}

async function send(method: string, path: string, opts: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { "Accept-Language": config.getLang() };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const token = opts.anonymous ? null : config.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const doFetch = config.fetch ?? fetch;
  try {
    return await doFetch(apiUrl(path, opts.query), {
      method,
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      signal: opts.signal,
      ...(opts.credentials ? { credentials: opts.credentials } : {}),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "network", "");
  }
}

export async function request<T>(
  method: string,
  path: string,
  opts: RequestOptions = {},
): Promise<T> {
  let res = await send(method, path, opts);
  if (res.status === 401 && !opts.anonymous && (await config.reauth())) {
    res = await send(method, path, opts);
  }
  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  if (opts.text) return (await res.text()) as T;
  const ct = res.headers.get("content-type") ?? "";
  if (!ct.includes("json")) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) =>
    request<T>("GET", path, { query, signal }),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, { body: body ?? {} }),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, { body }),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, { body }),
  del: <T>(path: string) => request<T>("DELETE", path),
  text: (path: string) => request<string>("GET", path, { text: true }),
  upload: <T>(path: string, form: FormData) => request<T>("POST", path, { form }),
};
