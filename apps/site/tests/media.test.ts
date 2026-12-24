import { describe, expect, it } from "vitest";

import type { SiteProfile } from "@/lib/api";
import { viewerBlock } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { fallbackImageFor, PEDESTAL, productFallbackImage } from "@/lib/media";

const ru = getDictionary("ru");
const variants = viewerBlock({}, "ru", ru).variants;

const attrs = (pairs: Record<string, unknown>) =>
  Object.entries(pairs).map(([key, raw]) => ({ key, value: raw, raw }));

const curb = { sku: "BRD-12x6x60", category: "curb", unit: "m", attributes: [] };
const paving = {
  sku: "BRS-200x100x60-GRY",
  category: "paving",
  unit: "m2",
  attributes: attrs({ color: "grey" }),
};
const block = { sku: "SHB-390", category: "blocks", unit: "pcs", attributes: [] };
const unknown = { sku: "X-1", category: "services", unit: "m2", attributes: [] };

const profile = (modules: string[]): SiteProfile => ({
  name: "Test",
  languages: ["ru"],
  default_language: "ru",
  currency: "USD",
  modules,
  site: {},
  content: {},
  client_bot: null,
  yard: false,
});

describe("kategoriya surati (mahsulot surati bo'lmaganda)", () => {
  it("bordyur → bordyur, bruschatka → bruschatka, blok → blok, noma'lum → null", () => {
    expect(fallbackImageFor(curb, variants)).toBe(PEDESTAL.curb);
    expect(fallbackImageFor(paving, variants)).toBe(PEDESTAL.paving);
    expect(fallbackImageFor(block, variants)).toBe(PEDESTAL.block);
    expect(fallbackImageFor(unknown, variants)).toBeNull();
  });

  it("o'lchamlari bor (CLS yo'q) va /media/story/ ostida", () => {
    const image = fallbackImageFor(curb, variants);
    expect(image?.src.startsWith("/media/story/")).toBe(true);
    expect(image?.width).toBeGreaterThan(0);
    expect(image?.height).toBeGreaterThan(0);
  });

  it("faqat stone_tools moduli yoqilgan kompaniyada", () => {
    expect(productFallbackImage(curb, profile(["stone_tools"]), "ru", ru)).toBe(PEDESTAL.curb);
    expect(productFallbackImage(curb, profile([]), "ru", ru)).toBeNull();
    expect(productFallbackImage(curb, null, "ru", ru)).toBeNull();
  });
});
