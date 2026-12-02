/**
 * API javobini tasniflash (sof mantiq, testlanadi; `server-only` emas).
 *
 * - 2xx → JSON.
 * - 404 → `null`: obyekt haqiqatan yo'q (mahsulot/tenant topilmadi) — sahifa 404 berishi mumkin.
 * - Boshqa holat (5xx, 429, timeout, tarmoq xatosi, buzilgan JSON) → `ApiUnavailableError`.
 *   Ish paytida xato yuqoriga uzatiladi: ISR yangilanishi muvaffaqiyatsiz bo'ladi va Next oxirgi
 *   yaxshi sahifani ko'rsatishda davom etadi (404 yoki bo'sh katalog keshlanmaydi).
 *   Faqat build paytida (`NEXT_PHASE=phase-production-build`) `null` qaytadi — build to'xtamasin.
 */

export const BUILD_PHASE = "phase-production-build";

export class ApiUnavailableError extends Error {
  readonly status: number | null;

  constructor(message: string, options?: { status?: number | null; cause?: unknown }) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ApiUnavailableError";
    this.status = options?.status ?? null;
  }
}

/** `fetch` ning testlarda almashtiriladigan qismi. */
export type FetchLike = (
  url: string,
  init?: RequestInit & { next?: { revalidate?: number; tags?: string[] } },
) => Promise<Pick<Response, "ok" | "status" | "json">>;

export function isBuildPhase(env: Record<string, string | undefined> = process.env): boolean {
  return env.NEXT_PHASE === BUILD_PHASE;
}

/** 2xx → JSON, 404 → `null`, qolgani → `ApiUnavailableError`. */
export async function fetchJsonOrThrow(
  url: string,
  init: Parameters<FetchLike>[1],
  fetchImpl: FetchLike = fetch as FetchLike,
): Promise<unknown> {
  let response: Awaited<ReturnType<FetchLike>>;
  try {
    response = await fetchImpl(url, init);
  } catch (error) {
    throw new ApiUnavailableError("API request failed", { cause: error });
  }
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new ApiUnavailableError(`API responded with HTTP ${response.status}`, {
      status: response.status,
    });
  }
  try {
    return (await response.json()) as unknown;
  } catch (error) {
    throw new ApiUnavailableError("API returned invalid JSON", {
      status: response.status,
      cause: error,
    });
  }
}

/**
 * `fetchJsonOrThrow`, lekin build paytida API xatosi `null` ga aylanadi (build to'xtamaydi,
 * sahifa keyingi ISR yangilanishida to'g'ri ma'lumot bilan qayta quriladi).
 */
export async function fetchJson(
  url: string,
  init: Parameters<FetchLike>[1],
  options: { fetchImpl?: FetchLike; env?: Record<string, string | undefined> } = {},
): Promise<unknown> {
  try {
    return await fetchJsonOrThrow(url, init, options.fetchImpl);
  } catch (error) {
    if (error instanceof ApiUnavailableError && isBuildPhase(options.env)) return null;
    throw error;
  }
}
