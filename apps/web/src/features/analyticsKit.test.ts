import { describe, expect, it } from "vitest";
import { compact } from "./analyticsKit";

describe("compact", () => {
  it("o'zbekcha birliklar bilan", () => {
    expect(compact(0, "uz")).toBe("0");
    expect(compact(750, "uz")).toBe("750");
    expect(compact(12_400, "uz")).toBe("12,4\u00a0ming");
    expect(compact(100_000, "uz")).toBe("100\u00a0ming");
    expect(compact(10_100_000_000, "uz")).toBe("10,1\u00a0mlrd");
    expect(compact(-5_000, "uz")).toBe("-5\u00a0ming");
  });

  it("yaxlitlashda keyingi birlikka o'tadi", () => {
    expect(compact(999_960, "uz")).toBe("1\u00a0mln");
  });

  it("o'q uchun ikki xona — ortiqcha nolsiz", () => {
    expect(compact(2_250, "uz", 2)).toBe("2,25\u00a0ming");
    expect(compact(1_500, "uz", 2)).toBe("1,5\u00a0ming");
  });

  it("boshqa tillar brauzer qoidasi bilan", () => {
    expect(compact(12_400, "en")).toBe("12.4K");
  });
});
