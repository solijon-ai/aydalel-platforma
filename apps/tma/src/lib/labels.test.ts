import { describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import { codeLabel, pickList } from "../i18n";
import { errorMessage, isChunkLoadError } from "./errors";
import { routeLink, routeLinkVia } from "./geo";
import {
  approvalFacts,
  avatarTone,
  bonusRows,
  humanizeCode,
  initials,
  memoryView,
  queueErrorKey,
  trimZeros,
} from "./labels";
import { formatDay, formatPeriod } from "./time";

describe("humanizeCode", () => {
  it("kodni o'qiladigan qiladi", () => {
    expect(humanizeCode("sales_head")).toBe("Sales head");
    expect(humanizeCode("kamaz")).toBe("Kamaz");
    expect(humanizeCode("")).toBe("");
    expect(humanizeCode(null)).toBe("");
  });
});

describe("codeLabel", () => {
  it("lug'atdagi kodni tarjima qiladi", () => {
    expect(codeLabel("uz", "role", "manager")).toBe("Menejer");
    expect(codeLabel("ru", "role", "warehouse")).toBe("Кладовщик");
    expect(codeLabel("en", "vehicle", "kamaz")).toBe("KamAZ");
    expect(codeLabel("uz", "contact.kind", "designer")).toBe("Dizayner");
  });

  it("noma'lum kod uchun o'qiladigan zaxira", () => {
    expect(codeLabel("uz", "role", "night_guard")).toBe("Night guard");
    expect(codeLabel("uz", "vehicle", null)).toBe("");
    // Obyekt prototipidagi nomlar kalit hisoblanmaydi.
    expect(codeLabel("uz", "role", "constructor")).toBe("Constructor");
  });
});

describe("queueErrorKey", () => {
  it("tarmoq va server xatolari", () => {
    expect(queueErrorKey("network")).toBe("error.network");
    expect(queueErrorKey("http.500")).toBe("visits.error.server");
    expect(queueErrorKey("http.503")).toBe("visits.error.server");
    expect(queueErrorKey("http.429")).toBe("visits.error.server");
    expect(queueErrorKey("error.not_found")).toBe("visits.error.server");
    expect(queueErrorKey("session.changed")).toBe("visits.error.session");
  });

  it("ruxsat va rad etilgan so'rov", () => {
    expect(queueErrorKey("http.403")).toBe("visits.error.denied");
    expect(queueErrorKey("permission.denied")).toBe("visits.error.denied");
    expect(queueErrorKey("validation.failed")).toBe("visits.error.rejected");
    expect(queueErrorKey("http.422")).toBe("visits.error.rejected");
  });

  it("xato yo'q", () => {
    expect(queueErrorKey(null)).toBeNull();
    expect(queueErrorKey("")).toBeNull();
  });
});

describe("bonusRows", () => {
  it("backend tafsilotlarini yorliqli qatorlarga aylantiradi", () => {
    const rows = bonusRows({
      base: "profit",
      percent: "5.00",
      fixed_period: false,
      contracts: 3,
      salary: "3000000.00",
    });
    expect(rows).toEqual([
      { key: "base", label: "kpi.bonus.base", kind: "base", value: "profit" },
      { key: "percent", label: "kpi.bonus.percent", kind: "percent", value: "5" },
      { key: "contracts", label: "kpi.bonus.contracts", kind: "count", value: 3 },
      { key: "salary", label: "kpi.bonus.salary", kind: "money", value: "3000000.00" },
    ]);
  });

  it("oklad davri belgisi faqat rost bo'lsa", () => {
    expect(bonusRows({ fixed_period: true })).toEqual([
      { key: "fixed_period", label: "kpi.bonus.fixed_period", kind: "flag" },
    ]);
  });

  it("bo'sh, ichma-ich va noma'lum qiymatlar", () => {
    expect(bonusRows(null)).toEqual([]);
    expect(bonusRows({ salary: null, nested: { a: 1 }, base: "revenue" })).toEqual([
      { key: "base", label: "kpi.bonus.base", kind: "base", value: "revenue" },
    ]);
    expect(bonusRows({ team_bonus: "120" })).toEqual([
      { key: "team_bonus", label: null, kind: "text", title: "Team bonus", value: "120" },
    ]);
  });

  it("trimZeros", () => {
    expect(trimZeros("7.50")).toBe("7.5");
    expect(trimZeros("10")).toBe("10");
    expect(trimZeros("5.00")).toBe("5");
  });
});

describe("memoryView", () => {
  it("retention xotirasini tuzadi", () => {
    const view = memoryView({
      last_order: {
        date: "2026-10-12",
        amount: "4500.00",
        currency: "USD",
        items: [{ description: "Ko'k saroy 3 sm", quantity: "300.000", unit: "m2" }, null],
      },
      usual_products: ["Ko'k saroy 3 sm", ""],
      payment_habit: "pays_in_full",
      object_stage: null,
    });
    expect(view).toEqual({
      lastOrder: {
        date: "2026-10-12",
        amount: "4500.00",
        currency: "USD",
        items: [{ description: "Ko'k saroy 3 sm", quantity: "300.000", unit: "m2" }],
      },
      usualProducts: ["Ko'k saroy 3 sm"],
      paymentHabit: "pays_in_full",
      objectStage: null,
    });
  });

  it("bo'sh xotira — null", () => {
    expect(memoryView(null)).toBeNull();
    expect(memoryView({})).toBeNull();
    expect(memoryView({ last_order: {}, usual_products: [] })).toBeNull();
  });
});

describe("formatPeriod / formatDay", () => {
  it("davrni oy va yil bilan ko'rsatadi", () => {
    expect(formatPeriod("2026-11", "uz")).toBe("Noyabr 2026");
    expect(formatPeriod("2026-11-01", "ru")).toBe("Ноябрь 2026");
    expect(formatPeriod("2026-01", "en")).toBe("January 2026");
  });

  it("tanilmagan qiymatni o'zgartirmaydi", () => {
    expect(formatPeriod("Q4", "uz")).toBe("Q4");
    expect(formatPeriod("2026-13", "uz")).toBe("2026-13");
    expect(formatPeriod(null, "uz")).toBe("");
  });

  it("kalendar sana", () => {
    const now = new Date(2026, 10, 26);
    expect(formatDay("2026-10-12", "uz", now)).toBe("12 okt");
    expect(formatDay("2026-10-12", "en", now)).toBe("Oct 12");
    expect(formatDay("2025-03-05", "ru", now)).toBe("5 мар 2025");
    expect(formatDay("", "uz", now)).toBe("");
  });
});

describe("errorMessage", () => {
  const fallback = "Xatolik";
  const network = "Internet yo'q";

  it("tarmoq xatosi — internet haqida", () => {
    expect(errorMessage(new ApiError(0, "network", ""), fallback, network)).toBe(network);
  });

  it("server tarjima qilgan xabar saqlanadi", () => {
    const e = new ApiError(409, "crm.duplicate_phone", "Bu raqam bor");
    expect(errorMessage(e, fallback, network)).toBe("Bu raqam bor");
  });

  it("tuzilmagan javob va noma'lum xato — umumiy matn", () => {
    expect(errorMessage(new ApiError(502, "http.502", "Bad Gateway"), fallback, network)).toBe(
      fallback,
    );
    expect(errorMessage(new ApiError(400, "x.y", ""), fallback, network)).toBe(fallback);
    expect(errorMessage(new Error("boom"), fallback, network)).toBe(fallback);
  });
});

describe("isChunkLoadError", () => {
  it("bo'lak yuklanmagan xatolarni taniydi (Chrome, Safari, Firefox)", () => {
    expect(
      isChunkLoadError(
        new TypeError("Failed to fetch dynamically imported module: /assets/Deals.js"),
      ),
    ).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new TypeError("error loading dynamically imported module"))).toBe(true);
  });

  it("oddiy render xatosi bo'lak xatosi emas", () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined"))).toBe(false);
    expect(isChunkLoadError("boom")).toBe(false);
  });
});

describe("approvalFacts", () => {
  it("chegirma so'rovi", () => {
    expect(
      approvalFacts({
        violations: [
          { kind: "discount", pct: "15.00", max: "10" },
          { kind: "below_price", item_id: "x" },
        ],
        gross: "1500.00",
        discount: "225.00",
        amount: "1275.00",
        currency: "USD",
      }),
    ).toEqual({
      amount: "1275.00",
      discount: "225.00",
      unpaid: null,
      currency: "USD",
      pct: "15",
      maxPct: "10",
      belowPrice: 1,
    });
  });

  it("qarz so'rovi va bo'sh payload", () => {
    expect(approvalFacts({ unpaid: "900.00", currency: "UZS" }).unpaid).toBe("900.00");
    expect(approvalFacts(null)).toEqual({
      amount: null,
      discount: null,
      unpaid: null,
      currency: null,
      pct: null,
      maxPct: null,
      belowPrice: 0,
    });
  });
});

describe("pickList", () => {
  it("joriy til, bo'lmasa zaxira til", () => {
    const responses = { uz: ["Bir", "Ikki"], ru: ["Раз"], en: [] };
    expect(pickList(responses, "ru")).toEqual(["Раз"]);
    expect(pickList(responses, "en")).toEqual(["Bir", "Ikki"]);
    expect(pickList({ tr: ["Bir", " "] }, "uz")).toEqual(["Bir"]);
    expect(pickList(null, "uz")).toEqual([]);
    expect(pickList({}, "uz")).toEqual([]);
  });
});

describe("routeLinkVia", () => {
  it("nuqtalarni berilgan tartibda, joriy joydan boshlab ulaydi", () => {
    expect(routeLinkVia([{ lat: 40.1, lng: 65.3 }])).toBe(routeLink(40.1, 65.3));
    expect(
      routeLinkVia([
        { lat: 40.1, lng: 65.3 },
        { lat: 40.2, lng: 65.4 },
      ]),
    ).toBe("https://yandex.uz/maps/?rtext=~40.1,65.3~40.2,65.4&rtt=auto");
  });
});

describe("initials", () => {
  it("takes up to two first letters", () => {
    expect(initials("Ali Valiyev")).toBe("AV");
    expect(initials("  dilnoza  ")).toBe("D");
    expect(initials("Mehmet Can Yilmaz")).toBe("MC");
    expect(initials(null)).toBe("");
  });
  it("gives the same avatar colour for the same name", () => {
    expect(avatarTone("Ali Valiyev")).toBe(avatarTone("Ali Valiyev"));
    expect(avatarTone("Ali Valiyev")).toBeGreaterThanOrEqual(0);
    expect(avatarTone("Ali Valiyev")).toBeLessThan(6);
  });
});
