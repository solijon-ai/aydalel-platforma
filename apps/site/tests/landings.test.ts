import { describe, expect, it } from "vitest";

import { siteUrl } from "@/lib/config";
import { getDictionary } from "@/lib/i18n";
import { getLandings } from "@/lib/i18n/landings";
import { LOCALES } from "@/lib/i18n/locales";
import {
  LANDING_CODES,
  LANDING_SLUGS,
  landingBySlug,
  landingForCategory,
  landingPaths,
  landingProducts,
} from "@/lib/landings";
import { alternatesByLocale, hreflangPaths } from "@/lib/seo";
import { sitemapEntries } from "@/lib/sitemapEntries";

/** `[lang]` ostidagi statik yo'llar — kategoriya slugi ular bilan to'qnashmasin */
const RESERVED = ["products", "privacy", "rooms", "mebel"];
/** Xitoycha matn qisqa (belgi = bo'g'in), shuning uchun alohida chegara */
const DESCRIPTION_RANGE = { latin: [100, 165], zh: [40, 100] } as const;

describe("kategoriya sahifalari: matnlar", () => {
  for (const lang of LOCALES) {
    for (const code of LANDING_CODES) {
      const page = getLandings(lang)[code];
      it(`${lang}/${code}: sarlavha, tavsif, H1, matn va savollar to'liq`, () => {
        expect(page.nav.trim()).not.toBe("");
        // Brend shablon orqali (" — Aydalel Group") qo'shiladi: jami ~60 belgidan oshmasin
        expect(page.title.length).toBeLessThanOrEqual(48);
        const [min, max] = lang === "zh" ? DESCRIPTION_RANGE.zh : DESCRIPTION_RANGE.latin;
        expect(page.description.length).toBeGreaterThanOrEqual(min);
        expect(page.description.length).toBeLessThanOrEqual(max);
        expect(page.h1.trim()).not.toBe("");
        expect(page.h1).not.toBe(page.title);
        expect(page.intro.length).toBeGreaterThan(lang === "zh" ? 30 : 100);
        expect(page.sections.length).toBeGreaterThan(0);
        for (const s of page.sections) {
          expect(s.title.trim()).not.toBe("");
          expect(s.text.length + (s.list?.length ?? 0)).toBeGreaterThan(0);
        }
        expect(page.faq.length).toBeGreaterThan(0);
        for (const f of page.faq) {
          expect(f.q.trim()).not.toBe("");
          expect(f.a.trim()).not.toBe("");
        }
      });
    }
    it(`${lang}: sarlavhalar va tavsiflar takrorlanmaydi`, () => {
      const pages = LANDING_CODES.map((c) => getLandings(lang)[c]);
      expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
      expect(new Set(pages.map((p) => p.description)).size).toBe(pages.length);
      expect(new Set(pages.map((p) => p.h1)).size).toBe(pages.length);
    });
    it(`${lang}: umumiy yozuvlar (landing) bor`, () => {
      const d = getDictionary(lang).landing;
      expect(d.productsTitle).toContain("{name}");
      expect(d.why.length).toBeGreaterThan(0);
      for (const key of ["noProducts", "whyTitle", "faqTitle", "related", "calculator"] as const) {
        expect(d[key].trim()).not.toBe("");
      }
    });
  }
});

describe("kategoriya sahifalari: manzillar", () => {
  it("slug lotin harflarida, tilda yagona va statik yo'llar bilan to'qnashmaydi", () => {
    for (const lang of LOCALES) {
      const slugs = LANDING_CODES.map((c) => LANDING_SLUGS[c][lang]);
      expect(new Set(slugs).size).toBe(slugs.length);
      for (const slug of slugs) {
        expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(RESERVED).not.toContain(slug);
      }
    }
  });

  it("o'z tilidagi slug — aniq, boshqa tilniki — yo'naltirish, noma'lum — null", () => {
    expect(landingBySlug("uz", "granit-plitka")).toEqual({ code: "granite", exact: true });
    expect(landingBySlug("ru", "granitnaya-plitka")).toEqual({ code: "granite", exact: true });
    expect(landingBySlug("uz", "granitnaya-plitka")).toEqual({ code: "granite", exact: false });
    expect(landingBySlug("en", "bruschatka")).toEqual({ code: "paving", exact: false });
    expect(landingBySlug("ru", "Bruschatka")).toEqual({ code: "paving", exact: true });
    expect(landingBySlug("uz", "yoq-sahifa")).toBeNull();
  });

  it("katalog kategoriya kodlari (docs/katalog) sahifaga bog'lanadi", () => {
    expect(landingForCategory("granite")).toBe("granite");
    expect(landingForCategory("steps")).toBe("steps");
    expect(landingForCategory("paving")).toBe("paving");
    expect(landingForCategory("curb")).toBe("curb");
    expect(landingForCategory("curbs")).toBe("curb");
    expect(landingForCategory("strip")).toBe("strip");
    expect(landingForCategory("blocks")).toBe("blocks");
    expect(landingForCategory("houses")).toBeNull();
    expect(landingForCategory(null)).toBeNull();
  });

  it("mahsulotlar kategoriya bo'yicha ajratiladi", () => {
    const product = (sku: string, category: string | null) => ({
      sku,
      name: sku,
      category,
      categoryName: null,
      unit: null,
      description: "",
      photos: [],
      attributes: [],
      price_from: {},
      availability: null,
    });
    const catalog = [product("A", "paving"), product("B", "curb"), product("C", "paving")];
    expect(landingProducts("paving", catalog).map((p) => p.sku)).toEqual(["A", "C"]);
    expect(landingProducts("blocks", catalog)).toEqual([]);
  });

  it("hreflang har tilda o'z slugi bilan, x-default — o'zbekcha", () => {
    const languages = hreflangPaths(landingPaths("granite"), siteUrl);
    expect(languages.ru).toBe(`${siteUrl}/ru/granitnaya-plitka`);
    expect(languages.uz).toBe(`${siteUrl}/uz/granit-plitka`);
    expect(languages["x-default"]).toBe(`${siteUrl}/uz/granit-plitka`);
    expect(alternatesByLocale("ru", landingPaths("granite"))?.canonical).toBe(
      "/ru/granitnaya-plitka",
    );
  });

  it("sitemap'da barcha kategoriya sahifalari 5 tilda, hreflang bilan", () => {
    const entries = sitemapEntries(
      siteUrl,
      new Map(),
      LANDING_CODES.map((c) => ({ paths: landingPaths(c) })),
    );
    const urls = entries.map((e) => e.url);
    for (const code of LANDING_CODES) {
      for (const lang of LOCALES) {
        expect(urls).toContain(`${siteUrl}/${lang}/${LANDING_SLUGS[code][lang]}`);
      }
    }
    expect(entries).toHaveLength(3 * 5 + LANDING_CODES.length * 5);
    const ru = entries.find((e) => e.url === `${siteUrl}/ru/bordyur`);
    expect(ru?.alternates?.languages?.en).toBe(`${siteUrl}/en/curbstones`);
    // Maxfiylik oxirida qoladi
    expect(urls.at(-1)).toMatch(/\/privacy$/);
  });
});
