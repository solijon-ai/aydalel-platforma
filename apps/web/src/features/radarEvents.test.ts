import { describe, expect, it } from "vitest";
import { missingEventInfo, orderEvents } from "./radarEvents";
import { normalizeMinScore, sourceHealth } from "./tenders";

const TODAY = "2026-12-10";

describe("orderEvents", () => {
  it("eng yaqin bo'lajak ko'rgazma birinchi, o'tganlari oxirida", () => {
    const rows = [
      { id: "stonetec", starts_on: "2028-06-21" },
      { id: "old", starts_on: "2026-03-01" },
      { id: "poznan", starts_on: "2027-01-26" },
      { id: "older", starts_on: "2025-09-01" },
      { id: "marmomac", starts_on: "2027-09-28" },
    ];
    expect(orderEvents(rows, TODAY).map((r) => r.id)).toEqual([
      "poznan",
      "marmomac",
      "stonetec",
      "old",
      "older",
    ]);
  });
});

describe("missingEventInfo", () => {
  it("bo'sh muddatlar, byudjet va tayyorgarlikni ko'rsatadi", () => {
    expect(missingEventInfo({ starts_on: "2027-01-26", status: "planned" }, TODAY)).toEqual([
      "registration",
      "compensation",
      "budget",
      "checklist",
    ]);
  });

  it("to'ldirilgan, o'tgan yoki rad etilgan ko'rgazmada ogohlantirish yo'q", () => {
    const full = {
      starts_on: "2027-01-26",
      status: "planned",
      registration_deadline: "2026-12-20",
      compensation_deadline: "2026-12-25",
      budget: "5000.00",
      checklist: [{ item: "Stend", done: false }],
    };
    expect(missingEventInfo(full, TODAY)).toEqual([]);
    expect(missingEventInfo({ starts_on: "2026-01-01", status: "planned" }, TODAY)).toEqual([]);
    expect(missingEventInfo({ starts_on: "2027-01-26", status: "skipped" }, TODAY)).toEqual([]);
  });

  it("ro'yxatdan o'tilgan bo'lsa ro'yxatdan o'tish muddati so'ralmaydi", () => {
    expect(
      missingEventInfo(
        { starts_on: "2027-01-26", status: "registered", compensation_deadline: "2026-12-25" },
        TODAY,
      ),
    ).toEqual(["budget", "checklist"]);
  });
});

describe("sourceHealth", () => {
  it("o'chiq va hali ishlamagan manba 'ishlayapti' emas", () => {
    expect(sourceHealth({ active: false, error_count: 0 })).toBe("disabled");
    expect(sourceHealth({ active: false, error_count: 60 })).toBe("disabled");
    expect(sourceHealth({ active: true, error_count: 0, last_run_at: null })).toBe("never");
    expect(sourceHealth({ active: true, error_count: 60, last_run_at: "2026-12-10" })).toBe(
      "failing",
    );
    expect(sourceHealth({ active: true, error_count: 0, last_run_at: "2026-12-10" })).toBe("ok");
  });
});

describe("normalizeMinScore", () => {
  it("1–10 oralig'idagi butun son, noto'g'ri qiymat — standart 6", () => {
    expect(normalizeMinScore(undefined)).toBe(6);
    expect(normalizeMinScore("abc")).toBe(6);
    expect(normalizeMinScore(7)).toBe(7);
    expect(normalizeMinScore(0)).toBe(1);
    expect(normalizeMinScore(15)).toBe(10);
  });
});
