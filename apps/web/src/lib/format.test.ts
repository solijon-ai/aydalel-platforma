import { describe, expect, it } from "vitest";
import {
  endOfTodayIso,
  formatDate,
  formatDateTime,
  formatInt,
  isoToLocalInput,
  localInputToIso,
  startOfTodayIso,
} from "./format";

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

describe("datetime input in the tenant time zone", () => {
  it("converts a wall-clock value in Asia/Tashkent (UTC+5) to UTC and back", () => {
    expect(localInputToIso("2026-11-26T14:30", "Asia/Tashkent")).toBe("2026-11-26T09:30:00.000Z");
    expect(isoToLocalInput("2026-11-26T09:30:00Z", "Asia/Tashkent")).toBe("2026-11-26T14:30");
    // Kun chegarasidan o'tadi
    expect(localInputToIso("2026-11-26T02:00", "Asia/Tashkent")).toBe("2026-11-25T21:00:00.000Z");
  });

  it("handles a zone with daylight saving time", () => {
    expect(localInputToIso("2026-07-01T12:00", "Europe/Berlin")).toBe("2026-07-01T10:00:00.000Z");
    expect(localInputToIso("2026-12-01T12:00", "Europe/Berlin")).toBe("2026-12-01T11:00:00.000Z");
    expect(isoToLocalInput("2026-07-01T10:00:00Z", "Europe/Berlin")).toBe("2026-07-01T12:00");
  });

  it("rejects malformed input", () => {
    expect(localInputToIso("", "Asia/Tashkent")).toBeNull();
    expect(localInputToIso("26.11.2026", "Asia/Tashkent")).toBeNull();
    expect(isoToLocalInput("nope", "Asia/Tashkent")).toBe("");
  });

  it("day boundaries follow the tenant zone, not the browser", () => {
    const start = startOfTodayIso("Asia/Tashkent");
    const end = endOfTodayIso("Asia/Tashkent");
    expect(start.endsWith("T19:00:00.000Z")).toBe(true);
    expect(end.endsWith("T18:59:59.999Z")).toBe(true);
    expect(new Date(end).getTime() - new Date(start).getTime()).toBe(86_400_000 - 1);
  });
});
