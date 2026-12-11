import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { getDictionary } from "@/lib/i18n";
import { ERROR_LABELS } from "@/lib/i18n/dictionaries/errors";
import { LOCALES } from "@/lib/i18n/locales";
import { breadcrumbJsonLd, DEFAULT_OG_IMAGE, openGraph, social, twitterCard } from "@/lib/seo";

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
    delete process.env.BAIDU_VERIFICATION;
    expect(siteVerification()).toBeUndefined();
    process.env.BAIDU_VERIFICATION = "codeva-1";
    expect(siteVerification()).toEqual({ other: { "baidu-site-verification": "codeva-1" } });
    process.env.GOOGLE_SITE_VERIFICATION = "g-code";
    process.env.YANDEX_VERIFICATION = "y-code";
    process.env.BING_VERIFICATION = "b-code";
    expect(siteVerification()).toEqual({
      google: "g-code",
      yandex: "y-code",
      other: { "msvalidate.01": "b-code", "baidu-site-verification": "codeva-1" },
    });
    process.env = saved;
  });
});

describe("katalog ItemList JSON-LD", () => {
  it("har bir mahsulot — ListItem, tartib raqami va mutlaq havola", async () => {
    const { itemListJsonLd } = await import("@/lib/seo");
    const { siteUrl } = await import("@/lib/config");
    const data = itemListJsonLd(
      "ru",
      [
        { sku: "SHB-390", name: "Шлакоблок" },
        { sku: "BRS 1/2", name: "Брусчатка" },
      ],
      "Каталог",
    ) as Record<string, unknown>;
    expect(data).toMatchObject({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Каталог",
      numberOfItems: 2,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          url: `${siteUrl}/ru/products/SHB-390`,
          name: "Шлакоблок",
        },
        {
          "@type": "ListItem",
          position: 2,
          url: `${siteUrl}/ru/products/BRS%201%2F2`,
          name: "Брусчатка",
        },
      ],
    });
    expect(String((data.itemListElement as { url: string }[])[0]?.url)).toMatch(/^https?:\/\//);
  });

  it("bo'sh katalog — null", async () => {
    const { itemListJsonLd } = await import("@/lib/seo");
    expect(itemListJsonLd("uz", [])).toBeNull();
  });
});

describe("katalog metama'lumoti", () => {
  it("sarlavha, tavsif va H1 barcha tillarda to'ldirilgan", () => {
    for (const lang of LOCALES) {
      const p = getDictionary(lang).product;
      expect(p.catalogMetaTitle.length).toBeGreaterThan(15);
      expect(p.catalogH1).not.toBe(p.catalogTitle);
      if (lang !== "zh") {
        expect(p.catalogMetaTitle.length).toBeLessThanOrEqual(56);
        expect(p.catalogMetaDescription.length).toBeGreaterThanOrEqual(120);
        expect(p.catalogMetaDescription.length).toBeLessThanOrEqual(165);
      }
    }
  });
});

describe("Product va Organization JSON-LD to'g'riligi", () => {
  const base = {
    lang: "ru" as const,
    sku: "BRS-1",
    name: "Брусчатка",
    description: "",
    fallbackDescription: "Брусчатка от производителя",
    category: null,
    images: [],
    availability: null,
    brand: "Brand",
  };

  it("narxsiz mahsulot uchun Product JSON-LD chiqmaydi (null)", async () => {
    const { productJsonLd } = await import("@/lib/seo");
    expect(productJsonLd({ ...base, price: null, unit: "m2" })).toBeNull();
  });

  it("narxli mahsulot: Offer + UnitPriceSpecification (m² → MTK), AggregateOffer yo'q", async () => {
    const { jsonLd, productJsonLd } = await import("@/lib/seo");
    // JSON sifatida chiqarib qayta o'qiladi — haqiqiy JSON ekanini ham tekshiradi
    const ld = JSON.parse(
      jsonLd(
        productJsonLd({
          ...base,
          price: { amount: "12.50", currency: "USD" },
          unit: "m2",
          availability: "in_stock",
        }),
      ),
    );
    expect(ld["@type"]).toBe("Product");
    expect(ld.description).toBe("Брусчатка от производителя");
    expect(ld.offers["@type"]).toBe("Offer");
    expect(ld.offers.price).toBe("12.50");
    expect(ld.offers.priceCurrency).toBe("USD");
    expect(ld.offers.itemCondition).toBe("https://schema.org/NewCondition");
    expect(ld.offers.availability).toBe("https://schema.org/InStock");
    expect(ld.offers.seller["@id"]).toMatch(/\/#organization$/);
    expect(ld.offers.priceSpecification).toEqual({
      "@type": "UnitPriceSpecification",
      price: "12.50",
      priceCurrency: "USD",
      referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "MTK" },
    });
    expect(JSON.stringify(ld)).not.toContain("AggregateOffer");
    // Noma'lum birlikda referenceQuantity qo'yilmaydi
    const unknown = JSON.parse(
      jsonLd(
        productJsonLd({
          ...base,
          price: { amount: "1", currency: "USD" },
          unit: "house",
        }),
      ),
    );
    expect(unknown.offers.priceSpecification.referenceQuantity).toBeUndefined();
    expect(unknown.offers.availability).toBeUndefined();
  });

  it("API tavsifi bo'sh: JSON-LD description = sahifadagi intro, meta CTA'si yo'q", async () => {
    const { jsonLd, productJsonLd } = await import("@/lib/seo");
    const { buildProductMeta } = await import("@/lib/productMeta");
    for (const lang of LOCALES) {
      const t = getDictionary(lang).product.seo;
      const meta = buildProductMeta(
        {
          name: "Брусчатка",
          description: "",
          price: "12.50 USD",
          unit: "m²",
          category: "Брусчатка",
          availability: "in_stock",
          brand: "Brand",
        },
        t,
      );
      // Sahifa (products/[sku]/page.tsx) API tavsifi bo'sh bo'lsa aynan `intro`ni ko'rsatadi
      const ld = JSON.parse(
        jsonLd(
          productJsonLd({
            ...base,
            lang,
            fallbackDescription: meta.intro,
            price: { amount: "12.50", currency: "USD" },
            unit: "m2",
          }),
        ),
      );
      expect(ld.description).toBe(meta.intro);
      expect(ld.description).not.toContain(t.cta);
      expect(meta.description).not.toBe(meta.intro);
    }
  });

  it("manzilsiz sozlamada LocalBusiness yo'q; manzil bo'lsa PostalAddress bilan", async () => {
    const { jsonLd, organizationJsonLd } = await import("@/lib/seo");
    const { siteUrl } = await import("@/lib/config");
    const empty = JSON.parse(
      jsonLd(organizationJsonLd("Brand", { phones: [], trust: [], projects: [] }, "ru")),
    );
    const types = empty["@graph"].map((n: { "@type": string }) => n["@type"]);
    expect(types).toEqual(["Organization", "WebSite"]);
    expect(empty["@graph"][0].url).toBe(siteUrl);

    const full = JSON.parse(
      jsonLd(
        organizationJsonLd(
          "Brand",
          {
            phones: ["+998901234567"],
            address: "Karmana",
            hours: "Mo-Sa 09:00-18:00",
            map: { lat: 40.1, lng: 65.3, zoom: 12 },
            trust: [],
            projects: [],
          },
          "ru",
        ),
      ),
    );
    const business = full["@graph"].find(
      (n: { "@type": string }) => n["@type"] === "LocalBusiness",
    );
    expect(business?.address).toEqual({ "@type": "PostalAddress", streetAddress: "Karmana" });
    expect(business?.telephone).toBe("+998901234567");
    expect(business?.geo).toEqual({ "@type": "GeoCoordinates", latitude: 40.1, longitude: 65.3 });
    expect(business?.openingHours).toEqual(["Mo-Sa 09:00-18:00"]);
    expect(business?.url).toBe(siteUrl);
  });

  it("erkin matnli ish vaqti openingHours'ga qo'yilmaydi", async () => {
    const { machineOpeningHours } = await import("@/lib/seo");
    expect(machineOpeningHours("Du–Sha 9:00–18:00")).toBeNull();
    expect(machineOpeningHours(undefined)).toBeNull();
    expect(machineOpeningHours("Mo-Fr 09:00-18:00; Sa 10:00-14:00")).toEqual([
      "Mo-Fr 09:00-18:00",
      "Sa 10:00-14:00",
    ]);
  });
});

describe("breadcrumbJsonLd", () => {
  it("mutlaq havolalar, tartib raqami 1 dan", () => {
    const data = breadcrumbJsonLd("ru", [
      { name: "Главная", path: "" },
      { name: "Продукция", path: "/products" },
      { name: "Ko'k saroy", path: "/products/KS-30" },
    ]) as { itemListElement: { position: number; item: string; name: string }[] };
    expect(data.itemListElement.map((i) => i.position)).toEqual([1, 2, 3]);
    expect(data.itemListElement[0]?.item).toMatch(/\/ru$/);
    expect(data.itemListElement[2]?.item).toMatch(/\/ru\/products\/KS-30$/);
  });

  it("bitta element — yo'l emas", () => {
    expect(breadcrumbJsonLd("uz", [{ name: "Bosh sahifa", path: "" }])).toBeNull();
  });
});
