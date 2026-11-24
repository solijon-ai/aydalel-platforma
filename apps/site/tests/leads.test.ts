import { describe, expect, it, vi } from "vitest";

import { toAttribution } from "@/lib/attribution";
import {
  buildLeadPayload,
  classifyLeadError,
  normalizeCountry,
  normalizeEmail,
  normalizePhone,
  submitLead,
  validateLead,
} from "@/lib/leads";

const attribution = toAttribution({
  v: 1,
  visitor_id: "visitor_123456",
  touch: { utm_source: "instagram", source_code: "qr1" },
});

const base = {
  kind: "price_request" as const,
  lang: "ru" as const,
  attribution,
  marketingConsent: false,
};

describe("buildLeadPayload", () => {
  it("API LeadIn sxemasiga mos to'liq payload", () => {
    const payload = buildLeadPayload(
      {
        name: "  Ali   Valiyev ",
        phone: "+998 (90) 123-45-67",
        email: " Ali@Example.COM ",
        company: "",
        country: "tr",
        city: " Navoiy ",
        message: "  300 m² kerak  ",
        quantity: " 300 ",
      },
      { ...base, productSkus: ["SKU-1", " SKU-1 ", "", "SKU-2"], marketingConsent: true },
    );
    expect(payload).toEqual({
      kind: "price_request",
      name: "Ali Valiyev",
      phone: "+998 (90) 123-45-67",
      email: "ali@example.com",
      company: null,
      country: "TR",
      city: "Navoiy",
      message: "300 m² kerak",
      product_skus: ["SKU-1", "SKU-2"],
      quantity: "300",
      lang: "ru",
      attribution,
      consent: { marketing: true, processing: true },
      website: "",
    });
  });

  it("bot tuzog'i doim bo'sh yuboriladi", () => {
    const payload = buildLeadPayload({ name: "x", phone: "901234567", website: "spam" }, base);
    expect(payload.website).toBe("");
  });

  it("tizim matni (kalkulyator) izohga qo'shiladi", () => {
    const payload = buildLeadPayload(
      { name: "A", phone: "901234567", message: "salom" },
      { ...base, kind: "calculator", extraMessage: "Kalkulyator: 100 m², 3 sm" },
    );
    expect(payload.message).toBe("salom\n\nKalkulyator: 100 m², 3 sm");
    const onlySystem = buildLeadPayload(
      { name: "A", phone: "901234567" },
      { ...base, kind: "calculator", extraMessage: "Kalkulyator: 1 m²" },
    );
    expect(onlySystem.message).toBe("Kalkulyator: 1 m²");
  });

  it("chegaralar: 20 ta SKU, 4000 belgi", () => {
    const payload = buildLeadPayload(
      { name: "A", phone: "901234567", message: "x".repeat(5000) },
      { ...base, productSkus: Array.from({ length: 30 }, (_, i) => `S${i}`), extraMessage: "y" },
    );
    expect(payload.product_skus).toHaveLength(20);
    expect(payload.message!.length).toBeLessThanOrEqual(4000);
  });
});

describe("normalizatsiya", () => {
  it("telefon", () => {
    expect(normalizePhone("+998 90 123 45 67")).toBe("+998 90 123 45 67");
    expect(normalizePhone("90-12a3")).toBeNull();
    expect(normalizePhone("tel: 901234567")).toBe("901234567");
    expect(normalizePhone("")).toBeNull();
  });
  it("email", () => {
    expect(normalizeEmail("a@b.co")).toBe("a@b.co");
    expect(normalizeEmail("not-an-email")).toBeNull();
  });
  it("davlat kodi (ISO2, katta harf)", () => {
    expect(normalizeCountry("de")).toBe("DE");
    expect(normalizeCountry("D1")).toBeNull();
    expect(normalizeCountry("")).toBeNull();
  });
});

describe("validateLead / classifyLeadError", () => {
  it("ism va telefon yoki email shart", () => {
    expect(validateLead(buildLeadPayload({ name: "", phone: "901234567" }, base))).toBe(
      "name_required",
    );
    expect(validateLead(buildLeadPayload({ name: "A" }, base))).toBe("contact_required");
    expect(validateLead(buildLeadPayload({ name: "A", email: "a@b.uz" }, base))).toBeNull();
  });
  it("API xatolari", () => {
    expect(classifyLeadError(429, null)).toBe("rate_limited");
    expect(
      classifyLeadError(422, {
        error: { code: "site.contact_required", message: "", details: {} },
      }),
    ).toBe("contact_required");
    expect(classifyLeadError(422, { error: { code: "error.validation" } })).toBe("invalid");
    expect(classifyLeadError(500, null)).toBe("network");
  });
});

describe("submitLead", () => {
  const good = buildLeadPayload({ name: "A", phone: "901234567" }, base);

  it("201 → reference", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, reference: "a1b2c3d4" }), { status: 201 }),
    );
    const result = await submitLead("http://api", "aydalel-demo", good, fetcher);
    expect(result).toEqual({ ok: true, reference: "a1b2c3d4" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://api/api/v1/public/aydalel-demo/leads");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(good);
  });

  it("429 va tarmoq xatosi", async () => {
    const limited = vi.fn(async () => new Response("{}", { status: 429 }));
    expect(await submitLead("http://api", "s", good, limited)).toEqual({
      ok: false,
      error: "rate_limited",
    });
    const broken = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await submitLead("http://api", "s", good, broken)).toEqual({
      ok: false,
      error: "network",
    });
  });

  it("lokal tekshiruvdan o'tmasa so'rov yuborilmaydi", async () => {
    const fetcher = vi.fn();
    const result = await submitLead(
      "http://api",
      "s",
      buildLeadPayload({ name: "A" }, base),
      fetcher,
    );
    expect(result).toEqual({ ok: false, error: "contact_required" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
