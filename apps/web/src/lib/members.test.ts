import { describe, expect, it } from "vitest";
import { generatePassword, inviteProblem, MIN_PASSWORD_LENGTH, sortRoles } from "./members";

const draft = (over: Partial<Parameters<typeof inviteProblem>[0]>) =>
  inviteProblem({ email: "", phone: "", telegram: "", password: "", ...over });

describe("inviteProblem", () => {
  it("kamida bitta aloqa kaliti kerak", () => {
    expect(draft({})).toBe("members.contactRequired");
    expect(draft({ email: "   " })).toBe("members.contactRequired");
  });

  it("email, telefon va Telegram ID birga kiritilishi mumkin", () => {
    expect(draft({ email: "a@b.uz", phone: "+998901234567", password: "x".repeat(12) })).toBeNull();
    // Telegram ID bor — Mini App'ga parolsiz kiradi, parol ixtiyoriy
    expect(draft({ email: "a@b.uz", phone: "+998901234567", telegram: "123" })).toBeNull();
    expect(draft({ email: "a@b.uz", telegram: "@ism" })).toBe("form.invalidInt");
  });

  it("Telegram ID faqat raqam", () => {
    expect(draft({ telegram: "@ism" })).toBe("form.invalidInt");
    expect(draft({ telegram: " 990000001 " })).toBeNull();
  });

  it("email yoki telefon bilan qo'shilganda parol majburiy", () => {
    expect(draft({ email: "a@b.uz" })).toBe("members.passwordRequired");
    expect(draft({ phone: "+998901234567" })).toBe("members.passwordRequired");
    expect(draft({ email: "a@b.uz", password: "x".repeat(MIN_PASSWORD_LENGTH) })).toBeNull();
  });

  it("qisqa parol rad etiladi (Telegram bilan ham)", () => {
    expect(draft({ email: "a@b.uz", password: "qisqa" })).toBe("members.passwordShort");
    expect(draft({ telegram: "123", password: "qisqa" })).toBe("members.passwordShort");
  });
});

describe("generatePassword", () => {
  it("so'ralgan uzunlikda, o'xshash belgilarsiz", () => {
    const password = generatePassword();
    expect(password).toHaveLength(14);
    expect(password).toMatch(/^[a-km-np-zA-HJ-NP-Z2-9]+$/);
    expect(generatePassword(20)).toHaveLength(20);
  });

  it("har safar boshqa qiymat", () => {
    expect(new Set(Array.from({ length: 20 }, () => generatePassword())).size).toBe(20);
  });

  it("chegaradan yuqori tasodifiy qiymatlarni tashlab yuboradi", () => {
    let calls = 0;
    const password = generatePassword(4, (buffer) => {
      calls += 1;
      // Birinchi chaqiriq — faqat yaroqsiz qiymatlar, ikkinchisi — 0, 1, 2, 3
      buffer.forEach((_, i) => (buffer[i] = calls === 1 ? 0xffff_ffff : i));
      return buffer;
    });
    expect(calls).toBe(2);
    expect(password).toBe("abcd");
  });
});

describe("sortRoles", () => {
  it("xodim rollari ish tartibida, hamkor va mijoz oxirida", () => {
    const codes = [
      "accountant",
      "admin",
      "client",
      "manager",
      "owner",
      "partner",
      "zamer",
      "brigadir",
    ];
    expect(sortRoles(codes.map((code) => ({ code }))).map((r) => r.code)).toEqual([
      "owner",
      "admin",
      "manager",
      "accountant",
      "brigadir",
      "zamer",
      "partner",
      "client",
    ]);
  });
});
