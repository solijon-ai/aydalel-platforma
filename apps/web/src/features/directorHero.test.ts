import { describe, expect, it } from "vitest";
import type { TrendPoint } from "@/api/types";
import { firstWithData } from "./directorHero";

const point = (over: Partial<TrendPoint>): TrendPoint => ({
  day: "2026-12-01",
  leads: 0,
  won: 0,
  revenue: "0.00",
  cash: "0.00",
  outflow: "0.00",
  ...over,
});

describe("firstWithData", () => {
  const keys = ["revenue", "cash", "leads"] as const;

  it("sotuv yo'q bo'lsa — ma'lumoti bor keyingi ko'rsatkich", () => {
    expect(firstWithData(keys, [point({}), point({ leads: 2 })])).toBe("leads");
    expect(firstWithData(keys, [point({ cash: "5.00", leads: 2 })])).toBe("cash");
  });

  it("hech narsa bo'lmasa — birinchisi", () => {
    expect(firstWithData(keys, [point({})])).toBe("revenue");
    expect(firstWithData(keys, [])).toBe("revenue");
  });
});
