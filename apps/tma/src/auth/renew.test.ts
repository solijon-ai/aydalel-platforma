import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import type { TokenOut } from "../api/types";
import { decodeAccessToken, renewWithRefreshCookie, type TokenPrincipal } from "./renew";

function b64url(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const binary = Array.from(bytes, (b) => String.fromCharCode(b)).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function jwt(claims: Record<string, unknown>): string {
  return `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(claims)}.sig`;
}

const ME: TokenPrincipal = {
  accountId: "acc-1",
  tenantId: "ten-1",
  membershipId: "mem-1",
};

const token = (claims: Record<string, unknown>): TokenOut => ({
  access_token: jwt(claims),
  token_type: "bearer",
  expires_in: 900,
  tenant_id: String(claims.tid ?? ""),
  mfa_setup_required: false,
});

const mine = { sub: "acc-1", tid: "ten-1", mid: "mem-1", sid: "s" };

describe("decodeAccessToken", () => {
  it("sub/tid/mid ni o'qiydi (UTF-8 va base64url)", () => {
    expect(decodeAccessToken(jwt({ ...mine, name: "Ғолиб" }))).toEqual(ME);
  });

  it("buzilgan token — null", () => {
    expect(decodeAccessToken("abc")).toBeNull();
    expect(decodeAccessToken("a.!!!.c")).toBeNull();
    expect(decodeAccessToken(jwt({ sub: "acc-1" }))).toBeNull();
  });
});

describe("renewWithRefreshCookie", () => {
  it("o'sha sessiya egasi — yangi token qaytadi (initData/2FA kerak emas)", async () => {
    const post = vi.fn(async () => token(mine));
    const r = await renewWithRefreshCookie(post, ME);
    expect(r).toMatchObject({ kind: "ok", principal: ME });
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("oldingi sessiya yo'q — cookie ishlatilmaydi", async () => {
    const post = vi.fn(async () => token(mine));
    expect(await renewWithRefreshCookie(post, null)).toEqual({ kind: "unavailable" });
    expect(post).not.toHaveBeenCalled();
  });

  it("cookie boshqa akkaunt yoki kompaniyaniki bo'lsa — qabul qilinmaydi", async () => {
    for (const claims of [
      { ...mine, sub: "acc-2" },
      { ...mine, tid: "ten-2" },
      { ...mine, mid: "mem-2" },
    ]) {
      const r = await renewWithRefreshCookie(async () => token(claims), ME);
      expect(r).toEqual({ kind: "unavailable" });
    }
  });

  it("401 (cookie yo'q/eskirgan) — initData'ga o'tish uchun unavailable", async () => {
    const r = await renewWithRefreshCookie(async () => {
      throw new ApiError(401, "auth.session_invalid", "");
    }, ME);
    expect(r).toEqual({ kind: "unavailable" });
  });

  it("tarmoq xatosi — network (sessiya tashlanmaydi)", async () => {
    const r = await renewWithRefreshCookie(async () => {
      throw new ApiError(0, "network", "");
    }, ME);
    expect(r).toEqual({ kind: "network" });
  });
});
