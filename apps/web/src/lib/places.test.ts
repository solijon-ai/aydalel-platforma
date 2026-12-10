import { describe, expect, it } from "vitest";
import { normalizeCity, UZ_PLACES } from "./places";

describe("normalizeCity", () => {
  it("eski va kirillcha yozuvni to'g'ri lotinchaga keltiradi", () => {
    expect(normalizeCity("Navoi")).toBe("Navoiy");
    expect(normalizeCity("навои")).toBe("Navoiy");
    expect(normalizeCity("  samarkand ")).toBe("Samarqand");
    expect(normalizeCity("Tashkent")).toBe("Toshkent");
  });

  it("katta-kichik harf va apostrof turidan qat'i nazar", () => {
    expect(normalizeCity("navoiy")).toBe("Navoiy");
    expect(normalizeCity("FARG‘ONA")).toBe("Farg'ona");
    expect(normalizeCity("fargona")).toBe("Farg'ona");
    expect(normalizeCity("navoiy viloyati")).toBe("Navoiy viloyati");
  });

  it("ro'yxatda yo'q nomni o'zgartirmaydi", () => {
    expect(normalizeCity("Istanbul")).toBe("Istanbul");
    expect(normalizeCity("  Yangi   qishloq ")).toBe("Yangi qishloq");
    expect(normalizeCity("")).toBe("");
  });

  it("takliflar ro'yxatida takror yo'q", () => {
    expect(new Set(UZ_PLACES).size).toBe(UZ_PLACES.length);
  });
});
