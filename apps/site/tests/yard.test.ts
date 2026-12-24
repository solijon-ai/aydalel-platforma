import { describe, expect, it, vi } from "vitest";

import { toAttribution } from "@/lib/attribution";
import { LOCALES } from "@/lib/i18n/locales";
import { getYardDictionary } from "@/lib/i18n/yard";
import { sitemapEntries } from "@/lib/sitemapEntries";
import {
  EMPTY_DRAFT,
  buildSubmitPayload,
  classifyYardError,
  countInput,
  decimalInput,
  displayCurrency,
  hasSize,
  parseYardConfig,
  parseYardEstimate,
  requestEstimate,
  submitYard,
  telegramLaunch,
  validateContact,
  zonePayload,
} from "@/lib/yard";

const CONFIG = {
  zones: [
    {
      code: "path",
      kind: "area",
      name: "Hovli yo'lagi",
      products: [
        {
          sku: "KS-3",
          name: "Ko'k saroy",
          unit: "m²",
          category: "granite",
          thickness_cm: "3",
          photo: null,
          attributes: ["3 sm", 5],
          price_from: { USD: "32.00", bad: "x", UZS: 1 },
        },
        { name: "sku yo'q" },
      ],
    },
    { code: "stairs", kind: "steps", name: "Zinapoya", products: [] },
    { code: "pool", kind: "volume", name: "Noma'lum tur" },
  ],
  waste_pct: "5",
  measure_visit: false,
};

describe("parseYardConfig", () => {
  it("keeps valid zones and products, drops junk", () => {
    const config = parseYardConfig(CONFIG);
    expect(config?.zones.map((z) => z.code)).toEqual(["path", "stairs"]);
    const product = config?.zones[0]?.products[0];
    expect(product).toMatchObject({ sku: "KS-3", thicknessCm: "3", priceFrom: { USD: "32.00" } });
    expect(product?.attributes).toEqual(["3 sm"]);
    expect(config?.zones[0]?.products).toHaveLength(1);
    expect(config?.wastePct).toBe("5");
    expect(config?.measureVisit).toBe(false);
  });

  it("returns null without zones", () => {
    expect(parseYardConfig({ zones: [] })).toBeNull();
    expect(parseYardConfig(null)).toBeNull();
    expect(parseYardConfig({ zones: [{ code: "x", kind: "nope" }] })).toBeNull();
  });
});

describe("parseYardEstimate", () => {
  it("maps API fields", () => {
    const estimate = parseYardEstimate({
      zones: [
        {
          code: "path",
          name: "Yo'lak",
          sku: "KS-3",
          product: "Ko'k saroy",
          area_m2: "48.00",
          quantity: "48.00",
          unit: "m²",
          unit_price: { USD: "32.00" },
          total: { USD: "1536.00" },
          weight_kg: "3888.00",
        },
      ],
      totals: { USD: "1536.00" },
      price_partial: false,
      weight_kg: "3888.00",
      weight_partial: true,
      pallets: 3,
      vehicle: "isuzu",
      vehicles_needed: 1,
      waste_pct: "0",
    });
    expect(estimate?.zones[0]).toMatchObject({ areaM2: "48.00", total: { USD: "1536.00" } });
    expect(estimate).toMatchObject({ pallets: 3, vehicle: "isuzu", weightPartial: true });
    expect(parseYardEstimate({})).toBeNull();
  });
});

describe("size input", () => {
  it("accepts comma decimals and rejects junk without floats", () => {
    expect(decimalInput("12,5", 100)).toBe("12.5");
    expect(decimalInput(" 8 ", 100)).toBe("8");
    expect(decimalInput("0", 100)).toBeNull();
    expect(decimalInput("-3", 100)).toBeNull();
    expect(decimalInput("1e3", 10_000)).toBeNull();
    expect(decimalInput("101", 100)).toBeNull();
    expect(decimalInput("1.2345", 100)).toBeNull();
    expect(countInput("12")).toBe(12);
    expect(countInput("0")).toBeNull();
    expect(countInput("1001")).toBeNull();
    expect(countInput("2.5")).toBeNull();
  });

  it("builds zone payloads by kind and reports missing sizes", () => {
    const dims = zonePayload("path", "area", {
      ...EMPTY_DRAFT,
      sku: "KS-3",
      length: "8",
      width: "6",
    });
    expect(dims).toEqual({ code: "path", sku: "KS-3", length_m: "8", width_m: "6" });
    expect(hasSize("area", dims)).toBe(true);
    const half = zonePayload("path", "area", { ...EMPTY_DRAFT, length: "8" });
    expect(half).toEqual({ code: "path" });
    expect(hasSize("area", half)).toBe(false);
    const m2 = zonePayload("path", "area", {
      ...EMPTY_DRAFT,
      areaMode: "m2",
      area: "48,5",
      length: "9",
    });
    expect(m2).toEqual({ code: "path", area_m2: "48.5" });
    const border = zonePayload("border", "length", { ...EMPTY_DRAFT, length: "25", width: "3" });
    expect(border).toEqual({ code: "border", length_m: "25" });
    const steps = zonePayload("stairs", "steps", {
      ...EMPTY_DRAFT,
      count: "10",
      width: "1,2",
      depth: "9",
    });
    expect(steps).toEqual({ code: "stairs", count: 10, width_m: "1.2" });
    expect(hasSize("steps", steps)).toBe(true);
    expect(hasSize("steps", { code: "stairs", count: 10 })).toBe(false);
  });

  it("picks the display currency", () => {
    expect(displayCurrency({ UZS: "1", USD: "2" })).toBe("USD");
    expect(displayCurrency({ EUR: "3" })).toBe("EUR");
    expect(displayCurrency({})).toBeNull();
  });
});

describe("telegramLaunch", () => {
  const ch = "0193f0a2-7b1c-7d4e-9f00-123456789abc";
  it("reads signed initData from the hash and the channel from the query", () => {
    const initData = "query_id=AA&user=%7B%22id%22%3A1%7D&auth_date=1&hash=abc";
    const hash = `#tgWebAppData=${encodeURIComponent(initData)}&tgWebAppVersion=8.0`;
    expect(telegramLaunch(`?ch=${ch}&utm_source=telegram`, hash)).toEqual({
      initData,
      channelId: ch,
    });
  });

  it("ignores ordinary visits and bad channel ids", () => {
    expect(telegramLaunch("", "")).toBeNull();
    expect(telegramLaunch(`?ch=${ch}`, "")).toBeNull();
    expect(telegramLaunch("?ch=../../x", "#tgWebAppData=a")).toBeNull();
  });
});

describe("contact and payload", () => {
  const values = {
    name: "  Jasur   Aka ",
    phone: "+998 90 765 43 21",
    city: " Navoiy ",
    message: "",
    measureVisit: true,
    consent: true,
  };

  it("validates required fields", () => {
    expect(validateContact(values)).toEqual([]);
    expect(validateContact({ ...values, name: " ", phone: "12", consent: false })).toEqual([
      "name_required",
      "phone_invalid",
      "consent_required",
    ]);
  });

  it("builds the submit payload with telegram data and an empty honeypot", () => {
    const payload = buildSubmitPayload("ru", [{ code: "path", area_m2: "10" }], values, {
      attribution: { ...toAttribution(null), utm_source: "telegram" },
      marketingConsent: false,
      telegram: { initData: "signed", channelId: "c1" },
    });
    expect(payload).toMatchObject({
      lang: "ru",
      name: "Jasur Aka",
      phone: "+998907654321",
      city: "Navoiy",
      message: null,
      measure_visit: true,
      consent: { processing: true, marketing: false },
      telegram: { init_data: "signed", channel_id: "c1" },
      website: "",
    });
    const site = buildSubmitPayload("uz", [], values, {
      attribution: toAttribution(null),
      marketingConsent: true,
      telegram: null,
    });
    expect(site.telegram).toBeNull();
  });
});

describe("requests", () => {
  it("classifies API errors", () => {
    const body = (code: string) => ({ error: { code } });
    expect(classifyYardError(429, null)).toBe("rate_limited");
    expect(classifyYardError(422, body("yard.size_required"))).toBe("size_required");
    expect(classifyYardError(422, body("yard.consent_required"))).toBe("consent_required");
    expect(classifyYardError(422, body("validation.phone"))).toBe("phone_invalid");
    expect(classifyYardError(422, body("yard.unknown_product"))).toBe("invalid");
    expect(classifyYardError(500, null)).toBe("network");
  });

  it("posts the estimate without cookies and parses the answer", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify({ zones: [], totals: { USD: "10.00" } }), { status: 200 }),
    );
    const result = await requestEstimate("https://api.test", "ay dalel", "uz", [{ code: "path" }], {
      fetcher,
    });
    expect(result).toMatchObject({ ok: true, estimate: { totals: { USD: "10.00" } } });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.test/api/v1/public/ay%20dalel/yard/estimate");
    expect(init.credentials).toBe("omit");
    expect(JSON.parse(String(init.body))).toEqual({ lang: "uz", zones: [{ code: "path" }] });
  });

  it("submits and reports PDF delivery or the error", async () => {
    const ok = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, reference: "abc123", pdf_sent: true }), {
          status: 201,
        }),
    );
    const payload = buildSubmitPayload(
      "uz",
      [],
      {
        name: "A",
        phone: "901234567",
        city: "",
        message: "",
        measureVisit: false,
        consent: true,
      },
      { attribution: toAttribution(null), marketingConsent: false, telegram: null },
    );
    expect(await submitYard("https://api.test", "aydalel", payload, ok)).toEqual({
      ok: true,
      reference: "abc123",
      pdfSent: true,
    });
    const limited = vi.fn(async () => new Response("{}", { status: 429 }));
    expect(await submitYard("https://api.test", "aydalel", payload, limited)).toEqual({
      ok: false,
      error: "rate_limited",
    });
    const offline = vi.fn(async () => {
      throw new TypeError("offline");
    });
    expect(await submitYard("https://api.test", "aydalel", payload, offline)).toEqual({
      ok: false,
      error: "network",
    });
  });
});

describe("dictionary and sitemap", () => {
  it("has every key in all five languages", () => {
    const shape = (value: unknown): unknown =>
      value && typeof value === "object"
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]))
        : typeof value;
    const reference = shape(getYardDictionary("uz"));
    for (const lang of LOCALES) {
      expect(shape(getYardDictionary(lang))).toEqual(reference);
      const t = getYardDictionary(lang);
      expect(t.zones.next).toContain("{count}");
      expect(t.done.reference).toContain("{ref}");
    }
  });

  it("lists /hovli only when the yard planner is enabled", () => {
    const without = sitemapEntries("https://x.test", new Map());
    expect(without.some((e) => e.url.endsWith("/hovli"))).toBe(false);
    const withYard = sitemapEntries("https://x.test", new Map(), [], { yard: true });
    expect(withYard.filter((e) => e.url.endsWith("/hovli"))).toHaveLength(LOCALES.length);
  });
});
