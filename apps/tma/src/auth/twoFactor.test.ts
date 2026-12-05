import { describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import { isReauthRequired, reauthBody, secretFromUri } from "./TwoFactor";

describe("2FA yordamchilari", () => {
  it("qayta tasdiqlash talabi aniqlanadi", () => {
    expect(isReauthRequired(new ApiError(403, "auth.reauth_required", "x"))).toBe(true);
    expect(isReauthRequired(new ApiError(422, "auth.invalid_credentials", "x"))).toBe(false);
    expect(isReauthRequired(new Error("x"))).toBe(false);
  });

  it("parol bo'lsa yuboriladi, bo'lmasa — bo'sh tana (yangi sessiya kutiladi)", () => {
    expect(reauthBody("secret")).toEqual({ current_password: "secret" });
    expect(reauthBody("")).toEqual({});
  });

  it("otpauth havolasidan kalit", () => {
    expect(secretFromUri("otpauth://totp/A:b?secret=JBSWY3DP&issuer=A")).toBe("JBSWY3DP");
    expect(secretFromUri("otpauth://totp/A:b?issuer=A")).toBeNull();
  });
});
