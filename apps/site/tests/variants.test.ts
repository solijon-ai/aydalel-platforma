import { describe, expect, it } from "vitest";

import {
  curbGeometry,
  groupFamilies,
  parseDimensions,
  pickVariant,
  piecesPerM2,
  productDimensions,
  type VariantSource,
} from "@/lib/variants";

const p = (
  sku: string,
  name: string,
  category: string,
  unit: string,
  price?: string,
): VariantSource => ({
  sku,
  name,
  category,
  categoryName: null,
  unit,
  attributes: [],
  price_from: price ? { UZS: price } : {},
  photos: [],
});

/** Jonli katalog tuzilishi (2026-12): atributsiz, rang va o'lcham — nom va SKU'da. */
const UZ = [
  p("SHB-390", "Shlakoblok 390×190×190", "blocks", "pcs", "5040.00"),
  p("BRS-200x100x60-RED", "Qizil bruschatka 200×100×60", "paving", "m2", "78400.00"),
  p("BRS-200x100x60-WHT", "Oq bruschatka 200×100×60", "paving", "m2", "84000.00"),
  p("BRS-200x100x60-BLK", "Qora bruschatka 200×100×60", "paving", "m2", "78400.00"),
  p("BRS-200x100x60-GRY", "Kulrang bruschatka 200×100×60", "paving", "m2", "78400.00"),
  p("BRS-400x200x60-WHT", "Oq bruschatka 400×200×60", "paving", "m2", "84000.00"),
  p("BRS-400x200x60-RED", "Qizil bruschatka 400×200×60", "paving", "m2", "78400.00"),
  p("BRS-400x200x60-GRY", "Kulrang bruschatka 400×200×60", "paving", "m2", "78400.00"),
  p(
    "BRS-300x300x60-YEL",
    "Sariq bruschatka 300×300×60 (ko'chma g'isht)",
    "paving",
    "m2",
    "84000.00",
  ),
  p("BRD-12x6x60", "Bordyur 12×6×60", "curb", "m", "39000.00"),
  p("BRD-10x20x80", "Bordyur 10×20×80", "curb", "m", "54000.00"),
  p("BRD-20x30x80", "Bordyur 20×30×80", "curb", "m", "84000.00"),
  p("DSP-16", "DSP (LDSP) fanera 1200×2444 mm, 16 mm", "boards", "pcs"),
  p("DSP-18", "DSP (LDSP) fanera 1200×2444 mm, 18 mm", "boards", "pcs"),
];

describe("parseDimensions", () => {
  it("birliksiz katta son — mm, kichik — sm (taxmin)", () => {
    expect(parseDimensions("Qizil bruschatka 200×100×60")).toMatchObject({
      mm: [200, 100, 60],
      assumedUnit: true,
      label: "200×100×60",
    });
    expect(parseDimensions("Bordyur 12×6×60")?.mm).toEqual([120, 60, 600]);
  });

  it("aniq birlik va SKU ko'rinishi", () => {
    expect(parseDimensions("1200×2444 mm")).toMatchObject({ mm: [1200, 2444], assumedUnit: false });
    expect(parseDimensions("10x20x80 sm")?.mm).toEqual([100, 200, 800]);
    expect(parseDimensions("Shlakoblok")).toBeNull();
  });

  it("atributdagi mm ustun turadi", () => {
    const product = {
      ...p("X-1", "Plitka 200×100×60", "paving", "m2"),
      attributes: [
        { key: "length_mm", value: 210, raw: 210 },
        { key: "width_mm", value: 105, raw: 105 },
        { key: "thickness_mm", value: 80, raw: 80 },
      ],
    };
    expect(productDimensions(product)).toMatchObject({ mm: [210, 105, 80], assumedUnit: false });
  });
});

describe("groupFamilies", () => {
  const families = groupFamilies(UZ);
  const byName = (name: string) => families.find((f) => f.name === name);

  it("rang va o'lcham variantlari bitta oilaga", () => {
    expect(families.map((f) => [f.name, f.variants.length])).toEqual([
      ["Shlakoblok 390×190×190", 1],
      ["Bruschatka", 8],
      ["Bordyur", 3],
      ["DSP fanera", 2],
    ]);
  });

  it("bruschatka: ranglar (namuna rangi bilan) va o'lchamlar", () => {
    const paving = byName("Bruschatka");
    expect(paving?.colors.map((c) => c.label)).toEqual(["Qizil", "Oq", "Qora", "Kulrang", "Sariq"]);
    expect(paving?.colors.every((c) => /^#[0-9a-f]{6}$/.test(c.hex))).toBe(true);
    expect(paving?.sizes.map((s) => s.label)).toEqual(["200×100×60", "400×200×60", "300×300×60"]);
    const yellow = paving?.variants.find((v) => v.product.sku.endsWith("YEL"));
    expect(yellow?.note).toBe("ko'chma g'isht");
    expect(yellow?.label).toBe("Sariq · 300×300×60");
  });

  it("bordyur: rangsiz, faqat o'lcham", () => {
    const curb = byName("Bordyur");
    expect(curb?.colors).toEqual([]);
    expect(curb?.sizes.map((s) => s.label)).toEqual(["12×6×60", "10×20×80", "20×30×80"]);
  });

  it("o'lchami bir xil oila — nomdagi farq (qalinlik)", () => {
    const dsp = byName("DSP fanera");
    expect(dsp?.sizes).toEqual([]);
    expect(dsp?.variants.map((v) => v.label)).toEqual(["16 mm", "18 mm"]);
  });

  it("ruscha nomlar: rang so'zi bosh harf bilan", () => {
    const ru = groupFamilies([
      p("BRS-200x100x60-RED", "Брусчатка красная 200×100×60", "paving", "m2"),
      p("BRS-200x100x60-WHT", "Брусчатка белая 200×100×60", "paving", "m2"),
    ]);
    expect(ru[0]?.name).toBe("Брусчатка");
    expect(ru[0]?.colors.map((c) => c.label)).toEqual(["Красная", "Белая"]);
  });

  it("tanlov: rang + o'lcham, yo'q kombinatsiyada eng yaqini", () => {
    const paving = byName("Bruschatka");
    if (!paving) throw new Error("no family");
    expect(pickVariant(paving, { colorKey: "red", sizeKey: "400x200x60" })?.product.sku).toBe(
      "BRS-400x200x60-RED",
    );
    // Qora faqat 200×100 da bor
    expect(pickVariant(paving, { colorKey: "blk", sizeKey: "400x200x60" })?.product.sku).toBe(
      "BRS-200x100x60-BLK",
    );
  });

  it("bo'sh katalog", () => {
    expect(groupFamilies([])).toEqual([]);
  });
});

describe("geometriya", () => {
  it("1 m² dagi dona va bordyur uzunligi", () => {
    expect(piecesPerM2(parseDimensions("200×100×60"))).toBe(50);
    expect(piecesPerM2(parseDimensions("300×300×60"))).toBeCloseTo(11.111, 3);
    expect(curbGeometry(parseDimensions("Bordyur 10×20×80"))).toEqual({
      lengthMm: 800,
      sectionMm2: 20000,
    });
  });
});
