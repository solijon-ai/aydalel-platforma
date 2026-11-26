import { describe, expect, it, vi } from "vitest";

import { toAttribution } from "@/lib/attribution";
import {
  buildLeadPayload,
  classifyLeadError,
  firstInvalidField,
  normalizeCountry,
  normalizeEmail,
  normalizePhone,
  submitLead,
  validateLead,
  validateLeadForm,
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
  processingConsent: true,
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
      phone: "+998901234567",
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
    const payload = buildLeadPayload({ name: "x", phone: "+998901234567", website: "spam" }, base);
    expect(payload.website).toBe("");
  });

  it("rozilik: `processing` faqat belgi qo'yilganda true", () => {
    const values = { name: "A", phone: "+998901234567" };
    expect(buildLeadPayload(values, base).consent).toEqual({ marketing: false, processing: true });
    expect(buildLeadPayload(values, { ...base, processingConsent: false }).consent).toEqual({
      marketing: false,
      processing: false,
    });
  });

  it("tizim matni (kalkulyator) izohga qo'shiladi", () => {
    const payload = buildLeadPayload(
      { name: "A", phone: "+998901234567", message: "salom" },
      { ...base, kind: "calculator", extraMessage: "Kalkulyator: 100 m², 3 sm" },
    );
    expect(payload.message).toBe("salom\n\nKalkulyator: 100 m², 3 sm");
    const onlySystem = buildLeadPayload(
      { name: "A", phone: "+998901234567" },
      { ...base, kind: "calculator", extraMessage: "Kalkulyator: 1 m²" },
    );
    expect(onlySystem.message).toBe("Kalkulyator: 1 m²");
  });

  it("chegaralar: 20 ta SKU, 4000 belgi", () => {
    const payload = buildLeadPayload(
      { name: "A", phone: "+998901234567", message: "x".repeat(5000) },
      { ...base, productSkus: Array.from({ length: 30 }, (_, i) => `S${i}`), extraMessage: "y" },
    );
    expect(payload.product_skus).toHaveLength(20);
    expect(payload.message!.length).toBeLessThanOrEqual(4000);
  });
});

describe("normalizatsiya", () => {
  it("telefon: `+` yoki to'liq xalqaro raqam → E.164", () => {
    expect(normalizePhone("+998 90 123 45 67")).toBe("+998901234567");
    expect(normalizePhone(" +998 (90) 123-45-67 ")).toBe("+998901234567");
    expect(normalizePhone("(+90) 532 123 45 67")).toBe("+905321234567");
    expect(normalizePhone("00 49 151 1234 5678")).toBe("+4915112345678");
    expect(normalizePhone("+1 415 555 2671")).toBe("+14155552671");
    // `+` siz, lekin mamlakat kodi bilan to'liq yozilgan
    expect(normalizePhone("998901234567")).toBe("+998901234567");
    expect(normalizePhone("8613812345678")).toBe("+8613812345678");
    expect(normalizePhone("7 903 123-45-67")).toBe("+79031234567");
  });
  it("telefon: mamlakat kodi taxmin qilinmaydi — qisqa yoki ikki ma'noli raqam rad etiladi", () => {
    // Mahalliy 9 xonali raqam qabul qilinadi — mamlakat kodini server qo'shadi
    expect(normalizePhone("90 123 45 67")).toBe("901234567");
    expect(normalizePhone("901234567")).toBe("901234567");
    expect(normalizePhone("12345")).toBeNull(); // juda qisqa
    expect(normalizePhone("0532 123 45 67")).toBeNull(); // mahalliy, 0 bilan
    expect(normalizePhone("8 903 123 45 67")).toBeNull(); // "8" — mamlakat kodi emas
    expect(normalizePhone("13812345678")).toBeNull(); // AQSh (+1) yoki Xitoy mahalliy raqami
    expect(normalizePhone("+0 123 456 78")).toBeNull();
    expect(normalizePhone("+12345")).toBeNull(); // juda qisqa
    expect(normalizePhone("+1234567890123456")).toBeNull(); // 15 raqamdan uzun
    expect(normalizePhone("90-12a3")).toBeNull();
    expect(normalizePhone("tel: +998901234567")).toBeNull(); // harf aralashgan
    expect(normalizePhone("998 90 +123 45 67")).toBeNull();
    expect(normalizePhone("++998901234567")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });
  it("email", () => {
    expect(normalizeEmail("a@b.co")).toBe("a@b.co");
    expect(normalizeEmail("not-an-email")).toBeNull();
  });
  it("davlat kodi (ISO 3166-1 alpha-2, katta harf)", () => {
    expect(normalizeCountry("de")).toBe("DE");
    expect(normalizeCountry(" tr ")).toBe("TR");
    expect(normalizeCountry("D1")).toBeNull();
    expect(normalizeCountry("")).toBeNull();
    // Erkin matn kesib olinmaydi: "Germany" → "GE" (Gruziya) bo'lib qolmaydi
    expect(normalizeCountry("Germany")).toBeNull();
    expect(normalizeCountry("Ge")).toBe("GE");
    // Ikki harf, lekin bunday davlat yo'q
    expect(normalizeCountry("XX")).toBeNull();
  });
});

describe("validateLeadForm (maydon xatolari)", () => {
  const ok = { processingConsent: true };

  it("to'g'ri forma — xato yo'q", () => {
    expect(validateLeadForm({ name: "Ali", phone: "+998 90 123 45 67" }, ok)).toEqual({});
    expect(validateLeadForm({ name: "Ali", email: "ali@example.com" }, ok)).toEqual({});
    expect(firstInvalidField({})).toBeNull();
  });

  it("ism shart; telefon yoki email — kamida bittasi", () => {
    expect(validateLeadForm({ name: "  ", phone: "+998901234567" }, ok)).toEqual({
      name: "name_required",
    });
    expect(validateLeadForm({ name: "Ali", phone: " ", email: "" }, ok)).toEqual({
      phone: "contact_required",
    });
  });

  it("noto'g'ri telefon yoki email jim tashlab yuborilmaydi — o'z maydonida xato", () => {
    // Email to'g'ri bo'lsa ham yozilgan telefon noto'g'ri bo'lsa — xato (jim `null` emas)
    expect(
      validateLeadForm({ name: "Ali", phone: "90 123", email: "ali@example.com" }, ok),
    ).toEqual({ phone: "phone_invalid" });
    expect(validateLeadForm({ name: "Ali", phone: "12345" }, ok)).toEqual({
      phone: "phone_invalid",
    });
    expect(
      validateLeadForm({ name: "Ali", phone: "+998901234567", email: "ali@example" }, ok),
    ).toEqual({ email: "email_invalid" });
    expect(validateLeadForm({ name: "Ali", email: "not-an-email" }, ok)).toEqual({
      email: "email_invalid",
    });
  });

  it("rozilik belgisi shart; birinchi xatoli maydon — forma tartibida", () => {
    const errors = validateLeadForm(
      { name: "", phone: "12", email: "x" },
      { processingConsent: false },
    );
    expect(errors).toEqual({
      name: "name_required",
      phone: "phone_invalid",
      email: "email_invalid",
      consent: "consent_required",
    });
    expect(firstInvalidField(errors)).toBe("name");
    expect(firstInvalidField({ email: "email_invalid", consent: "consent_required" })).toBe(
      "email",
    );
    expect(
      validateLeadForm({ name: "Ali", phone: "+998901234567" }, { processingConsent: false }),
    ).toEqual({ consent: "consent_required" });
  });
});

describe("validateLead / classifyLeadError", () => {
  it("ism va telefon yoki email shart", () => {
    expect(validateLead(buildLeadPayload({ name: "", phone: "+998901234567" }, base))).toBe(
      "name_required",
    );
    expect(validateLead(buildLeadPayload({ name: "A" }, base))).toBe("contact_required");
    // Noto'g'ri telefon payload'da `null` — aloqa yo'q deb hisoblanadi
    expect(validateLead(buildLeadPayload({ name: "A", phone: "12345" }, base))).toBe(
      "contact_required",
    );
    expect(validateLead(buildLeadPayload({ name: "A", email: "a@b.uz" }, base))).toBeNull();
  });
  it("roziliksiz payload yuborilmaydi", () => {
    expect(
      validateLead(
        buildLeadPayload({ name: "A", email: "a@b.uz" }, { ...base, processingConsent: false }),
      ),
    ).toBe("consent_required");
  });
  it("API xatolari", () => {
    expect(classifyLeadError(429, null)).toBe("rate_limited");
    expect(
      classifyLeadError(422, {
        error: { code: "site.contact_required", message: "", details: {} },
      }),
    ).toBe("contact_required");
    expect(classifyLeadError(422, { error: { code: "error.validation" } })).toBe("invalid");
    expect(classifyLeadError(422, { error: { code: "validation.phone" } })).toBe("phone_invalid");
    expect(classifyLeadError(422, { error: { code: "validation.email" } })).toBe("email_invalid");
    expect(classifyLeadError(500, null)).toBe("network");
  });
});

describe("submitLead", () => {
  const good = buildLeadPayload({ name: "A", phone: "+998901234567" }, base);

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
    const noConsent = buildLeadPayload(
      { name: "A", phone: "+998901234567" },
      { ...base, processingConsent: false },
    );
    expect(await submitLead("http://api", "s", noConsent, fetcher)).toEqual({
      ok: false,
      error: "consent_required",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
