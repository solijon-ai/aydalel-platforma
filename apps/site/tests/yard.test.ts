import { describe, expect, it } from "vitest";

import { add, dec, div, mul, rescale, str } from "@/lib/decimal";
import { parseDimensions, type VariantSource } from "@/lib/variants";
import { calculateYard, type PricedItem } from "@/lib/yard";
import { yardOptions } from "@/lib/yardOptions";

const paver: PricedItem = {
  unit: "m2",
  dims: parseDimensions("200×100×60"),
  price: { currency: "UZS", amount: "78400.00" },
};
const curb: PricedItem = {
  unit: "m",
  dims: parseDimensions("Bordyur 10×20×80"),
  price: { currency: "UZS", amount: "54000.00" },
};

describe("decimal", () => {
  it("float'siz arifmetika", () => {
    const a = dec("0.1");
    const b = dec("0,2");
    if (!a || !b) throw new Error("parse");
    expect(str(add(a, b))).toBe("0.3");
    expect(str(rescale(mul(dec("78400.00")!, dec("105.01")!), 2), 2)).toBe("8232784.00");
    expect(str(div(dec("1")!, dec("3")!, 2, "up")!)).toBe("0.34");
    expect(str(div(dec("1")!, dec("3")!, 2)!)).toBe("0.33");
    expect(dec("abc")).toBeNull();
  });
});

describe("calculateYard", () => {
  it("uzunlik × eni: maydon, zaxira, dona, bordyur, narx", () => {
    const out = calculateYard({ mode: "sides", length: "10", width: "8", waste: "5", paver, curb });
    if (!out.ok) throw new Error(out.error);
    const r = out.result;
    expect(r.netArea).toBe("80");
    expect(r.orderArea).toBe("84");
    expect(r.piecesPerM2).toBe("50");
    expect(r.paverPieces).toBe("4200");
    expect(r.paverThicknessCm).toBe("6");
    expect(r.perimeter).toBe("36");
    expect(r.perimeterAuto).toBe(true);
    // 36 m / 0,8 m = 45 dona → 36 m
    expect(r.curbPieces).toBe("45");
    expect(r.curbMetres).toBe("36");
    expect(r.paverCost).toEqual({ currency: "UZS", amount: "6585600.00" });
    expect(r.curbCost).toEqual({ currency: "UZS", amount: "1944000.00" });
    expect(r.total).toEqual({ currency: "UZS", amount: "8529600.00" });
    // 45 × 800 × (100×200) mm³ = 0,72 m³ → 6 sm qalinlikda 12 m² → 84 + 12
    expect(r.weightArea).toBe("96");
    expect(r.weightIncludesCurb).toBe(true);
  });

  it("maydon rejimi: perimetr qo'lda, yuqoriga yaxlitlash", () => {
    const out = calculateYard({
      mode: "area",
      area: "12,5",
      perimeter: "1",
      waste: "7",
      paver: { ...paver, dims: parseDimensions("300×300×60") },
      curb: { ...curb, dims: parseDimensions("Bordyur 10×20×80") },
    });
    if (!out.ok) throw new Error(out.error);
    // 12,5 × 1,07 = 13,375 → 13,38
    expect(out.result.orderArea).toBe("13.38");
    // 13,38 / 0,09 = 148,67 → 149
    expect(out.result.paverPieces).toBe("149");
    expect(out.result.piecesPerM2).toBe("11.11");
    // 1 m / 0,8 → 2 dona → 1,6 m
    expect(out.result.curbPieces).toBe("2");
    expect(out.result.curbMetres).toBe("1.6");
    expect(out.result.perimeterAuto).toBe(false);
  });

  it("narxsiz bordyur — jami yo'q, plitka narxi bor", () => {
    const out = calculateYard({
      mode: "sides",
      length: "4",
      width: "3",
      waste: "0",
      paver,
      curb: { ...curb, price: null },
    });
    if (!out.ok) throw new Error(out.error);
    expect(out.result.paverCost?.amount).toBe("940800.00");
    expect(out.result.curbCost).toBeNull();
    expect(out.result.total).toBeNull();
  });

  it("noto'g'ri kiritma", () => {
    expect(calculateYard({ mode: "area", area: "0", waste: "5", paver })).toEqual({
      ok: false,
      error: "area",
    });
    expect(calculateYard({ mode: "sides", length: "5", width: "x", waste: "5", paver })).toEqual({
      ok: false,
      error: "width",
    });
    expect(calculateYard({ mode: "area", area: "10", waste: "90", paver })).toEqual({
      ok: false,
      error: "waste",
    });
    expect(
      calculateYard({ mode: "area", area: "10", waste: "5", paver: { ...paver, dims: null } }),
    ).toEqual({ ok: false, error: "paver_size" });
  });
});

describe("yardOptions", () => {
  const product = (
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

  it("bruschatka oilalari va bordyurlar katalogdan (o'lchami bor mahsulotlar)", () => {
    const { pavers, curbs } = yardOptions(
      [
        product("SHB-390", "Shlakoblok 390×190×190", "blocks", "pcs", "5040.00"),
        product("BRS-200x100x60-RED", "Qizil bruschatka 200×100×60", "paving", "m2", "78400.00"),
        product("BRS-200x100x60-WHT", "Oq bruschatka 200×100×60", "paving", "m2"),
        product("BRD-10x20x80", "Bordyur 10×20×80", "curb", "m", "54000.00"),
        product("X-1", "Plitka", "paving", "m2", "1.00"),
      ],
      "USD",
    );
    expect(pavers.map((f) => [f.name, f.variants.map((v) => v.sku)])).toEqual([
      ["Bruschatka", ["BRS-200x100x60-RED", "BRS-200x100x60-WHT"]],
    ]);
    expect(pavers[0]?.variants[0]?.price).toEqual({ currency: "UZS", amount: "78400.00" });
    expect(pavers[0]?.variants[1]?.price).toBeNull();
    expect(curbs.map((c) => c.sku)).toEqual(["BRD-10x20x80"]);
  });

  it("bo'sh katalog", () => {
    expect(yardOptions([], "USD")).toEqual({ pavers: [], curbs: [] });
  });
});
