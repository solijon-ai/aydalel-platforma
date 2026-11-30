import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { getDictionary } from "@/lib/i18n";
import { ERROR_LABELS } from "@/lib/i18n/dictionaries/errors";
import { LOCALES } from "@/lib/i18n/locales";
import { DEFAULT_OG_IMAGE, openGraph, social, twitterCard } from "@/lib/seo";

describe("ijtimoiy tarmoq metama'lumoti", () => {
  it("standart ulashish rasmi 1200×630 va fayl mavjud", () => {
    expect(DEFAULT_OG_IMAGE).toEqual({ url: "/media/og-default.jpg", width: 1200, height: 630 });
    const file = fileURLToPath(new URL(`../public${DEFAULT_OG_IMAGE.url}`, import.meta.url));
    expect(existsSync(file)).toBe(true);
  });

  it("sahifaning o'z rasmi bo'lmasa — standart rasm (alt = sayt nomi)", () => {
    const og = openGraph("ru", "/products", "Каталог — Aydalel", "Цены завода", "Aydalel");
    expect(og).toMatchObject({
      type: "website",
      url: "/ru/products",
      title: "Каталог — Aydalel",
      description: "Цены завода",
      siteName: "Aydalel",
      locale: "ru_RU",
      images: [{ url: "/media/og-default.jpg", width: 1200, height: 630, alt: "Aydalel" }],
    });
    expect(openGraph("uz", "", "T", "D", "S", [])).toMatchObject({
      images: [{ url: "/media/og-default.jpg" }],
    });
  });

  it("mahsulot o'z suratini ishlatadi", () => {
    const images = ["https://cdn.example.com/a.jpg"];
    expect(openGraph("en", "/products/X", "X", "D", "S", images)).toMatchObject({ images });
    expect(twitterCard("X", "D", "S", images)).toEqual({
      card: "summary_large_image",
      title: "X",
      description: "D",
      images,
    });
  });

  it("social(): og va twitter bir xil sarlavha, tavsif va rasm bilan; har sahifa o'z manzili", () => {
    const privacy = social("tr", "/privacy", "Gizlilik — Aydalel", "Çerezler", "Aydalel");
    const products = social("tr", "/products", "Katalog — Aydalel", "Fabrika fiyatı", "Aydalel");
    expect(privacy.openGraph).toMatchObject({ url: "/tr/privacy", title: "Gizlilik — Aydalel" });
    expect(products.openGraph).toMatchObject({ url: "/tr/products", title: "Katalog — Aydalel" });
    expect(privacy.twitter).toMatchObject({
      card: "summary_large_image",
      title: "Gizlilik — Aydalel",
      description: "Çerezler",
      images: [{ url: "/media/og-default.jpg" }],
    });
  });
});

describe("lug'at: yangi bo'limlar har tilda to'liq", () => {
  it("xatolik sahifalari matni (404, render xatosi) lug'atning `errors` bo'limi", () => {
    for (const lang of LOCALES) {
      const errors = getDictionary(lang).errors;
      expect(errors).toBe(ERROR_LABELS[lang]);
      for (const value of Object.values(errors)) expect(value.trim().length).toBeGreaterThan(1);
    }
    // Tarjima qilingan (inglizchadan ko'chirilmagan)
    const titles = new Set(LOCALES.map((lang) => ERROR_LABELS[lang].notFoundTitle));
    expect(titles.size).toBe(LOCALES.length);
  });

  it("forma va kalkulyatorning yangi matnlari har tilda bor va bir-biridan farq qiladi", () => {
    const keys = [
      "phoneInvalid",
      "emailInvalid",
      "consentRequired",
      "requiredNote",
      "contactHint",
      "countryPlaceholder",
    ] as const;
    for (const key of keys) {
      const values = LOCALES.map((lang) => getDictionary(lang).form[key]);
      expect(new Set(values).size).toBe(LOCALES.length);
    }
    for (const key of ["areaInvalid", "priceChooseProduct", "priceOnRequest"] as const) {
      const values = LOCALES.map((lang) => getDictionary(lang).calculator[key]);
      expect(new Set(values).size).toBe(LOCALES.length);
    }
    for (const lang of LOCALES) {
      const dict = getDictionary(lang);
      expect(Object.keys(dict.calculator.vehicleNames).sort()).toEqual(["fura", "isuzu", "kamaz"]);
      expect(dict.common.skipToContent.length).toBeGreaterThan(1);
      expect(dict.common.breadcrumb.length).toBeGreaterThan(1);
      expect(dict.consent.label.length).toBeGreaterThan(1);
    }
  });
});

describe("qidiruv tizimlari uchun tuzilgan ma'lumot", () => {
  it("FAQPage: faqat to'liq savol-javoblar, bo'sh ro'yxatda null", async () => {
    const { faqJsonLd } = await import("@/lib/seo");
    expect(faqJsonLd([])).toBeNull();
    expect(faqJsonLd([{ q: " ", a: "x" }])).toBeNull();
    expect(
      faqJsonLd([
        { q: "Yetkazib berasizmi?", a: "Ha, butun O'zbekiston bo'ylab." },
        { q: "", a: "tashlab yuboriladi" },
      ]),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "Yetkazib berasizmi?",
          acceptedAnswer: { "@type": "Answer", text: "Ha, butun O'zbekiston bo'ylab." },
        },
      ],
    });
  });

  it("tasdiqlash kodlari muhitdan o'qiladi, bo'lmasa undefined", async () => {
    const { siteVerification } = await import("@/lib/seo");
    const saved = { ...process.env };
    delete process.env.GOOGLE_SITE_VERIFICATION;
    delete process.env.YANDEX_VERIFICATION;
    delete process.env.BING_VERIFICATION;
    expect(siteVerification()).toBeUndefined();
    process.env.GOOGLE_SITE_VERIFICATION = "g-code";
    process.env.YANDEX_VERIFICATION = "y-code";
    process.env.BING_VERIFICATION = "b-code";
    expect(siteVerification()).toEqual({
      google: "g-code",
      yandex: "y-code",
      other: { "msvalidate.01": "b-code" },
    });
    process.env = saved;
  });
});
