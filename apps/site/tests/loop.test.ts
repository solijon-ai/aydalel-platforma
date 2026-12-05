import { describe, expect, it } from "vitest";

import { clonesAfter, mod, revealOffset, stepOffset, wrapOffset } from "@/lib/loop";

describe("mod / wrapOffset", () => {
  it("manfiy qoldiq musbat bo'ladi", () => {
    expect(mod(-1, 5)).toBe(4);
    expect(mod(7, 5)).toBe(2);
  });

  it("siljish [cw, 2cw) oralig'ida aylanadi", () => {
    expect(wrapOffset(1000, 1000)).toBe(1000);
    expect(wrapOffset(2000, 1000)).toBe(1000);
    expect(wrapOffset(2350, 1000)).toBe(1350);
    expect(wrapOffset(999, 1000)).toBe(1999);
    expect(wrapOffset(-250, 1000)).toBe(1750);
  });

  it("nusxa kengligi noma'lum bo'lsa — o'zgarmaydi", () => {
    expect(wrapOffset(123, 0)).toBe(123);
  });
});

describe("clonesAfter", () => {
  it("ekran o'ng cheti hech qachon bo'sh qolmaydi", () => {
    for (const [vw, cw] of [
      [1920, 600],
      [375, 1500],
      [2560, 2560],
    ] as const) {
      const n = clonesAfter(vw, cw);
      // eng katta siljish (2cw) + ekran kengligi ≤ lenta oxiri (oldingi + asl + n nusxa)
      expect(2 * cw + vw).toBeLessThanOrEqual((2 + n) * cw);
    }
  });

  it("o'lcham noma'lum — bitta nusxa", () => {
    expect(clonesAfter(0, 0)).toBe(1);
  });
});

describe("revealOffset", () => {
  it("karta ko'rinib turgan bo'lsa — null", () => {
    expect(revealOffset(1000, 800, 1100, 300, 24)).toBeNull();
  });

  it("chapda yashiringan karta — chap chetga", () => {
    expect(revealOffset(1000, 800, 900, 300, 24)).toBe(876);
  });

  it("o'ngda yashiringan karta — o'ng chetga", () => {
    expect(revealOffset(1000, 800, 1700, 300, 24)).toBe(1224);
  });
});

describe("stepOffset", () => {
  it("keyingi/oldingi karta chegarasiga", () => {
    expect(stepOffset(1000, 1000, 320, 1)).toBe(1320);
    expect(stepOffset(1150, 1000, 320, 1)).toBe(1320);
    expect(stepOffset(1000, 1000, 320, -1)).toBe(680);
  });
});
