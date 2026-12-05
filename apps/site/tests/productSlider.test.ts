import { describe, expect, it } from "vitest";

import { familyLead } from "@/lib/productSlider";
import { groupFamilies, type VariantSource } from "@/lib/variants";

const p = (
  sku: string,
  name: string,
  prices: Record<string, string>,
  photos: string[] = [],
): VariantSource => ({
  sku,
  name,
  category: "paving",
  categoryName: null,
  unit: "m2",
  attributes: [],
  price_from: prices,
  photos,
});

describe("familyLead", () => {
  it("eng arzon variant va suratli variant", () => {
    const [family] = groupFamilies([
      p("BRS-200x100x60-WHT", "Oq bruschatka 200×100×60", { UZS: "84000.00" }),
      p("BRS-200x100x60-RED", "Qizil bruschatka 200×100×60", { UZS: "78400.00" }),
      p("BRS-200x100x60-GRY", "Kulrang bruschatka 200×100×60", { UZS: "80000.00" }, ["a.jpg"]),
    ]);
    expect(family?.variants).toHaveLength(3);
    const lead = familyLead(family!, "UZS");
    expect(family!.variants[lead.cheapest!]?.product.sku).toBe("BRS-200x100x60-RED");
    expect(family!.variants[lead.cover]?.product.sku).toBe("BRS-200x100x60-GRY");
  });

  it("surat yo'q — eng arzoni; narx yo'q — birinchisi", () => {
    const [priced] = groupFamilies([
      p("BRS-400x200x60-WHT", "Oq bruschatka 400×200×60", { UZS: "84000.00" }),
      p("BRS-400x200x60-RED", "Qizil bruschatka 400×200×60", { UZS: "78400.00" }),
    ]);
    const lead = familyLead(priced!, "UZS");
    expect(lead.cover).toBe(lead.cheapest);
    const [bare] = groupFamilies([p("X-1", "Tosh", {})]);
    expect(familyLead(bare!, "UZS")).toEqual({ cheapest: null, cover: 0 });
  });

  it("turli valyutalar solishtirilmaydi — asosiy valyutadagisi", () => {
    const [family] = groupFamilies([
      p("BRS-200x100x60-WHT", "Oq bruschatka 200×100×60", { USD: "7.00" }),
      p("BRS-200x100x60-RED", "Qizil bruschatka 200×100×60", { UZS: "78400.00" }),
    ]);
    const lead = familyLead(family!, "UZS");
    expect(family!.variants[lead.cheapest!]?.product.sku).toBe("BRS-200x100x60-RED");
  });
});
