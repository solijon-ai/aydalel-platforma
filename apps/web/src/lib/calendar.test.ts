import { describe, expect, it } from "vitest";
import { isListColumn } from "@/components/data/CrudPage";
import { timelineTitle } from "@/components/data/Timeline";
import { addMonths, formatMonthLabel, monthGrid, parseYearMonth, splitNames } from "./calendar";

const UZ = splitNames(
  "Yanvar,Fevral,Mart,Aprel,May,Iyun,Iyul,Avgust,Sentabr,Oktabr,Noyabr,Dekabr",
  12,
);

describe("calendar helpers", () => {
  it("formats a month in the interface language, not the browser's", () => {
    expect(formatMonthLabel("2026-12", UZ)).toBe("Dekabr 2026");
    expect(formatMonthLabel("2026-12-01", UZ)).toBe("Dekabr 2026");
    const zh = splitNames("1月,2月,3月,4月,5月,6月,7月,8月,9月,10月,11月,12月", 12);
    expect(formatMonthLabel("2026-12", zh, "{year}年{month}")).toBe("2026年12月");
    expect(formatMonthLabel("garbage", UZ)).toBe("");
    expect(formatMonthLabel("2026-13", UZ)).toBe("");
  });

  it("falls back to numbers when a dictionary list is malformed", () => {
    expect(splitNames("a,b", 3)).toEqual(["1", "2", "3"]);
  });

  it("shifts months across years", () => {
    expect(addMonths(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(addMonths(2026, 6, -18)).toEqual({ year: 2024, month: 12 });
    expect(parseYearMonth("2026-07-15")).toEqual({ year: 2026, month: 7 });
  });

  it("builds a Monday-first six-week grid", () => {
    const grid = monthGrid(2026, 12); // 1 dekabr 2026 — seshanba
    expect(grid).toHaveLength(6);
    expect(grid[0]?.[0]).toEqual({ iso: "2026-11-30", day: 30, inMonth: false });
    expect(grid[0]?.[1]).toEqual({ iso: "2026-12-01", day: 1, inMonth: true });
    expect(grid.flat().filter((d) => d.inMonth)).toHaveLength(31);
  });
});

describe("list display rules", () => {
  it("hides technical code columns unless asked", () => {
    expect(isListColumn({ key: "code" })).toBe(false);
    expect(isListColumn({ key: "code", showInList: true })).toBe(true);
    expect(isListColumn({ key: "name" })).toBe(true);
  });

  it("formats money-only timeline titles", () => {
    expect(timelineTitle("660000.00 UZS", "uz")).toBe("660\u00a0000 UZS");
    expect(timelineTitle("1250.5 USD", "en")).toBe("1,250.50 USD");
    expect(timelineTitle("Tender: 2026 USD", "en")).toBe("Tender: 2026 USD");
  });
});
