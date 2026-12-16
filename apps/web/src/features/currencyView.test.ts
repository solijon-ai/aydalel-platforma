import { describe, expect, it } from "vitest";
import { conversionFactor, convertAmount, convertTrend, latestRates } from "./currencyView";

const rates = latestRates([
  { currency: "USD", rate: "12700.000000", day: "2026-11-27" },
  { currency: "USD", rate: "12750.000000", day: "2026-11-28", source: "manual" },
  { currency: "EUR", rate: "13179.810000", day: "2026-11-28", source: "cbu" },
]);

describe("display currency", () => {
  it("keeps the latest rate per currency", () => {
    expect(rates.get("USD")).toEqual({ rate: "12750.000000", day: "2026-11-28", source: "manual" });
  });

  it("converts USD to so'm exactly (no float drift)", () => {
    const f = conversionFactor("USD", "UZS", rates)!;
    expect(convertAmount("22620.00", f)).toBe("288405000.00");
  });

  it("converts through so'm between two foreign currencies", () => {
    const f = conversionFactor("USD", "EUR", rates)!;
    // 12750 / 13179.81 = 0.96738873…
    expect(convertAmount("100.00", f)).toBe("96.74");
  });

  it("returns null when a rate is missing and 1 for the same currency", () => {
    expect(conversionFactor("USD", "RUB", rates)).toBeNull();
    expect(conversionFactor("USD", "USD", rates)).toBe("1");
  });

  it("converts every money field of the trend and leaves the counts alone", () => {
    const point = {
      day: "2026-12-01",
      leads: 3,
      won: 1,
      revenue: "10.00",
      cash: "4.00",
      outflow: "2.00",
      profit: "5.00",
    };
    expect(convertTrend([point], "2")).toEqual([
      { ...point, revenue: "20.00", cash: "8.00", outflow: "4.00", profit: "10.00" },
    ]);
  });
});
