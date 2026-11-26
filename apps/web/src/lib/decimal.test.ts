import { describe, expect, it } from "vitest";
import { divideStrings, normalizeDecimalInput } from "./decimal";

describe("divideStrings", () => {
  it("divides decimal strings without floats", () => {
    expect(divideStrings("50", "200")).toBe("0.2500");
    expect(divideStrings("1", "3")).toBe("0.3333");
    expect(divideStrings("2", "3")).toBe("0.6667");
    expect(divideStrings("125.50", "100", 2)).toBe("1.26");
    expect(divideStrings("-1", "4")).toBe("-0.2500");
  });

  it("returns null for missing or zero divisor", () => {
    expect(divideStrings("5", "0")).toBeNull();
    expect(divideStrings(null, "3")).toBeNull();
    expect(divideStrings("5", "")).toBeNull();
  });
});

describe("normalizeDecimalInput", () => {
  it("accepts local formats: space groups and comma decimals", () => {
    expect(normalizeDecimalInput("1 234,5")).toBe("1234.5");
    expect(normalizeDecimalInput("1\u00a0234\u00a0567,00", "ru")).toBe("1234567.00");
    expect(normalizeDecimalInput("12.5")).toBe("12.5");
    expect(normalizeDecimalInput("-0,5")).toBe("-0.5");
  });

  it("reads a lone comma as thousands only in the English interface", () => {
    expect(normalizeDecimalInput("1,234", "en")).toBe("1234");
    expect(normalizeDecimalInput("1,234", "uz")).toBe("1.234");
    expect(normalizeDecimalInput("1,5", "en")).toBe("1.5");
  });

  it("treats the last separator as the decimal one when both are present", () => {
    expect(normalizeDecimalInput("1,234.50", "uz")).toBe("1234.50");
    expect(normalizeDecimalInput("1.234,50", "en")).toBe("1234.50");
    expect(normalizeDecimalInput("1.234.567", "uz")).toBe("1234567");
  });

  it("rejects ambiguous or malformed input instead of guessing", () => {
    expect(normalizeDecimalInput("1,23,4")).toBeNull();
    expect(normalizeDecimalInput("12,34.5,6")).toBeNull();
    expect(normalizeDecimalInput("12a")).toBeNull();
    expect(normalizeDecimalInput("  ")).toBeNull();
  });
});
