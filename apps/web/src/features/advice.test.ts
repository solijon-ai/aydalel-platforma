import { describe, expect, it } from "vitest";
import { ADVICE_MESSAGES, ADVICE_UI } from "./adviceMessages";
import { adviceText, formatAdviceParams, type AdviceItem } from "./advice";

const translate = (group: string, value: string) => `${group}:${value}`;

describe("ekran tavsiyalari", () => {
  it("uchala tilda bir xil kodlar va qismlar", () => {
    const codes = Object.keys(ADVICE_MESSAGES.uz).sort();
    for (const lang of ["ru", "en"] as const) {
      expect(Object.keys(ADVICE_MESSAGES[lang]).sort()).toEqual(codes);
      for (const code of codes) {
        const parts = ADVICE_MESSAGES[lang][code]!;
        expect(parts.what && parts.why && parts.action).toBeTruthy();
        // Matndagi {param}lar uz bilan bir xil bo'lishi kerak.
        const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
        const uz = ADVICE_MESSAGES.uz[code]!;
        expect(names(parts.what)).toEqual(names(uz.what));
      }
      expect(Object.keys(ADVICE_UI[lang]).sort()).toEqual(Object.keys(ADVICE_UI.uz).sort());
    }
  });

  it("parametrlar: ulush %, pul, KPI ko'rsatkichi bo'yicha", () => {
    const item: AdviceItem = {
      code: "kpi_behind_leads",
      severity: "high",
      params: {
        name: "Ali",
        metric: "leads",
        fact: "3",
        plan: "10",
        forecast: "6",
        progress: "0.6000",
      },
    };
    const out = formatAdviceParams(item, "en", "USD", translate);
    expect(out.progress).toBe("60%");
    expect(out.metric).toBe("kpiMetric:leads");
    expect(out.plan).toBe("10");
    const money = formatAdviceParams(
      { code: "kpi_team_behind", severity: "medium", params: { gap: "600.00", plan: "1000" } },
      "en",
      "USD",
      translate,
    );
    expect(money.gap).toContain("600");
    expect(money.plan).toContain("1");
    expect(money.plan).not.toBe("1000");
  });

  it("matn: interpolatsiya va noma'lum kod", () => {
    const text = adviceText("ru", "funnel_slow_lead", { minutes: "30", limit: "5" });
    expect(text?.what).toContain("30");
    expect(adviceText("en", "unknown_code", {})).toBeNull();
  });
});
