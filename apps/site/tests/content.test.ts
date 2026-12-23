import { describe, expect, it } from "vitest";

import {
  calculatorBlock,
  faqBlock,
  formatMoney,
  heroBlock,
  localizedText,
  parseSiteSettings,
  photoUrl,
  pickPrice,
  safeUrl,
  whatsappDigits,
} from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { jsonLd } from "@/lib/seo";

const uz = getDictionary("uz");

describe("kontent bloklari", () => {
  it("blok yo'q bo'lsa standart matn", () => {
    expect(heroBlock({}, "uz", uz).title).toBe("Tosh — abadiy.");
    expect(heroBlock({}, "uz", uz).subtitle).toContain("O'z konimiz".toLowerCase());
    expect(faqBlock(undefined, "uz", uz).items).toEqual(uz.faq.items);
  });

  it("API kontenti standartni almashtiradi, xavfli URL rad etiladi", () => {
    const hero = heroBlock(
      {
        "home.hero": {
          title: "Yangi sarlavha",
          video_url: "javascript:alert(1)",
          poster_url: "https://cdn.example.com/p.jpg",
        },
      },
      "uz",
      uz,
    );
    expect(hero.title).toBe("Yangi sarlavha");
    expect(hero.subtitle).toBe(uz.hero.subtitle);
    expect(hero.keywords).toBe(uz.hero.h1Keywords);
    expect(hero.videoUrl).toBeUndefined();
    expect(hero.posterUrl).toBe("https://cdn.example.com/p.jpg");
  });

  it("bosh sahifa SEO: qisqa title, 130–165 belgili tavsif, H1da mahsulot so'zi", () => {
    const keyword: Record<Locale, RegExp> = {
      uz: /bruschatka|granit/i,
      ru: /брусчатк|гранитн/i,
      en: /paving|granite/i,
      tr: /granit|parke/i,
      zh: /花岗岩|铺路石/,
    };
    const country: Record<Locale, string> = {
      uz: "O'zbekiston",
      ru: "Узбекистан",
      en: "Uzbekistan",
      tr: "Özbekistan",
      zh: "乌兹别克斯坦",
    };
    for (const lang of LOCALES) {
      const dict = getDictionary(lang);
      // layout.tsx: `${meta.title} | ${name}`
      expect(`${dict.meta.title} | Aydalel Group`.length).toBeLessThanOrEqual(62);
      expect(dict.meta.title).toMatch(keyword[lang]);
      if (lang !== "zh") {
        expect(dict.meta.description.length).toBeGreaterThanOrEqual(130);
        expect(dict.meta.description.length).toBeLessThanOrEqual(165);
      }
      expect(dict.meta.description).toContain(country[lang]);
      const hero = heroBlock({}, lang, dict);
      expect(`${hero.title} ${hero.keywords}`).toMatch(keyword[lang]);
    }
  });

  it("noto'g'ri elementlar tashlanadi", () => {
    const faq = faqBlock(
      { "home.faq": { items: [{ q: "Q?", a: "A." }, { q: "faqat savol" }, 5] } },
      "uz",
      uz,
    );
    expect(faq.items).toEqual([{ q: "Q?", a: "A." }]);
  });

  it("kalkulyator qalinliklari va ishlovlari", () => {
    const calc = calculatorBlock(
      {
        "home.calculator": {
          thicknesses: [2, "3", -1, 99],
          finishes: [{ code: "polished", label: { uz: "Silliq", ru: "Полир." } }],
        },
      },
      "ru",
      uz,
    );
    expect(calc.thicknesses).toEqual([2, 3]);
    expect(calc.finishes).toEqual([{ code: "polished", label: "Полир." }]);
  });

  it("localizedText: til → uz → en", () => {
    expect(localizedText({ uz: "Salom", en: "Hi" }, "zh")).toBe("Salom");
    expect(localizedText({ ru: "Привет" }, "ru")).toBe("Привет");
    expect(localizedText(null, "uz")).toBeUndefined();
  });
});

describe("sayt sozlamalari", () => {
  it("kontaktlar, messenjerlar, xarita, ishonch raqamlari", () => {
    const settings = parseSiteSettings(
      {
        phones: ["+998 90 123 45 67", "abc"],
        whatsapp: "+998 (90) 123-45-67",
        telegram: "@aydalel",
        instagram: "https://instagram.com/aydalel",
        map: { lat: "40.1", lng: 65.37 },
        trust: [{ value: "10+", label: { uz: "yil", ru: "лет" } }, { value: "x" }],
        address: { uz: "Navoiy, Karmana", ru: "Навои" },
        email: "bad",
        catalog_url: "ftp://x",
      },
      "ru",
    );
    expect(settings.phones).toEqual(["+998 90 123 45 67"]);
    expect(settings.whatsapp).toBe("998901234567");
    expect(settings.telegramUrl).toBe("https://t.me/aydalel");
    expect(settings.instagramUrl).toBe("https://instagram.com/aydalel");
    expect(settings.map).toEqual({ lat: 40.1, lng: 65.37, zoom: 14 });
    expect(settings.trust).toEqual([{ value: "10+", label: "лет" }]);
    expect(settings.address).toBe("Навои");
    expect(settings.email).toBeUndefined();
    expect(settings.catalogUrl).toBeUndefined();
  });

  it("ijtimoiy tarmoqlar: foydalanuvchi nomi ham, to'liq havola ham", () => {
    const byHandle = parseSiteSettings({ facebook: "kompaniya", youtube: "@kom-paniya" }, "uz");
    expect(byHandle.facebookUrl).toBe("https://www.facebook.com/kompaniya");
    expect(byHandle.youtubeUrl).toBe("https://www.youtube.com/@kom-paniya");
    const byLink = parseSiteSettings(
      { facebook: "https://facebook.com/k", youtube: "https://youtube.com/@k" },
      "uz",
    );
    expect(byLink.facebookUrl).toBe("https://facebook.com/k");
    expect(byLink.youtubeUrl).toBe("https://youtube.com/@k");
    expect(parseSiteSettings({ youtube: "javascript:alert(1)" }, "uz").youtubeUrl).toBeUndefined();
  });

  it("bo'sh sozlama — xatosiz", () => {
    expect(parseSiteSettings(undefined, "uz")).toEqual({ phones: [], trust: [], projects: [] });
  });

  it("whatsappDigits", () => {
    expect(whatsappDigits("https://wa.me/998901234567")).toBe("998901234567");
    expect(whatsappDigits("123")).toBeUndefined();
  });
});

describe("narx va rasm", () => {
  it("asosiy valyuta, aks holda birinchisi", () => {
    expect(pickPrice({ UZS: "380000.00", USD: "30.00" }, "USD")).toEqual({
      currency: "USD",
      amount: "30.00",
    });
    expect(pickPrice({ UZS: "380000.00" }, "USD")).toEqual({
      currency: "UZS",
      amount: "380000.00",
    });
    expect(pickPrice({}, "USD")).toBeNull();
  });

  it("formatMoney (satrdan, float'siz)", () => {
    expect(formatMoney("30.00", "USD", "en-US")).toBe("$30");
    expect(formatMoney("1234.5", "USD", "en-US")).toBe("$1,234.5");
  });

  it("formatMoney ru: UZS o'rniga 'сум', NBSP bilan", () => {
    expect(formatMoney("78400", "UZS", "ru-RU")).toBe("78 400 сум");
    expect(formatMoney("1234567.50", "UZS", "ru-RU")).toBe("1 234 567,5 сум");
    expect(formatMoney("78400.00", "UZS", "ru-RU")).not.toContain("UZS");
    // Boshqa valyuta — Intl natijasi o'zgarmaydi
    expect(formatMoney("30.00", "USD", "ru-RU")).toBe(
      new Intl.NumberFormat("ru-RU", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
        minimumFractionDigits: 0,
      }).format(30),
    );
  });

  it("photoUrl", () => {
    expect(photoUrl("https://cdn.x/a.jpg", "")).toBe("https://cdn.x/a.jpg");
    expect(photoUrl("tenants/t1/p.jpg", "https://media.x")).toBe(
      "https://media.x/tenants/t1/p.jpg",
    );
    expect(photoUrl("tenants/t1/p.jpg", "")).toBeUndefined();
    expect(photoUrl("../secret", "https://media.x")).toBeUndefined();
  });

  it("safeUrl", () => {
    expect(safeUrl("data:text/html,x")).toBeUndefined();
    expect(safeUrl("https://ok.uz/a")).toBe("https://ok.uz/a");
  });

  it("JSON-LD ichida </script> qochiriladi", () => {
    expect(jsonLd({ name: "</script><script>alert(1)</script>" })).not.toContain("</script>");
  });
});

describe("uz formatlash (brauzer ICU'siga bog'liq emas)", () => {
  it("son va pul server/brauzerda bir xil", async () => {
    const { formatMoney, formatNumber } = await import("@/lib/content");
    expect(formatNumber(1.8, "uz-Latn-UZ")).toBe("1,8");
    expect(formatNumber("12345.5", "uz-Latn-UZ")).toBe("12 345,5");
    expect(formatMoney("0.45", "USD", "uz-Latn-UZ")).toBe("0,45 US$");
    expect(formatMoney("372000.00", "UZS", "uz-Latn-UZ")).toBe("372 000 so'm");
  });
});
