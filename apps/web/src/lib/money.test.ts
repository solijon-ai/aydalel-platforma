import { describe, expect, it } from "vitest";
import { add, cmp, isDecimal, multiplyStrings, parseDec, sumStrings, toFixed } from "./decimal";
import { formatDelta, formatMoney, formatNumber, formatRate, formatRatio, signOf } from "./money";

describe("decimal", () => {
  it("parses and prints without float errors", () => {
    const a = parseDec("0.1");
    const b = parseDec("0.2");
    expect(a && b ? toFixed(add(a, b), 2) : null).toBe("0.30");
    expect(sumStrings(["1250.50", "0.01", null, "-0.51"])).toBe("1250.00");
  });

  it("multiplies quantity by price exactly", () => {
    expect(multiplyStrings("312.5", "18.40")).toBe("5750.00");
    expect(multiplyStrings("0.333", "3")).toBe("1.00");
    expect(multiplyStrings("abc", "3")).toBeNull();
  });

  it("rounds half up", () => {
    const d = parseDec("2.345");
    expect(d ? toFixed(d, 2) : null).toBe("2.35");
    const n = parseDec("-2.345");
    expect(n ? toFixed(n, 2) : null).toBe("-2.35");
  });

  it("validates and compares", () => {
    expect(isDecimal("12.5")).toBe(true);
    expect(isDecimal("12,5")).toBe(false);
    expect(isDecimal("")).toBe(false);
    expect(isDecimal(".")).toBe(false);
    const x = parseDec("0.99");
    const one = parseDec("1");
    expect(x && one ? cmp(x, one) : null).toBe(-1);
  });

  it("handles very large amounts beyond float precision", () => {
    expect(sumStrings(["9007199254740993.01", "0.01"])).toBe("9007199254740993.02");
  });
});

describe("money formatting", () => {
  it("formats per language", () => {
    expect(formatMoney("1234567.5", "USD", "en")).toBe("1,234,567.50 USD");
    expect(formatMoney("1234567.5", "UZS", "uz")).toBe("1 234 567,50 UZS");
    expect(formatMoney("-1000", "USD", "ru")).toBe("-1 000,00 USD");
    expect(formatMoney(null, "USD", "en")).toBe("—");
    expect(formatMoney("999.999", null, "en")).toBe("1,000.00");
  });

  it("drops zero tiyin for UZS but keeps real fractions", () => {
    expect(formatMoney("660000.0", "UZS", "uz")).toBe("660\u00a0000 UZS");
    expect(formatMoney("660000.00", "uzs", "en")).toBe("660,000 uzs");
    expect(formatMoney("660000.5", "UZS", "ru")).toBe("660\u00a0000,50 UZS");
    expect(formatMoney("0", "USD", "uz")).toBe("0,00 USD");
    expect(formatMoney("0", "UZS", "uz")).toBe("0 UZS");
  });

  it("formats rates without useless zeros", () => {
    expect(formatRate("12650.000000", "uz")).toBe("12\u00a0650,00");
    expect(formatRate("237.340000", "en")).toBe("237.34");
    expect(formatRate("0.0000790", "en")).toBe("0.000079");
    expect(formatRate(null, "en")).toBe("—");
  });

  it("formats numbers with given digits", () => {
    expect(formatNumber("1500", "en", 0)).toBe("1,500");
    expect(formatNumber("0.5", "uz", 1)).toBe("0,5");
  });

  it("formats ratios and deltas", () => {
    expect(formatRatio("0.1234", "en")).toBe("12.3%");
    expect(formatRatio(null, "en")).toBe("—");
    expect(formatDelta("0.25", "en")).toBe("+25.0%");
    expect(formatDelta("-0.1", "en")).toBe("−10.0%");
    expect(formatDelta(null, "en")).toBeNull();
    expect(signOf("-0.01")).toBe(-1);
    expect(signOf("0")).toBe(0);
  });
});
