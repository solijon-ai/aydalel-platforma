import { describe, expect, it, vi } from "vitest";
import { browserExclusive, createAuthClient, type Exclusive, type TokenPayload } from "./http";

const BASE = "http://api.test";

function token(value: string, expiresIn = 900): TokenPayload {
  return { access_token: value, expires_in: expiresIn, tenant_id: "t1", mfa_setup_required: false };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function errorBody(code: string) {
  return { error: { code, message: code, details: {} } };
}

type Handler = (
  url: string,
  init: RequestInit | undefined,
  req: Request | null,
) => Response | Promise<Response>;

function makeFetch(handler: Handler) {
  const calls: { url: string; auth: string | null }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : null;
    const url = req ? req.url : String(input);
    const auth = req ? req.headers.get("Authorization") : null;
    calls.push({ url, auth });
    return handler(url, init, req);
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe("createAuthClient", () => {
  it("adds bearer token and Accept-Language", async () => {
    const { fn, calls } = makeFetch(() => json(200, { ok: true }));
    const client = createAuthClient({ baseUrl: BASE, fetch: fn, getLanguage: () => "ru" });
    client.setToken(token("A"));
    const req = new Request(`${BASE}/api/v1/me`);
    await client.fetch(req);
    expect(calls[0]?.auth).toBe("Bearer A");
    expect(req.headers.get("Accept-Language")).toBe("ru");
  });

  it("refreshes once on 401 and retries the request with the new token", async () => {
    const { fn, calls } = makeFetch((url, _init, req) => {
      if (url.endsWith("/auth/refresh")) return json(200, token("B"));
      return req?.headers.get("Authorization") === "Bearer B"
        ? json(200, { ok: true })
        : json(401, errorBody("auth.unauthorized"));
    });
    const expired = vi.fn();
    const client = createAuthClient({
      baseUrl: BASE,
      fetch: fn,
      getLanguage: () => "uz",
      onSessionExpired: expired,
    });
    client.setToken(token("A"));
    const res = await client.fetch(new Request(`${BASE}/api/v1/deals`));
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.url)).toEqual([
      `${BASE}/api/v1/deals`,
      `${BASE}/api/v1/auth/refresh`,
      `${BASE}/api/v1/deals`,
    ]);
    expect(client.getToken()).toBe("B");
    expect(expired).not.toHaveBeenCalled();
  });

  it("calls onSessionExpired when refresh fails", async () => {
    const { fn } = makeFetch((url) =>
      url.endsWith("/auth/refresh")
        ? json(401, errorBody("auth.session_invalid"))
        : json(401, errorBody("auth.unauthorized")),
    );
    const expired = vi.fn();
    const client = createAuthClient({
      baseUrl: BASE,
      fetch: fn,
      getLanguage: () => "uz",
      onSessionExpired: expired,
    });
    client.setToken(token("A"));
    const res = await client.fetch(new Request(`${BASE}/api/v1/deals`));
    expect(res.status).toBe(401);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(client.getToken()).toBeNull();
  });

  it("shares one refresh between concurrent 401 responses (single-flight)", async () => {
    let refreshes = 0;
    const { fn } = makeFetch(async (url, _init, req) => {
      if (url.endsWith("/auth/refresh")) {
        refreshes += 1;
        await new Promise((r) => setTimeout(r, 5));
        return json(200, token("B"));
      }
      return req?.headers.get("Authorization") === "Bearer B"
        ? json(200, {})
        : json(401, errorBody("auth.unauthorized"));
    });
    const client = createAuthClient({ baseUrl: BASE, fetch: fn, getLanguage: () => "uz" });
    client.setToken(token("A"));
    const results = await Promise.all([
      client.fetch(new Request(`${BASE}/api/v1/a`)),
      client.fetch(new Request(`${BASE}/api/v1/b`)),
      client.fetch(new Request(`${BASE}/api/v1/c`)),
    ]);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(refreshes).toBe(1);
  });

  it("retries refresh once on 409 auth.refresh_race", async () => {
    let attempt = 0;
    const { fn } = makeFetch((url) => {
      if (url.endsWith("/auth/refresh")) {
        attempt += 1;
        return attempt === 1 ? json(409, errorBody("auth.refresh_race")) : json(200, token("C"));
      }
      return json(200, {});
    });
    const sleep = vi.fn(async () => undefined);
    const client = createAuthClient({ baseUrl: BASE, fetch: fn, getLanguage: () => "uz", sleep });
    expect(await client.refresh()).toBe(true);
    expect(attempt).toBe(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(client.getToken()).toBe("C");
  });

  it("keeps every tab signed in when several tabs refresh at once", async () => {
    // Server modeli: cookie bitta, har yangilashda almashadi; eski cookie — 409 (auth.py).
    let cookie = 0;
    let served = 0;
    const server = async (): Promise<Response> => {
      const sent = cookie;
      await new Promise((r) => setTimeout(r, 1));
      if (sent !== served) return json(409, errorBody("auth.refresh_race"));
      served += 1;
      cookie = served;
      return json(200, token(`T${served}`));
    };
    const tabs = (exclusive?: Exclusive) =>
      Array.from({ length: 5 }, () =>
        createAuthClient({
          baseUrl: BASE,
          fetch: makeFetch(server).fn,
          getLanguage: () => "uz",
          sleep: async () => undefined,
          exclusive,
        }),
      );
    // Navbatsiz (Web Locks yo'q): to'qnashuv qayta urinish bilan hal bo'ladi
    const unlocked = tabs((run) => run());
    expect(await Promise.all(unlocked.map((t) => t.refresh()))).toEqual(Array(5).fill(true));

    // Navbat bilan: to'qnashuv umuman bo'lmaydi
    let races = 0;
    let tail: Promise<unknown> = Promise.resolve();
    const queue: Exclusive = (run) => {
      const next = tail.then(run);
      tail = next.catch(() => undefined);
      void next.then((r) => {
        if ((r as Response).status === 409) races += 1;
      });
      return next;
    };
    expect(await Promise.all(tabs(queue).map((t) => t.refresh()))).toEqual(Array(5).fill(true));
    expect(races).toBe(0);
  });

  it("stops after a bounded number of refresh races", async () => {
    let attempt = 0;
    const { fn } = makeFetch(() => {
      attempt += 1;
      return json(409, errorBody("auth.refresh_race"));
    });
    const sleep = vi.fn(async (ms: number) => void ms);
    const client = createAuthClient({ baseUrl: BASE, fetch: fn, getLanguage: () => "uz", sleep });
    expect(await client.refresh()).toBe(false);
    expect(attempt).toBe(6);
    // Serverdagi 10 soniyalik oyna ichida tugaydi (aks holda sessiya "o'g'irlangan" deb yopiladi)
    expect(sleep.mock.calls.reduce((sum, c) => sum + c[0], 0)).toBeLessThan(5000);
  });

  it("waits for the lock, but goes on without it when another tab holds it", async () => {
    vi.useFakeTimers();
    const request = vi.fn(
      (_name: string, opts: { signal: AbortSignal }) =>
        new Promise((_, reject) => {
          opts.signal.addEventListener("abort", () => reject(new Error("timeout")));
        }),
    );
    const controller = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    vi.stubGlobal("navigator", { locks: { request } });
    try {
      const run = vi.fn(async () => 7);
      const result = browserExclusive(run);
      expect(run).not.toHaveBeenCalled();
      controller.abort();
      expect(await result).toBe(7);
      expect(run).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it("waits and retries refresh on 429 / 5xx / network errors instead of logging out", async () => {
    const replies: (() => Response)[] = [
      () => json(429, errorBody("rate_limited")),
      () => {
        throw new TypeError("network");
      },
      () => json(503, {}),
      () => json(200, token("D")),
    ];
    let attempt = 0;
    const { fn } = makeFetch((url) => {
      if (url.endsWith("/auth/refresh")) return replies[attempt++]!();
      return json(200, {});
    });
    const sleep = vi.fn(async (ms: number) => void ms);
    const client = createAuthClient({ baseUrl: BASE, fetch: fn, getLanguage: () => "uz", sleep });
    expect(await client.refresh()).toBe(true);
    expect(attempt).toBe(4);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([1000, 2000, 4000]);
    expect(client.getToken()).toBe("D");
  });

  it("gives up after repeated temporary errors and does not retry a real 401", async () => {
    let attempt = 0;
    const { fn } = makeFetch((url) => {
      if (url.endsWith("/auth/refresh")) {
        attempt += 1;
        return json(429, errorBody("rate_limited"));
      }
      return json(200, {});
    });
    const sleep = vi.fn(async () => undefined);
    const client = createAuthClient({ baseUrl: BASE, fetch: fn, getLanguage: () => "uz", sleep });
    expect(await client.refresh()).toBe(false);
    expect(attempt).toBe(4);

    let denied = 0;
    const second = makeFetch((url) => {
      if (url.endsWith("/auth/refresh")) denied += 1;
      return json(401, errorBody("auth.session_invalid"));
    });
    const other = createAuthClient({
      baseUrl: BASE,
      fetch: second.fn,
      getLanguage: () => "uz",
      sleep,
    });
    expect(await other.refresh()).toBe(false);
    expect(denied).toBe(1);
  });

  it("does not try to refresh on login errors", async () => {
    const { fn, calls } = makeFetch(() => json(401, errorBody("auth.invalid_credentials")));
    const client = createAuthClient({ baseUrl: BASE, fetch: fn, getLanguage: () => "uz" });
    const res = await client.fetch(
      new Request(`${BASE}/api/v1/auth/login`, { method: "POST", body: "{}" }),
    );
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(1);
  });

  it("retries POST bodies after refresh", async () => {
    const bodies: string[] = [];
    const { fn } = makeFetch(async (url, _init, req) => {
      if (url.endsWith("/auth/refresh")) return json(200, token("B"));
      bodies.push(req ? await req.text() : "");
      return req?.headers.get("Authorization") === "Bearer B"
        ? json(201, {})
        : json(401, errorBody("auth.unauthorized"));
    });
    const client = createAuthClient({ baseUrl: BASE, fetch: fn, getLanguage: () => "uz" });
    client.setToken(token("A"));
    const res = await client.fetch(
      new Request(`${BASE}/api/v1/tasks`, { method: "POST", body: '{"title":"x"}' }),
    );
    expect(res.status).toBe(201);
    expect(bodies).toEqual(['{"title":"x"}', '{"title":"x"}']);
  });

  it("reports time until expiry", () => {
    let now = 1_000;
    const client = createAuthClient({
      baseUrl: BASE,
      fetch: vi.fn() as unknown as typeof fetch,
      getLanguage: () => "uz",
      now: () => now,
    });
    expect(client.msUntilExpiry()).toBeNull();
    client.setToken(token("A", 900));
    now += 100_000;
    expect(client.msUntilExpiry()).toBe(800_000);
  });
});

describe("normalizeError", () => {
  it("reads the API error envelope and falls back to status text", async () => {
    const { normalizeError } = await import("./http");
    const res = new Response(null, { status: 409, statusText: "Conflict" });
    expect(
      normalizeError(
        {
          error: {
            code: "auth.tenant_selection_required",
            message: "Pick",
            details: { tenants: [] },
          },
        },
        res,
      ),
    ).toEqual({
      code: "auth.tenant_selection_required",
      message: "Pick",
      details: { tenants: [] },
    });
    expect(normalizeError("oops", res)).toEqual({
      code: "http.409",
      message: "Conflict",
      details: {},
    });
  });
});
