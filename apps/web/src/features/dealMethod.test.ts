import { describe, expect, it } from "vitest";
import { nextStepState } from "./dealMethod";

describe("nextStepState", () => {
  const now = Date.parse("2026-12-10T10:00:00Z");

  it("keyingi qadam yo'q yoki sanasiz — missing", () => {
    expect(nextStepState({ next_step: null, next_step_at: null }, now)).toBe("missing");
    expect(nextStepState({ next_step: "Qo'ng'iroq", next_step_at: null }, now)).toBe("missing");
  });

  it("muddati o'tgan — overdue, kelajakda — ok", () => {
    expect(
      nextStepState({ next_step: "Qo'ng'iroq", next_step_at: "2026-12-09T10:00:00Z" }, now),
    ).toBe("overdue");
    expect(nextStepState({ next_step: "Smeta", next_step_at: "2026-12-11T10:00:00Z" }, now)).toBe(
      "ok",
    );
  });
});
