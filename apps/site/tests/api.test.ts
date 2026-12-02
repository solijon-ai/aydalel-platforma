import { describe, expect, it, vi } from "vitest";

import {
  ApiUnavailableError,
  BUILD_PHASE,
  type FetchLike,
  fetchJson,
  fetchJsonOrThrow,
  isBuildPhase,
} from "@/lib/apiFetch";

const URL = "http://api.test/api/v1/public/demo/catalog";
const RUNTIME = { NEXT_PHASE: "phase-production-server" };
const BUILD = { NEXT_PHASE: BUILD_PHASE };

function respond(status: number, body: unknown = {}): FetchLike {
  return vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  })) as unknown as FetchLike;
}

function reject(error: unknown): FetchLike {
  return vi.fn(async () => {
    throw error;
  }) as unknown as FetchLike;
}

const abortError = Object.assign(new Error("The operation was aborted due to timeout"), {
  name: "TimeoutError",
});
const domAbort = Object.assign(new Error("This operation was aborted"), { name: "AbortError" });

describe("API javobini tasniflash", () => {
  it("2xx → JSON", async () => {
    await expect(fetchJsonOrThrow(URL, {}, respond(200, [{ sku: "A" }]))).resolves.toEqual([
      { sku: "A" },
    ]);
  });

  it("404 → null (haqiqiy topilmadi), ish paytida ham", async () => {
    await expect(fetchJsonOrThrow(URL, {}, respond(404))).resolves.toBeNull();
    await expect(fetchJson(URL, {}, { fetchImpl: respond(404), env: RUNTIME })).resolves.toBeNull();
  });

  it.each([500, 502, 503, 429])("HTTP %i ish paytida xato tashlaydi", async (status) => {
    const result = fetchJson(URL, {}, { fetchImpl: respond(status), env: RUNTIME });
    await expect(result).rejects.toBeInstanceOf(ApiUnavailableError);
    await expect(result).rejects.toMatchObject({ status });
  });

  it("timeout (AbortError/TimeoutError) ish paytida xato tashlaydi", async () => {
    for (const error of [domAbort, abortError]) {
      await expect(
        fetchJson(URL, {}, { fetchImpl: reject(error), env: RUNTIME }),
      ).rejects.toBeInstanceOf(ApiUnavailableError);
    }
  });

  it("tarmoq xatosi ish paytida xato tashlaydi (sababi saqlanadi)", async () => {
    const cause = new TypeError("fetch failed");
    await expect(
      fetchJson(URL, {}, { fetchImpl: reject(cause), env: RUNTIME }),
    ).rejects.toMatchObject({ name: "ApiUnavailableError", cause });
  });

  it("buzilgan JSON ish paytida xato tashlaydi", async () => {
    const broken = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    })) as unknown as FetchLike;
    await expect(fetchJson(URL, {}, { fetchImpl: broken, env: RUNTIME })).rejects.toBeInstanceOf(
      ApiUnavailableError,
    );
  });

  it("build paytida xuddi shu xatolar null beradi (build to'xtamaydi)", async () => {
    for (const fetchImpl of [
      respond(500),
      respond(503),
      reject(domAbort),
      reject(new TypeError()),
    ]) {
      await expect(fetchJson(URL, {}, { fetchImpl, env: BUILD })).resolves.toBeNull();
    }
  });

  it("build paytida ham 2xx va 404 o'zgarmaydi", async () => {
    await expect(fetchJson(URL, {}, { fetchImpl: respond(200, []), env: BUILD })).resolves.toEqual(
      [],
    );
    await expect(fetchJson(URL, {}, { fetchImpl: respond(404), env: BUILD })).resolves.toBeNull();
  });

  it("so'rov parametrlari fetch'ga o'zgarmasdan uzatiladi", async () => {
    const fetchImpl = respond(200, {});
    const init = { headers: { Accept: "application/json" }, next: { revalidate: 300 } };
    await fetchJsonOrThrow(URL, init, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith(URL, init);
  });

  it("build fazasi faqat NEXT_PHASE bo'yicha aniqlanadi", () => {
    expect(isBuildPhase(BUILD)).toBe(true);
    expect(isBuildPhase(RUNTIME)).toBe(false);
    expect(isBuildPhase({})).toBe(false);
  });
});
