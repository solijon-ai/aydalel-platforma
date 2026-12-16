import { describe, expect, it } from "vitest";
import type { SourceRow } from "@/api/types";
import { channelSlices } from "./directorChannels";

const row = (id: string | null, leads: number, revenue = "0.00", spend = "0.00"): SourceRow => ({
  source_id: id,
  name: id ?? "—",
  channel: id ? "site" : "unknown",
  code: "",
  leads,
  won: 0,
  lost: 0,
  conversion: null,
  revenue,
  avg_deal: null,
  spend,
  cpl: null,
  quantity: "0",
});
const labels = { unknown: "Noma'lum", other: "Boshqa" };

describe("channelSlices", () => {
  it("keeps the five biggest sources and folds the rest into one slice", () => {
    const rows = [7, 6, 5, 4, 3, 2, 1].map((n) => row(`s${n}`, n, `${n}.10`));
    const slices = channelSlices(rows, labels);
    expect(slices.map((s) => s.name)).toEqual(["s7", "s6", "s5", "s4", "s3", "Boshqa"]);
    expect(slices[5]).toMatchObject({ leads: 3 });
    expect(Number(slices[5]!.revenue)).toBe(3.2);
    expect(new Set(slices.map((s) => s.color)).size).toBe(6);
  });

  it("puts unattributed leads last in grey and skips empty sources", () => {
    const slices = channelSlices([row(null, 9), row("site", 1), row("empty", 0)], labels);
    expect(slices.map((s) => s.name)).toEqual(["site", "Noma'lum"]);
    expect(slices[1]!.color).toContain("neutral");
  });
});
