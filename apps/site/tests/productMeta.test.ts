import { describe, expect, it } from "vitest";

import { formatMoney } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n/locales";
import {
  buildProductMeta,
  META_DESCRIPTION_MAX,
  META_TITLE_MAX,
  truncate,
  type ProductMetaInput,
} from "@/lib/productMeta";

const BRAND = "Aydalel Group";

function input(overrides: Partial<ProductMetaInput> = {}): ProductMetaInput {
  return {
    name: "Шлакоблок 390×190×190",
    description: "",
    price: formatMoney("5040.00", "UZS", "ru-RU"),
    unit: "шт",
    category: "Блоки",
    availability: "in_stock",
    brand: BRAND,
    ...overrides,
  };
}

describe("truncate", () => {
  it("qisqa matn o'zgarmaydi, bo'shliqlar tozalanadi", () => {
    expect(truncate("  Гранит   и  брусчатка ")).toBe("Гранит и брусчатка");
  });

  it("so'z chegarasida kesadi va chegaradan oshmaydi", () => {
    const long = "Гранитная плитка для двора и фасада, ".repeat(10);
    const out = truncate(long, 160);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith("…")).toBe(true);
    // Kesilgan joy so'z o'rtasi emas: "…" dan oldingi qism matnning so'zlar bo'yicha boshi
    const body = out.slice(0, -1);
    expect(long.startsWith(body)).toBe(true);
    expect([" ", ","]).toContain(long[body.length]);
  });

  it("bo'shliqsiz matn (xitoycha) belgidan kesiladi", () => {
    const out = truncate("花岗岩".repeat(100), 160);
    expect(out.length).toBe(160);
  });
});

describe("buildProductMeta", () => {
  const ru = getDictionary("ru").product.seo;

  it("narxli shablon: narx, birlik, qoldiq va yetkazish iborasi", () => {
    const meta = buildProductMeta(input(), ru);
    expect(meta.title).toBe("Шлакоблок 390×190×190 — цена от 5 040 сум");
    expect(meta.title.length + BRAND.length + 3).toBeLessThanOrEqual(META_TITLE_MAX);
    expect(meta.description).toContain("цена от 5 040 сум за шт.");
    expect(meta.description).toContain("В наличии.");
    expect(`${meta.title} ${meta.description} ${meta.intro}`).not.toContain("UZS");
    expect(meta.description).toContain("доставка по всему Узбекистану");
    expect(meta.description.length).toBeGreaterThanOrEqual(120);
    expect(meta.description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
    expect(meta.description).not.toBe(meta.title);
  });

  it("uz narxli sarlavhada 'narxi' kalit so'zi bor va limitdan oshmaydi", () => {
    const uz = getDictionary("uz").product.seo;
    const price = formatMoney("5040.00", "UZS", "uz-Latn-UZ");
    const meta = buildProductMeta(
      input({ name: "Shlakoblok 390×190×190", price, unit: "dona" }),
      uz,
    );
    expect(meta.title).toBe(`Shlakoblok 390×190×190 narxi — ${price} dan`);
    expect(meta.title).toContain("5 040 so'm");
    expect(meta.title.length + BRAND.length + 3).toBeLessThanOrEqual(META_TITLE_MAX);
  });

  it("narxsiz shablon: 'по запросу', narx raqami yo'q", () => {
    const meta = buildProductMeta(input({ price: null, availability: null }), ru);
    expect(meta.title).toBe("Шлакоблок 390×190×190 — цена и наличие");
    expect(meta.description).toContain("цена по запросу");
    expect(meta.description).not.toMatch(/\d\s?(UZS|сум)/);
    expect(meta.description.length).toBeGreaterThanOrEqual(120);
    expect(meta.description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
    // Narx yo'q — "Цена указана за 1 шт" gapi ham yo'q
    expect(meta.intro).not.toContain("Цена указана");
  });

  it("uzun nomda sarlavha avval narxsiz shablonga, keyin faqat nomga tushadi", () => {
    const mid = buildProductMeta(input({ name: "Гранитная плитка Kök Saroy 3 см" }), ru);
    expect(mid.title).toBe("Гранитная плитка Kök Saroy 3 см — цена и наличие");
    const longName = "Гранитная плитка Kök Saroy полированная 600×300×30 мм, сорт А";
    const long = buildProductMeta(input({ name: longName }), ru);
    expect(long.title).toBe(longName);
  });

  it("uzun nomda tavsif gaplarni tashlab 160 dan oshmaydi", () => {
    const meta = buildProductMeta(
      input({ name: "Гранитная плитка Kök Saroy полированная 600×300×30 мм, сорт А, партия 12" }),
      ru,
    );
    expect(meta.description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
    expect(meta.description).toContain("доставка по всему Узбекистану");
  });

  it("API tavsifi bo'lsa — u ishlatiladi va so'z chegarasida qisqartiriladi", () => {
    const description = "Натуральный гранит из собственного карьера. ".repeat(8);
    const meta = buildProductMeta(input({ description }), ru);
    expect(meta.description.startsWith("Натуральный гранит")).toBe(true);
    expect(meta.description.length).toBeLessThanOrEqual(155);
    expect(meta.description.endsWith("…")).toBe(true);
  });

  it("kirish matni kategoriya va birlikdan quriladi", () => {
    const meta = buildProductMeta(input(), ru);
    expect(meta.intro).toBe(
      "Шлакоблок 390×190×190 из категории «Блоки» — напрямую от производителя. Цена указана за 1 шт. Итоговая стоимость зависит от объёма заказа и расстояния доставки по Узбекистану.",
    );
    const plain = buildProductMeta(input({ category: null }), ru);
    expect(plain.intro.startsWith("Шлакоблок 390×190×190 — напрямую от производителя.")).toBe(true);
  });

  it.each(LOCALES)("%s: barcha shablonlar to'ldiriladi, 160 dan oshmaydi", (lang) => {
    const t = getDictionary(lang).product.seo;
    for (const price of [
      formatMoney("78400", "UZS", lang === "uz" ? "uz-Latn-UZ" : "ru-RU"),
      null,
    ]) {
      const meta = buildProductMeta(
        input({ name: "Bruschatka 200×100×60", price, unit: "m²", category: "Bruschatka" }),
        t,
      );
      for (const text of [meta.title, meta.description, meta.intro]) {
        expect(text).not.toMatch(/\{\w+\}/);
        expect(text).toContain("Bruschatka 200×100×60");
      }
      expect(meta.description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
      if (price) expect(meta.description).toContain(price);
    }
  });

  it("xitoycha gaplar orasida bo'shliq qolmaydi", () => {
    const meta = buildProductMeta(input({ name: "红色路面砖" }), getDictionary("zh").product.seo);
    expect(meta.description).not.toMatch(/。 /);
  });
});
