import { describe, expect, it } from "vitest";

import {
  buildPreorderPayload,
  clampParam,
  classifyFurnitureError,
  cmToMm,
  isoGeometry,
  mmToCm,
  parseCalcResult,
  parseCatalog,
  previewCounts,
  requestCalculation,
  submitPreorder,
  validatePreorder,
  type CalcRequest,
} from "@/lib/furniture";
import { getFurnitureDictionary } from "@/lib/i18n/furniture";
import { LOCALES } from "@/lib/i18n/locales";
import { sitemapEntries } from "@/lib/sitemapEntries";

const RANGE = { min: 800, max: 2000, default: 1200, step: 10 };

const CATALOG = {
  currency: "USD",
  payment_methods: ["cash", "uzum_nasiya", "bitcoin"],
  templates: [
    {
      code: "wardrobe_2door",
      kind: "wardrobe",
      calc_mode: "sheet",
      name: "Shkaf",
      description: "",
      params: {
        L: RANGE,
        H: { min: 1600, max: 2600, default: 2200, step: 10 },
        D: { min: 400, max: 650, default: 600, step: 10 },
      },
      styles: [{ code: "modern", name: "Zamonaviy" }],
    },
    { code: "sofa", kind: "sofa", calc_mode: "consult", name: "Divan", params: null, styles: [] },
    { code: "broken", kind: "table", calc_mode: "sheet", name: "X", params: { L: RANGE } },
  ],
};

const RESULT = {
  template: "wardrobe_2door",
  style: "modern",
  params: { L: 1200, H: 2200, D: 600 },
  currency: "USD",
  parts: [
    { code: "door", name: "Eshik", role: "door", count: 2, w: 597, h: 2116 },
    { code: "shelf", name: "Tokcha", role: "shelf", count: 3, w: 1168, h: 580 },
  ],
  parts_count: 11,
  materials: [{ code: "ldsp16", name: "LDSP", kind: "ldsp", sheets: 3, subtotal: "30.00" }],
  sheets_by_kind: { ldsp: 3, plywood: 1 },
  total: "35.00",
  price_complete: true,
  warnings: [{ code: "part_too_large", material: "ldsp16" }],
};

describe("mebel: API javoblarini tekshirish", () => {
  it("katalog: noma'lum to'lov usuli va buzilgan shablon tashlanadi", () => {
    const catalog = parseCatalog(CATALOG);
    expect(catalog?.paymentMethods).toEqual(["cash", "uzum_nasiya"]);
    expect(catalog?.templates.map((t) => t.code)).toEqual(["wardrobe_2door", "sofa"]);
    expect(catalog?.templates[1]?.params).toBeNull();
    expect(parseCatalog({})).toBeNull();
  });

  it("hisob natijasi: summalar satr, ogohlantirish kodlari", () => {
    const result = parseCalcResult(RESULT);
    expect(result?.total).toBe("35.00");
    expect(result?.sheetsByKind).toEqual({ ldsp: 3, plywood: 1 });
    expect(result?.warnings).toEqual(["part_too_large"]);
    expect(parseCalcResult({ ...RESULT, total: 35 })?.total).toBeNull();
    expect(parseCalcResult({ nope: true })).toBeNull();
  });
});

describe("mebel: o'lchamlar", () => {
  it("chegara va qadamga moslash", () => {
    expect(clampParam(1234, RANGE)).toBe(1230);
    expect(clampParam(1236, RANGE)).toBe(1240);
    expect(clampParam(50, RANGE)).toBe(800);
    expect(clampParam(99999, RANGE)).toBe(2000);
    expect(clampParam(Number.NaN, RANGE)).toBe(1200);
  });

  it("sm ↔ mm", () => {
    expect(mmToCm(1205)).toBe(120.5);
    expect(cmToMm(120.5)).toBe(1205);
    expect(cmToMm(mmToCm(2200))).toBe(2200);
  });

  it("ko'rinish: eshik va tokchalar natijadan, bo'lmasa taxmin", () => {
    const result = parseCalcResult(RESULT);
    expect(previewCounts("wardrobe", RESULT.params, result)).toEqual({ doors: 2, shelves: 3 });
    expect(previewCounts("kitchen", { L: 400, H: 800, D: 500 }, null).doors).toBe(1);
    expect(previewCounts("table", { L: 1200, H: 750, D: 700 }, null)).toEqual({
      doors: 0,
      shelves: 0,
    });
  });
});

describe("mebel: izometrik eskiz", () => {
  const inside = (pts: readonly (readonly [number, number])[], w: number, h: number) =>
    pts.every(([x, y]) => x >= 0 && x <= w && y >= 0 && y <= h);

  it("hamma nuqta ko'rinish maydonida, eshik chiziqlari soni to'g'ri", () => {
    const geo = isoGeometry("wardrobe", { L: 1200, H: 2200, D: 600 }, { doors: 3, shelves: 4 });
    for (const face of [geo.front, geo.side, geo.top]) {
      expect(face).toHaveLength(4);
      expect(inside(face, geo.width, geo.height)).toBe(true);
    }
    expect(geo.doorLines).toHaveLength(2);
    expect(geo.handles).toHaveLength(3);
    expect(geo.shelfLines).toHaveLength(4);
  });

  it("baland shkaf eskizi ensiz, past stol — keng", () => {
    const tall = isoGeometry("wardrobe", { L: 800, H: 2600, D: 400 }, { doors: 2 });
    const span = (pts: readonly (readonly [number, number])[], axis: 0 | 1) =>
      Math.max(...pts.map((p) => p[axis])) - Math.min(...pts.map((p) => p[axis]));
    const all = [...tall.front, ...tall.side, ...tall.top];
    expect(span(all, 1)).toBeGreaterThan(span(all, 0));
    const table = isoGeometry("table", { L: 2000, H: 750, D: 1000 }, { doors: 0 });
    expect(table.legs).toHaveLength(2);
    expect(table.doorLines).toHaveLength(0);
  });
});

describe("mebel: oldindan buyurtma", () => {
  const request: CalcRequest = {
    template: "wardrobe_2door",
    style: "modern",
    lang: "ru",
    L: 1200,
    H: 2200,
    D: 600,
  };

  it("tekshiruv: ism, telefon, rozilik", () => {
    expect(validatePreorder({ name: " ", phone: "12", payment: "cash", consent: false })).toEqual([
      "name_required",
      "phone_invalid",
      "consent_required",
    ]);
    expect(
      validatePreorder({ name: "Ali", phone: "90 123 45 67", payment: "cash", consent: true }),
    ).toEqual([]);
  });

  it("payload: telefon normallashtiriladi, bot tuzog'i doim bo'sh", () => {
    const payload = buildPreorderPayload(
      request,
      {
        name: "  Dilnoza  ",
        phone: "+998 (90) 555-44-33",
        city: "",
        message: " 2 ta kerak ",
        payment: "alif_nasiya",
        consent: true,
      },
      { attribution: { visitor_id: "v1" } as never, marketingConsent: false },
    );
    expect(payload).toMatchObject({
      template: "wardrobe_2door",
      name: "Dilnoza",
      phone: "+998905554433",
      city: null,
      message: "2 ta kerak",
      payment: "alif_nasiya",
      consent: { processing: true, marketing: false },
      website: "",
    });
  });

  it("xatolarni tasniflash", () => {
    expect(classifyFurnitureError(429, null)).toBe("rate_limited");
    expect(classifyFurnitureError(422, { error: { code: "furniture.param_range" } })).toBe("range");
    expect(classifyFurnitureError(422, { error: { code: "furniture.payment_unavailable" } })).toBe(
      "payment_unavailable",
    );
    expect(classifyFurnitureError(422, {})).toBe("invalid");
    expect(classifyFurnitureError(503, {})).toBe("network");
  });

  it("so'rovlar to'g'ri manzilga ketadi", async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(url);
      return new Response(
        JSON.stringify(url.endsWith("/calculate") ? RESULT : { reference: "abc123" }),
        { status: url.endsWith("/calculate") ? 200 : 201 },
      );
    }) as unknown as typeof fetch;
    const calc = await requestCalculation("https://api.test", "my co", request, { fetcher });
    expect(calc.ok && calc.result.total).toBe("35.00");
    const order = await submitPreorder(
      "https://api.test",
      "my co",
      buildPreorderPayload(
        request,
        { name: "A", phone: "901234567", payment: "cash", consent: true },
        { attribution: {} as never, marketingConsent: false },
      ),
      fetcher,
    );
    expect(order).toEqual({ ok: true, reference: "abc123" });
    expect(calls).toEqual([
      "https://api.test/api/v1/public/my%20co/furniture/calculate",
      "https://api.test/api/v1/public/my%20co/furniture/preorders",
    ]);
  });
});

describe("mebel: lug'at", () => {
  it("5 tilda bir xil kalitlar, bo'sh matn yo'q", () => {
    const shape = (value: unknown): unknown =>
      value && typeof value === "object"
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]))
        : typeof value;
    const reference = shape(getFurnitureDictionary("uz"));
    for (const lang of LOCALES) {
      const dict = getFurnitureDictionary(lang);
      expect(shape(dict)).toEqual(reference);
      const texts: string[] = [];
      const walk = (v: unknown) => {
        if (typeof v === "string") texts.push(v);
        else if (v && typeof v === "object") Object.values(v).forEach(walk);
      };
      walk(dict);
      expect(texts.every((t) => t.trim().length > 0)).toBe(true);
    }
  });
});

describe("mebel: sitemap", () => {
  it("/mebel faqat modul yoqilganda, hamma tilda hreflang bilan", () => {
    const without = sitemapEntries("https://x.test", new Map());
    expect(without.some((e) => e.url.endsWith("/mebel"))).toBe(false);
    const withFurniture = sitemapEntries("https://x.test", new Map(), [], { furniture: true });
    const pages = withFurniture.filter((e) => e.url.endsWith("/mebel"));
    expect(pages).toHaveLength(LOCALES.length);
    expect(pages[0]?.alternates?.languages?.["x-default"]).toBe("https://x.test/uz/mebel");
  });
});
