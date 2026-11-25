import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatInt } from "./format";

describe("format (server va brauzerda bir xil)", () => {
  it("sana va vaqt tenant vaqt zonasida", () => {
    const iso = "2026-11-25T09:05:00Z";
    expect(formatDate(iso, "uz", "Asia/Tashkent")).toBe("25.11.2026");
    expect(formatDateTime(iso, "uz", "Asia/Tashkent")).toBe("25.11.2026 14:05");
    expect(formatDate("2026-01-02", "en")).toBe("02.01.2026");
  });

  it("butun son guruhlanadi", () => {
    expect(formatInt(1234567, "en")).toBe("1,234,567");
    expect(formatInt(1234567, "uz")).toMatch(/^1\s234\s567$/u);
    expect(formatInt(null, "uz")).toBe("—");
  });
});
