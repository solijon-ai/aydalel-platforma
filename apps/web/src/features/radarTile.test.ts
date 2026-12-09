import { describe, expect, it } from "vitest";
import type { OutOf } from "@/api/types";
import { daysUntil, pickEvents, pickTenders } from "./radarTile";

const tender = (id: string, score: number | null, deadline: string | null) =>
  ({ id, score, deadline_at: deadline }) as unknown as OutOf<"tenders">;
const event = (id: string, starts: string, status = "planned") =>
  ({ id, starts_on: starts, status }) as unknown as OutOf<"events">;

describe("director radar tile", () => {
  it("counts whole days from today for dates and timestamps", () => {
    expect(daysUntil("2026-12-09", "2026-12-09")).toBe(0);
    expect(daysUntil("2027-01-26", "2026-12-09")).toBe(48);
    expect(daysUntil("2026-12-12T18:00:00Z", "2026-12-09")).toBe(3);
  });

  it("shows best-scored tenders first, nearest deadline breaks ties", () => {
    const picked = pickTenders(
      [
        tender("a", 4, "2026-12-20T00:00:00Z"),
        tender("b", 8, "2026-12-30T00:00:00Z"),
        tender("c", 8, "2026-12-15T00:00:00Z"),
        tender("d", null, null),
      ],
      3,
    );
    expect(picked.map((t) => t.id)).toEqual(["c", "b", "a"]);
  });

  it("lists upcoming exhibitions by date, skipping finished or declined ones", () => {
    const picked = pickEvents([
      event("marmomac", "2027-09-28"),
      event("poznan", "2027-01-26"),
      event("old", "2027-01-01", "done"),
      event("no", "2027-02-01", "skipped"),
    ]);
    expect(picked.map((e) => e.id)).toEqual(["poznan", "marmomac"]);
  });
});
