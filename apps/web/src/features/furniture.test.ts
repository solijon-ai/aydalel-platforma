import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/http";
import { uz } from "@/i18n/uz";
import {
  canSubmitNasiya,
  FURNITURE_CALC_MODES,
  FURNITURE_MATERIAL_KINDS,
  FURNITURE_PAYMENTS,
  FURNITURE_PREORDER_STATUSES,
  FURNITURE_TEMPLATE_KINDS,
  NASIYA_STATUSES,
  nasiyaPending,
  templateErrorLines,
} from "./furniture";
import { isReauthRequired, secretFromUri } from "./twoFactor";

const err = (code: string, details: Record<string, unknown> = {}) =>
  new ApiError(422, { code, message: "x", details });

describe("mebel: shablon xatosi tafsiloti", () => {
  it("noto'g'ri maydon yo'llari va formula tafsiloti chiqadi", () => {
    expect(
      templateErrorLines(err("furniture.template_invalid", { errors: ["parts.0.w", "params"] })),
    ).toEqual(["parts.0.w", "params"]);
    expect(templateErrorLines(err("furniture.formula", { part: "side", reason: "x" }))).toEqual([
      "part: side",
      "reason: x",
    ]);
    expect(
      templateErrorLines(
        err("validation.invalid", { fields: [{ field: "parts.1.material", type: "missing" }] }),
      ),
    ).toEqual(["parts.1.material: missing"]);
  });

  it("API xatosi bo'lmasa yoki tafsilot yo'q bo'lsa — bo'sh", () => {
    expect(templateErrorLines(new Error("x"))).toEqual([]);
    expect(templateErrorLines(err("furniture.template_invalid"))).toEqual([]);
  });
});

describe("mebel: Nasiya holati", () => {
  it("yuborilgan/tasdiqlangan arizani qayta yuborib bo'lmaydi", () => {
    expect(canSubmitNasiya("requested")).toBe(true);
    expect(canSubmitNasiya("error")).toBe(true);
    expect(canSubmitNasiya("rejected")).toBe(true);
    for (const s of ["queued", "submitted", "approved", "not_applicable"]) {
      expect(canSubmitNasiya(s)).toBe(false);
    }
  });

  it("navbatdagi ariza kutiladi", () => {
    expect(nasiyaPending("queued")).toBe(true);
    expect(nasiyaPending("submitted")).toBe(false);
    expect(nasiyaPending(null)).toBe(false);
  });
});

describe("mebel: enum tarjimalari", () => {
  it("har bir qiymatning o'zbekcha nomi bor", () => {
    const groups: [string, readonly string[]][] = [
      ["furnitureMaterial", FURNITURE_MATERIAL_KINDS],
      ["furnitureKind", FURNITURE_TEMPLATE_KINDS],
      ["furnitureCalcMode", FURNITURE_CALC_MODES],
      ["furniturePayment", FURNITURE_PAYMENTS],
      ["furnitureStatus", FURNITURE_PREORDER_STATUSES],
      ["nasiyaStatus", NASIYA_STATUSES],
    ];
    const dict = uz as Record<string, string>;
    const missing = groups.flatMap(([g, values]) =>
      values.map((v) => `enum.${g}.${v}`).filter((k) => !dict[k]),
    );
    expect(missing).toEqual([]);
  });
});

describe("2FA", () => {
  it("qayta tasdiqlash talabi aniqlanadi", () => {
    expect(
      isReauthRequired(
        new ApiError(403, { code: "auth.reauth_required", message: "", details: {} }),
      ),
    ).toBe(true);
    expect(isReauthRequired(err("auth.invalid_credentials"))).toBe(false);
    expect(isReauthRequired(null)).toBe(false);
  });

  it("otpauth havolasidan kalit", () => {
    expect(secretFromUri("otpauth://totp/X:me?secret=ABC123&issuer=X")).toBe("ABC123");
    expect(secretFromUri("not a uri")).toBeNull();
  });
});
