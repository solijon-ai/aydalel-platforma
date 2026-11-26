import { describe, expect, it } from "vitest";

import {
  ATTRIBUTION_MAX_AGE_SECONDS,
  attributionNeedsConsent,
  cookieString,
  externalReferrer,
  generateVisitorId,
  hasCampaignParams,
  normalizeSourceCode,
  parseAttributionCookie,
  parseCampaignParams,
  readCookie,
  resolveLanding,
  serializeAttributionCookie,
  toAttribution,
  visitKey,
  type AttributionState,
} from "@/lib/attribution";

const fixedId = () => "0b7f6c2e-1111-4a2b-9c3d-abcdefabcdef";

describe("parseCampaignParams", () => {
  it("UTM, click ID va ?src= ni oladi", () => {
    const params = parseCampaignParams(
      "?utm_source=instagram&utm_medium=cpc&utm_campaign=spring&utm_content=reel1&utm_term=granit" +
        "&gclid=G1&fbclid=F1&ttclid=T1&src=Stand-Expo.2026",
    );
    expect(params).toEqual({
      utm_source: "instagram",
      utm_medium: "cpc",
      utm_campaign: "spring",
      utm_content: "reel1",
      utm_term: "granit",
      gclid: "G1",
      fbclid: "F1",
      ttclid: "T1",
      source_code: "stand-expo.2026",
    });
    expect(hasCampaignParams(params)).toBe(true);
  });

  it("bo'sh va keraksiz parametrlarni tashlaydi", () => {
    const params = parseCampaignParams("?utm_source=%20%20&foo=bar&page=2");
    expect(params).toEqual({});
    expect(hasCampaignParams(params)).toBe(false);
  });

  it("uzun qiymatlarni API chegarasigacha qisqartiradi", () => {
    const params = parseCampaignParams(`?utm_source=${"a".repeat(500)}&gclid=${"g".repeat(500)}`);
    expect(params.utm_source).toHaveLength(200);
    expect(params.gclid).toHaveLength(300);
  });
});

describe("normalizeSourceCode", () => {
  it("API naqshiga mos kodni kichik harfga o'giradi", () => {
    expect(normalizeSourceCode("QR_Pallet-01")).toBe("qr_pallet-01");
  });
  it("noto'g'ri kodni rad etadi", () => {
    expect(normalizeSourceCode("-bad")).toBeUndefined();
    expect(normalizeSourceCode("has space")).toBeUndefined();
    expect(normalizeSourceCode("<script>")).toBeUndefined();
    expect(normalizeSourceCode("")).toBeUndefined();
  });
});

describe("externalReferrer", () => {
  it("faqat tashqi http(s) referrer'ni qoldiradi", () => {
    expect(externalReferrer("https://www.google.com/", "site.uz")).toBe("https://www.google.com/");
    expect(externalReferrer("https://site.uz/ru", "site.uz")).toBeUndefined();
    expect(externalReferrer("android-app://com.x", "site.uz")).toBeUndefined();
    expect(externalReferrer("", "site.uz")).toBeUndefined();
  });
});

describe("cookie", () => {
  const state: AttributionState = {
    v: 1,
    visitor_id: "abcDEF123_-xyz",
    touch: { utm_source: "meta", source_code: "qr1", landing_url: "https://site.uz/uz", ts: 1 },
  };

  it("serialize → parse aylanma", () => {
    expect(parseAttributionCookie(serializeAttributionCookie(state))).toEqual(state);
  });

  it("buzilgan yoki begona cookie'ni rad etadi", () => {
    expect(parseAttributionCookie(null)).toBeNull();
    expect(parseAttributionCookie("%7Bnot-json")).toBeNull();
    expect(parseAttributionCookie(encodeURIComponent(JSON.stringify({ v: 2 })))).toBeNull();
    expect(
      parseAttributionCookie(encodeURIComponent(JSON.stringify({ v: 1, visitor_id: "a b" }))),
    ).toBeNull();
  });

  it("cookie ichidagi noto'g'ri maydonlarni tozalaydi", () => {
    const raw = encodeURIComponent(
      JSON.stringify({
        v: 1,
        visitor_id: "visitor_12345",
        touch: { utm_source: 5, source_code: "BAD CODE", gclid: "ok", evil: "x" },
      }),
    );
    expect(parseAttributionCookie(raw)).toEqual({
      v: 1,
      visitor_id: "visitor_12345",
      touch: { gclid: "ok" },
    });
  });

  it("document.cookie qatoridan o'qiydi", () => {
    expect(readCookie("a=1; _att=xyz; b=2", "_att")).toBe("xyz");
    expect(readCookie("a=1", "_att")).toBeNull();
  });

  it("90 kunlik, Lax, https'da Secure", () => {
    expect(ATTRIBUTION_MAX_AGE_SECONDS).toBe(90 * 86400);
    expect(cookieString("_att", "v", { maxAgeSeconds: 10, secure: true })).toBe(
      "_att=v; Path=/; Max-Age=10; SameSite=Lax; Secure",
    );
    expect(cookieString("_att", "v", { maxAgeSeconds: 10, secure: false })).not.toContain("Secure");
  });
});

describe("resolveLanding", () => {
  it("birinchi kirish: tashrifchi ID yaratiladi, sahifa va referrer yoziladi", () => {
    const { state, campaign, changed } = resolveLanding(null, {
      url: "https://site.uz/uz",
      referrer: "https://www.google.com/",
      now: 100,
      newVisitorId: fixedId,
    });
    expect(campaign).toBe(false);
    expect(changed).toBe(true);
    expect(state.visitor_id).toBe("0b7f6c2e-1111-4a2b-9c3d-abcdefabcdef");
    expect(state.touch).toEqual({
      ts: 100,
      landing_url: "https://site.uz/uz",
      referrer: "https://www.google.com/",
    });
  });

  it("kampaniya bilan kirish oldingi tegishni almashtiradi, ID saqlanadi", () => {
    const previous: AttributionState = {
      v: 1,
      visitor_id: "keep_me_123",
      touch: { utm_source: "google", gclid: "OLD" },
    };
    const { state, campaign } = resolveLanding(previous, {
      url: "https://site.uz/ru?utm_source=instagram&fbclid=NEW",
      now: 5,
    });
    expect(campaign).toBe(true);
    expect(state.visitor_id).toBe("keep_me_123");
    expect(state.touch.utm_source).toBe("instagram");
    expect(state.touch.fbclid).toBe("NEW");
    expect(state.touch.gclid).toBeUndefined();
  });

  it("to'g'ridan-to'g'ri qaytish oldingi kampaniyani o'zgartirmaydi", () => {
    const previous: AttributionState = {
      v: 1,
      visitor_id: "keep_me_123",
      touch: { utm_source: "google" },
    };
    const result = resolveLanding(previous, { url: "https://site.uz/uz/products" });
    expect(result.changed).toBe(false);
    expect(result.state).toBe(previous);
  });

  it("QR manba kodi ham kampaniya hisoblanadi", () => {
    const { state, campaign } = resolveLanding(null, {
      url: "https://site.uz/uz/products/kok-saroy?src=pallet_qr",
      newVisitorId: fixedId,
    });
    expect(campaign).toBe(true);
    expect(state.touch.source_code).toBe("pallet_qr");
  });

  it("uzun URL cookie uchun qisqartiriladi", () => {
    const { state } = resolveLanding(null, {
      url: `https://site.uz/uz?utm_source=x&pad=${"p".repeat(3000)}`,
      newVisitorId: fixedId,
    });
    expect(state.touch.landing_url!.length).toBeLessThanOrEqual(500);
    expect(serializeAttributionCookie(state).length).toBeLessThan(3500);
  });
});

describe("toAttribution", () => {
  it("barcha API maydonlarini qaytaradi (yo'qlari null)", () => {
    const attribution = toAttribution({
      v: 1,
      visitor_id: "v_123456789",
      touch: { utm_campaign: "c", source_code: "qr" },
    });
    expect(Object.keys(attribution).sort()).toEqual(
      [
        "visitor_id",
        "utm_source",
        "utm_medium",
        "utm_campaign",
        "utm_content",
        "utm_term",
        "gclid",
        "fbclid",
        "ttclid",
        "source_code",
        "landing_url",
        "referrer",
      ].sort(),
    );
    expect(attribution.utm_campaign).toBe("c");
    expect(attribution.utm_source).toBeNull();
  });

  it("holat yo'q bo'lsa hammasi null", () => {
    expect(Object.values(toAttribution(null)).every((v) => v === null)).toBe(true);
  });
});

describe("generateVisitorId / visitKey", () => {
  it("ID API naqshiga mos", () => {
    expect(generateVisitorId()).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(generateVisitorId(() => "a.b c/d!e_f-123456")).toBe("abcde_f-123456");
  });
  it("bir xil parametrlar — bir xil kalit", () => {
    expect(visitKey({ utm_source: "a", gclid: "b" })).toBe(
      visitKey({ gclid: "b", utm_source: "a" }),
    );
    expect(visitKey({ utm_source: "a" })).not.toBe(visitKey({ utm_source: "b" }));
  });
});

describe("so'rov manbasini saqlash uchun rozilik", () => {
  it("Yevropa vaqt zonalarida kerak", () => {
    for (const zone of ["Europe/Berlin", "Europe/Istanbul", "Atlantic/Canary", "Asia/Nicosia"]) {
      expect(attributionNeedsConsent(zone)).toBe(true);
    }
  });

  it("O'zbekiston va boshqa hududlarda kerak emas (birinchi tomon cookie'si)", () => {
    for (const zone of ["Asia/Tashkent", "Asia/Shanghai", "Asia/Dubai", "America/New_York"]) {
      expect(attributionNeedsConsent(zone)).toBe(false);
    }
  });

  it("hudud aniqlanmasa — ehtiyotkor variant", () => {
    expect(attributionNeedsConsent(null)).toBe(true);
    expect(attributionNeedsConsent("")).toBe(true);
  });
});
