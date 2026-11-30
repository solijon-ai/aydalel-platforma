import { describe, expect, it } from "vitest";
import { formatPhone } from "./phone";

describe("formatPhone", () => {
  it("groups Uzbek numbers", () => {
    expect(formatPhone("+998901110112")).toBe("+998 90 111 01 12");
  });

  it("groups foreign numbers after the country code", () => {
    expect(formatPhone("+905321110109")).toBe("+90 532 111 01 09");
    expect(formatPhone("+8613800138000")).toBe("+86 138 0013 8000");
  });

  it("returns unknown values unchanged", () => {
    expect(formatPhone("901234567")).toBe("901234567");
    expect(formatPhone(null)).toBe("");
  });
});
