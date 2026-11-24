import { describe, expect, it, vi } from "vitest";
import { ApiError, configureClient, request } from "../api/client";
import type { TokenOut } from "../api/types";
import { singleFlight } from "../lib/singleFlight";
import { loginWithTelegram, tenantStorageKey, type LoginBody } from "./login";

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

const token = (tenant_id: string): TokenOut => ({
  access_token: `tok-${tenant_id}`,
  token_type: "bearer",
  expires_in: 900,
  tenant_id,
  mfa_setup_required: false,
});

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const KEY = tenantStorageKey("42");

const selection = () =>
  new ApiError(409, "auth.tenant_selection_required", "Kompaniyani tanlang.", {
    tenants: [
      { id: A, name: "Aydalel" },
      { id: B, name: "Demo xizmat" },
    ],
  });

describe("loginWithTelegram", () => {
  it("bitta kompaniya: darhol kiradi va tanlovni eslab qoladi", async () => {
    const storage = memoryStorage();
    const post = vi.fn(async () => token(A));
    const r = await loginWithTelegram({ post, storage }, { initData: "x", userKey: "42" });
    expect(r.kind).toBe("ok");
    expect(post).toHaveBeenCalledWith({ init_data: "x", tenant_id: null, totp_code: null });
    expect(storage.map.get(KEY)).toBe(A);
  });

  it("bir nechta kompaniya: 409 → tanlash ro'yxati qaytadi", async () => {
    const storage = memoryStorage();
    const post = vi.fn(async () => {
      throw selection();
    });
    const r = await loginWithTelegram({ post, storage }, { initData: "x", userKey: "42" });
    expect(r).toEqual({
      kind: "select_tenant",
      tenants: [
        { id: A, name: "Aydalel" },
        { id: B, name: "Demo xizmat" },
      ],
    });
  });

  it("tanlangan kompaniya bilan kirish va keyingi safar eslab qolingan bilan", async () => {
    const storage = memoryStorage();
    const post = vi.fn(async (body: LoginBody) => {
      if (!body.tenant_id) throw selection();
      return token(body.tenant_id);
    });
    const r1 = await loginWithTelegram(
      { post, storage },
      { initData: "x", userKey: "42", tenantId: B },
    );
    expect(r1.kind === "ok" && r1.token.tenant_id).toBe(B);

    post.mockClear();
    const r2 = await loginWithTelegram({ post, storage }, { initData: "x", userKey: "42" });
    expect(r2.kind).toBe("ok");
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![0].tenant_id).toBe(B);
  });

  it("eslab qolingan kompaniyada a'zolik yo'q: eslatma o'chadi va tanlovsiz qayta urinadi", async () => {
    const storage = memoryStorage({ [KEY]: B });
    const post = vi.fn(async (body: LoginBody) => {
      if (body.tenant_id === B) throw new ApiError(403, "auth.no_membership", "");
      return token(A);
    });
    const r = await loginWithTelegram({ post, storage }, { initData: "x", userKey: "42" });
    expect(r.kind).toBe("ok");
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1]![0].tenant_id).toBeNull();
    expect(storage.map.get(KEY)).toBe(A);
  });

  it("aniq tanlangan kompaniyada a'zolik yo'q bo'lsa — qayta urinmaydi, xato qaytaradi", async () => {
    const storage = memoryStorage();
    const post = vi.fn(async () => {
      throw new ApiError(403, "auth.no_membership", "Siz biriktirilmagansiz");
    });
    const r = await loginWithTelegram(
      { post, storage },
      { initData: "x", userKey: "42", tenantId: B },
    );
    expect(r.kind).toBe("error");
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("2FA: mfa_required → kod so'raladi; noto'g'ri kod → invalid", async () => {
    const storage = memoryStorage();
    const post = vi.fn(async (body: LoginBody) => {
      if (!body.totp_code) throw new ApiError(401, "auth.mfa_required", "");
      if (body.totp_code !== "123456") throw new ApiError(401, "auth.mfa_invalid", "");
      return token(A);
    });
    const deps = { post, storage };
    const r1 = await loginWithTelegram(deps, { initData: "x", userKey: "42", tenantId: A });
    expect(r1).toEqual({ kind: "mfa_required", tenantId: A, invalid: false });
    const r2 = await loginWithTelegram(deps, {
      initData: "x",
      userKey: "42",
      tenantId: A,
      totpCode: "000000",
    });
    expect(r2).toEqual({ kind: "mfa_required", tenantId: A, invalid: true });
    const r3 = await loginWithTelegram(deps, {
      initData: "x",
      userKey: "42",
      tenantId: A,
      totpCode: "123456",
    });
    expect(r3.kind).toBe("ok");
  });

  it("noto'g'ri initData — xato sifatida qaytadi", async () => {
    const post = vi.fn(async () => {
      throw new ApiError(401, "auth.invalid_telegram_data", "");
    });
    const r = await loginWithTelegram(
      { post, storage: memoryStorage() },
      { initData: "x", userKey: null },
    );
    expect(r.kind === "error" && r.error.code).toBe("auth.invalid_telegram_data");
  });
});

describe("401 → qayta kirish va so'rovni takrorlash", () => {
  it("token eskirganda bir marta qayta kiradi; parallel so'rovlar bitta kirishni kutadi", async () => {
    let current = "old";
    const login = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 5));
      current = "new";
      return true;
    });
    const reauth = singleFlight(login);
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>).Authorization;
      if (auth !== "Bearer new") {
        return new Response(JSON.stringify({ error: { code: "auth.unauthorized" } }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    configureClient({
      baseUrl: "http://api.test",
      getToken: () => current,
      reauth,
      fetch: fetchMock as unknown as typeof fetch,
    });
    const results = await Promise.all([request("GET", "/me"), request("GET", "/tasks")]);
    expect(results).toEqual([{ ok: true }, { ok: true }]);
    expect(login).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("qayta kirish muvaffaqiyatsiz — xato kodi bilan ApiError", async () => {
    configureClient({
      baseUrl: "http://api.test",
      getToken: () => "old",
      reauth: async () => false,
      fetch: (async () =>
        new Response(JSON.stringify({ error: { code: "auth.unauthorized", message: "Kiring" } }), {
          status: 401,
          headers: { "content-type": "application/json" },
        })) as unknown as typeof fetch,
    });
    await expect(request("GET", "/me")).rejects.toMatchObject({
      status: 401,
      code: "auth.unauthorized",
      message: "Kiring",
    });
  });

  it("tarmoq xatosi — status 0 (isNetwork)", async () => {
    configureClient({
      fetch: (async () => {
        throw new TypeError("Failed to fetch");
      }) as unknown as typeof fetch,
    });
    const err = await request("GET", "/me").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).isNetwork).toBe(true);
  });
});
