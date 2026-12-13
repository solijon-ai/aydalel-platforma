import { describe, expect, it } from "vitest";
import type { Contact, Conversation, Deal, KpiMe } from "../api/types";
import { buildAgenda, elapsed, planPace } from "./agenda";

const NOW = new Date("2026-12-13T10:00:00Z").getTime();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

const deal = (id: string, extra: Partial<Deal>): Deal =>
  ({ id, created_at: ago(600), title: id, ...extra }) as Deal;
const conv = (id: string, extra: Partial<Conversation>): Conversation =>
  ({ id, created_at: ago(600), status: "open", ...extra }) as Conversation;

describe("buildAgenda", () => {
  it("puts waiting clients first, oldest first, and sorts deals into the right buckets", () => {
    const agenda = buildAgenda({
      now: NOW,
      conversations: [
        conv("c-new", { awaiting_since: ago(3) }),
        conv("c-old", { awaiting_since: ago(40), deal_id: "d-waiting" }),
        conv("c-answered", { awaiting_since: null }),
        conv("c-closed", { awaiting_since: ago(90), status: "closed" }),
      ],
      deals: [
        deal("d-lead", { first_contact_at: null, created_at: ago(20) }),
        deal("d-waiting", { first_contact_at: null }),
        deal("d-nostep", { first_contact_at: ago(100), next_step_at: null }),
        deal("d-late", { first_contact_at: ago(100), next_step_at: ago(60) }),
        deal("d-future", { first_contact_at: ago(100), next_step_at: ago(-600) }),
      ],
      atRisk: [{ id: "k1", created_at: ago(1), last_purchase_at: ago(90_000) } as Contact],
    });
    expect(agenda.urgent.map((i) => i.key)).toEqual(["c:c-old", "c:c-new", "n:d-lead"]);
    expect(agenda.urgent[0]!.to).toBe("/inbox/c-old");
    expect(agenda.lateSteps.map((i) => i.key)).toEqual(["l:d-late"]);
    expect(agenda.noStep.map((i) => i.key)).toEqual(["s:d-nostep"]);
    expect(agenda.atRisk.map((i) => i.to)).toEqual(["/contacts/k1"]);
  });
});

describe("elapsed", () => {
  it("picks the most readable unit", () => {
    expect(elapsed(ago(0), NOW)).toEqual({ n: 1, unit: "min" });
    expect(elapsed(ago(45), NOW)).toEqual({ n: 45, unit: "min" });
    expect(elapsed(ago(185), NOW)).toEqual({ n: 3, unit: "hour" });
    expect(elapsed(ago(60 * 50), NOW)).toEqual({ n: 2, unit: "day" });
    expect(elapsed(null, NOW)).toBeNull();
  });
});

describe("planPace", () => {
  const kpi = (plan: unknown, fact: unknown): KpiMe =>
    ({
      period: "2026-12",
      plan: { revenue: plan },
      fact: { revenue: fact },
      forecast: { revenue: "30000" },
      progress: {},
      rank: 1,
      bonus: { amount: "0", currency: "USD", details: {} },
    }) as unknown as KpiMe;

  it("shows what is left and how much is needed per day (today included)", () => {
    const pace = planPace(kpi("50000.00", "20000.00"), new Date(2026, 11, 13))!;
    expect(pace.percent).toBe(40);
    expect(pace.remaining).toBe(30000);
    expect(pace.daysLeft).toBe(19);
    expect(pace.perDay).toBe(1579);
    expect(pace.done).toBe(false);
    expect(pace.forecast).toBe(30000);
  });

  it("marks the plan done and returns null when no plan is set", () => {
    expect(planPace(kpi("1000", "1500"), new Date(2026, 11, 31))!.done).toBe(true);
    expect(planPace(kpi("1000", "0"), new Date(2026, 11, 1))!.forecast).toBeNull();
    expect(planPace(kpi(null, "10"), new Date(2026, 11, 1))).toBeNull();
    expect(planPace(kpi("0", "10"), new Date(2026, 11, 1))).toBeNull();
  });
});
