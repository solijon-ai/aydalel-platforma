import { describe, expect, it } from "vitest";

import { siteUrl } from "@/lib/config";
import { LOCALES } from "@/lib/i18n/locales";
import { localesWithOwnName } from "@/lib/localized";
import { alternates, hreflangs } from "@/lib/seo";
import { sitemapEntries } from "@/lib/sitemapEntries";

const SOURCE = ["uz", "ru", "en"];

describe("mahsulotning o'z nomi bor tillar", () => {
  it("inglizcha nomga teng tr/zh nomi tarjimasiz hisoblanadi", () => {
    const names = {
      uz: "Qizil bruschatka 200×100×60",
      ru: "Красная брусчатка 200×100×60",
      en: "Red paving stone 200×100×60",
      tr: "Red paving stone 200×100×60",
      zh: " red  paving stone 200×100×60 ",
    };
    expect(localesWithOwnName(names, SOURCE)).toEqual(["uz", "ru", "en"]);
  });

  it("o'z tarjimasi bor tr/zh kiritiladi", () => {
    const names = {
      uz: "Qizil bruschatka",
      ru: "Красная брусчатка",
      en: "Red paving stone",
      tr: "Kırmızı parke taşı",
      zh: "红色路面砖",
    };
    expect(localesWithOwnName(names, SOURCE)).toEqual([...LOCALES]);
  });

  it("manba tillari va standart til nomi inglizchaga teng bo'lsa ham kiritiladi", () => {
    const same = "Black Diamond";
    const names = { uz: same, ru: same, en: same, tr: same, zh: same };
    expect(localesWithOwnName(names, SOURCE)).toEqual(["uz", "ru", "en"]);
    // Profil noma'lum: standart til va inglizcha qoladi
    expect(localesWithOwnName(names)).toEqual(["uz", "en"]);
  });

  it("inglizcha nom noma'lum yoki mahsulot tilda yo'q bo'lsa", () => {
    expect(localesWithOwnName({ uz: "A", ru: "B", tr: "C" }, SOURCE)).toEqual(["uz", "ru", "tr"]);
    expect(localesWithOwnName({}, SOURCE)).toEqual([]);
  });
});

describe("hreflang (HTML va sitemap)", () => {
  it("alternates faqat berilgan tillarni va x-default'ni qo'yadi, kanonik — o'zi", () => {
    const result = alternates("tr", "/products/X", ["uz", "ru", "en"]);
    expect(result?.canonical).toBe("/tr/products/X");
    expect(result?.languages).toEqual({
      uz: "/uz/products/X",
      ru: "/ru/products/X",
      en: "/en/products/X",
      "x-default": "/uz/products/X",
    });
  });

  it("standart holatda barcha 5 til + x-default", () => {
    expect(Object.keys(hreflangs(""))).toEqual([...LOCALES, "x-default"]);
  });
});

describe("sitemap", () => {
  const products = new Map([
    ["BRS-200x100x60-RED", ["uz", "ru", "en"] as const],
    ["GR-1", [...LOCALES]],
  ]);
  const entries = sitemapEntries(siteUrl, products);
  const urls = entries.map((e) => e.url);

  it("tarjimasiz tr/zh mahsulot sahifasi yo'q, tarjimalisi bor", () => {
    expect(urls).not.toContain(`${siteUrl}/tr/products/BRS-200x100x60-RED`);
    expect(urls).not.toContain(`${siteUrl}/zh/products/BRS-200x100x60-RED`);
    expect(urls).toContain(`${siteUrl}/ru/products/BRS-200x100x60-RED`);
    expect(urls).toContain(`${siteUrl}/zh/products/GR-1`);
    const ruEntry = entries.find((e) => e.url === `${siteUrl}/ru/products/BRS-200x100x60-RED`);
    expect(Object.keys(ruEntry?.alternates?.languages ?? {})).toEqual([
      "uz",
      "ru",
      "en",
      "x-default",
    ]);
  });

  it("bosh sahifa, katalog va maxfiylik barcha 5 tilda", () => {
    for (const path of ["", "/products", "/privacy"]) {
      for (const lang of LOCALES) expect(urls).toContain(`${siteUrl}/${lang}${path}`);
    }
    expect(entries).toHaveLength(3 * 5 + 3 + 5);
  });

  it("har bir yozuvda x-default bor, lastModified 'hozir' emas (qo'yilmaydi)", () => {
    for (const entry of entries) {
      expect(entry.alternates?.languages?.["x-default"]).toMatch(new RegExp(`^${siteUrl}/uz`));
      expect(entry.lastModified).toBeUndefined();
    }
  });
});
