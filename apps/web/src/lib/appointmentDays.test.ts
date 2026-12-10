import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  calendarDays,
  dayKey,
  rangeParams,
  startOfWeek,
} from "./appointmentDays";

describe("calendar", () => {
  it("hafta dushanbadan boshlanadi", () => {
    // 2026-12-10 — payshanba
    expect(startOfWeek("2026-12-10")).toBe("2026-12-07");
    expect(startOfWeek("2026-12-07")).toBe("2026-12-07");
    expect(startOfWeek("2026-12-13")).toBe("2026-12-07");
  });

  it("kun va oy qo'shish (oy/yil chegarasi)", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-01");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-01");
  });

  it("hafta ko'rinishi — 7 kun", () => {
    const days = calendarDays("2026-12-10", "week");
    expect(days).toHaveLength(7);
    expect(days[0]).toBe("2026-12-07");
    expect(days[6]).toBe("2026-12-13");
  });

  it("oy ko'rinishi — to'liq haftalar", () => {
    const days = calendarDays("2026-12-10", "month");
    expect(days[0]).toBe("2026-11-30");
    expect(days[days.length - 1]).toBe("2027-01-03");
    expect(days.length % 7).toBe(0);
    expect(days).toContain("2026-12-01");
    expect(days).toContain("2026-12-31");
  });

  it("vaqt zonasidagi kun va API oralig'i", () => {
    // 20:30 UTC — Toshkentda ertasi kun (UTC+5)
    expect(dayKey("2026-12-10T20:30:00Z", "Asia/Tashkent")).toBe("2026-12-11");
    expect(dayKey("2026-12-10T20:30:00Z", "UTC")).toBe("2026-12-10");
    expect(rangeParams(["2026-12-07", "2026-12-13"], "Asia/Tashkent")).toEqual({
      scheduled_at__gte: "2026-12-06T19:00:00.000Z",
      scheduled_at__lte: "2026-12-13T18:59:59.000Z",
    });
    expect(rangeParams([], "UTC")).toEqual({});
  });
});
