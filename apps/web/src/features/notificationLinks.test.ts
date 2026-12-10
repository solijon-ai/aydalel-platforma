import { describe, expect, it } from "vitest";
import { notificationHref, splitNotification } from "./notificationLinks";

describe("notificationHref", () => {
  it("keeps panel pages and maps Mini App-only details", () => {
    expect(notificationHref("/tenders/abc", "tender.new")).toBe("/tenders/abc");
    expect(notificationHref("/inbox/c1", "inbox.sla_1")).toBe("/inbox?conversation=c1");
    expect(notificationHref("/approvals/a1", "approval.requested")).toBe("/approvals");
    expect(notificationHref("/tasks/t1", "task.assigned")).toBe("/tasks");
    expect(notificationHref("/settings/integrations/i1", "integration.failed")).toBe(
      "/settings/integrations",
    );
  });

  it("falls back to the section by kind and rejects foreign links", () => {
    expect(notificationHref(null, "tender.new")).toBe("/tenders");
    expect(notificationHref(null, "report.daily")).toBe("/dashboard");
    expect(notificationHref("//evil.example", "unknown")).toBeNull();
    expect(notificationHref(null, "something")).toBeNull();
  });
});

describe("splitNotification", () => {
  it("uses the first line as the title", () => {
    expect(
      splitNotification("🏗 Yangi tender (7/10): Plitka\nSumma: 660 000 UZS\nHudud: Navoiy"),
    ).toEqual({
      title: "🏗 Yangi tender (7/10): Plitka",
      body: "Summa: 660 000 UZS · Hudud: Navoiy",
    });
    expect(splitNotification("Sizga yangi vazifa: X")).toEqual({
      title: "Sizga yangi vazifa: X",
      body: "",
    });
  });
});
