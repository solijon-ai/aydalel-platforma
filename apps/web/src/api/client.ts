import createClient from "openapi-fetch";
import { ApiError, createAuthClient, normalizeError, readError } from "./http";
import type { paths } from "./schema";
import type { CreateOf, ListParams, OutOf, Page, PatchOf, QueryValue, ResourceKey } from "./types";

/**
 * API manzili. Bo'sh satr — shu domen (Next rewrites orqali proksi).
 * Eslatma: refresh cookie `SameSite=Strict`, shuning uchun panel va API bitta "sayt"da
 * bo'lishi kerak (masalan, ikkalasi ham `localhost`).
 */
export const API_BASE_URL: string = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8010";

let currentLanguage = "uz";

export function setApiLanguage(lang: string): void {
  currentLanguage = lang;
}

export const auth = createAuthClient({
  baseUrl: API_BASE_URL,
  getLanguage: () => currentLanguage,
});

/** Tipli klient (openapi-fetch): yo'llar va tanalar sxemadan tekshiriladi. */
export const api = createClient<paths>({
  baseUrl: API_BASE_URL,
  credentials: "include",
  fetch: (request: Request) => auth.fetch(request),
});

interface FetchResult<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/** openapi-fetch natijasini ochadi: xato bo'lsa `ApiError` tashlaydi. */
export async function unwrap<T>(promise: Promise<FetchResult<T>>): Promise<T> {
  const { data, error, response } = await promise;
  // openapi-fetch tanani o'qib bo'lgan — xato obyekti `error` da.
  if (!response.ok) throw new ApiError(response.status, normalizeError(error, response));
  return data as T;
}

function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export interface RequestOptions {
  query?: Record<string, QueryValue>;
  body?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

/** Past darajali so'rov (sxemada bo'lmagan dinamik filtrlar uchun ham). */
export async function request<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  let body: BodyInit | undefined;
  if (options.form) {
    body = options.form;
  } else if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }
  const req = new Request(auth.url(`/api/v1${path}${buildQuery(options.query)}`), {
    method,
    headers,
    body,
    credentials: "include",
    signal: options.signal,
  });
  const response = await auth.fetch(req);
  if (!response.ok) throw new ApiError(response.status, await readError(response));
  if (response.status === 204) return undefined as T;
  const type = response.headers.get("content-type") ?? "";
  if (type.includes("application/json")) return (await response.json()) as T;
  return (await response.text()) as T;
}

/** Matn (masalan, HTML hujjat) — Bearer bilan. */
export async function requestText(path: string): Promise<string> {
  const req = new Request(auth.url(`/api/v1${path}`), {
    method: "GET",
    headers: { Accept: "text/html" },
    credentials: "include",
  });
  const response = await auth.fetch(req);
  if (!response.ok) throw new ApiError(response.status, await readError(response));
  return response.text();
}

/** Fayl (masalan, serverda yaratilgan PDF) — Bearer bilan. */
export async function requestBlob(path: string): Promise<Blob> {
  const req = new Request(auth.url(`/api/v1${path}`), {
    method: "GET",
    headers: { Accept: "application/pdf, application/octet-stream" },
    credentials: "include",
  });
  const response = await auth.fetch(req);
  if (!response.ok) throw new ApiError(response.status, await readError(response));
  return response.blob();
}

// --- Umumiy CRUD resurslari ---

export function listResource<K extends ResourceKey>(
  key: K,
  params: ListParams = {},
): Promise<Page<OutOf<K>>> {
  return request<Page<OutOf<K>>>("GET", `/${key}`, { query: params });
}

export function getResource<K extends ResourceKey>(key: K, id: string): Promise<OutOf<K>> {
  return request<OutOf<K>>("GET", `/${key}/${id}`);
}

export function createResource<K extends ResourceKey>(
  key: K,
  body: CreateOf<K>,
): Promise<OutOf<K>> {
  return request<OutOf<K>>("POST", `/${key}`, { body });
}

export function updateResource<K extends ResourceKey>(
  key: K,
  id: string,
  body: PatchOf<K>,
): Promise<OutOf<K>> {
  return request<OutOf<K>>("PATCH", `/${key}/${id}`, { body });
}

export function deleteResource(key: ResourceKey, id: string): Promise<void> {
  return request<void>("DELETE", `/${key}/${id}`);
}

/** Barcha sahifalarni yig'adi (kichik ma'lumotnomalar uchun: bosqichlar, birliklar...). */
export async function listAll<K extends ResourceKey>(
  key: K,
  params: ListParams = {},
  maxPages = 10,
): Promise<OutOf<K>[]> {
  const items: OutOf<K>[] = [];
  let cursor: string | null | undefined;
  for (let i = 0; i < maxPages; i++) {
    const page = await listResource(key, { ...params, limit: 200, cursor });
    items.push(...page.items);
    cursor = page.next_cursor;
    if (!cursor) break;
  }
  return items;
}
