import { describe, expect, it } from "vitest";
import { divideStrings } from "./decimal";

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
