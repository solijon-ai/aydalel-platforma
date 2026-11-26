import { describe, expect, it } from "vitest";

import {
  missingPriceReason,
  normalizeArea,
  requestCalculation,
  vehicleLabel,
} from "@/lib/calculator";
import { storyBlock, viewerBlock } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n/locales";
import { HERO_SIZES, pedestalFor, photoSrc, photoSrcSet, photoWidth } from "@/lib/media";
import {
  clamp,
  easeInOut,
  finishPreset,
  graniteLook,
  luminance,
  mixParams,
  smoothstep,
  stoneSurface,
} from "@/lib/stone";

const uz = getDictionary("uz");
const variants = viewerBlock({}, "uz", uz).variants;

const attrs = (pairs: Record<string, unknown>) =>
  Object.entries(pairs).map(([key, raw]) => ({ key, value: raw, raw }));

describe("matematika", () => {
  it("clamp, smoothstep va easeInOut chegaralari", () => {
    expect(clamp(-1)).toBe(0);
    expect(clamp(2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5);
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    expect(easeInOut(0.25)).toBeLessThan(0.25);
  });
});

describe("rang → haqiqiy tekstura", () => {
  it("qorong'i rang — qora granit, och — ko'k-kulrang", () => {
    expect(luminance("#000000")).toBe(0);
    expect(luminance("#ffffff")).toBeCloseTo(1);
    expect(graniteLook("#22252a").texture).toBe("bd");
    expect(graniteLook("#7d8a96").texture).toBe("ks");
    expect(graniteLook("#b8b2a8").texture).toBe("ks");
  });

  it("standart variant teksturaga yaqin (tus ≈ 1), och variant — ochroq", () => {
    const ks = graniteLook("#85929e").tint;
    ks.forEach((c) => expect(c).toBeCloseTo(1, 2));
    const light = graniteLook("#b8b2a8").tint;
    expect(light[0]).toBeGreaterThan(1.1);
    light.forEach((c) => {
      expect(c).toBeGreaterThanOrEqual(0.6);
      expect(c).toBeLessThanOrEqual(1.6);
    });
  });
});

describe("mahsulot → namuna yuzasi va surat", () => {
  it("bruschatka, qora granit, bordyur, noma'lum", () => {
    const paving = {
      sku: "BR",
      category: "paving",
      unit: "m2",
      attributes: attrs({ stone_type: "kok_saroy" }),
    };
    const black = {
      sku: "BD",
      category: "granite",
      unit: "m2",
      attributes: attrs({ stone_type: "black_diamond", finish: "polished" }),
    };
    const curb = {
      sku: "C",
      category: "curb",
      unit: "m",
      attributes: attrs({ stone_type: "kok_saroy" }),
    };
    const block = { sku: "S", category: "blocks", unit: "pcs", attributes: attrs({ size: "390" }) };
    expect(stoneSurface(paving, variants).kind).toBe("paving");
    expect(stoneSurface(black, variants)).toMatchObject({ kind: "bd", gloss: true, filter: "" });
    expect(stoneSurface(curb, variants)).toMatchObject({ kind: "plain", matched: true });
    expect(stoneSurface(block, variants)).toMatchObject({ kind: "plain", matched: false });

    expect(pedestalFor(paving, variants)).toBe("paving");
    expect(pedestalFor(black, variants)).toBe("bd");
    expect(pedestalFor(curb, variants)).toBe("curb");
    expect(pedestalFor(block, variants)).toBe("block");
    expect(pedestalFor({ ...curb, sku: "P", category: "granite" }, variants)).toBe("strip");
    expect(
      pedestalFor({ sku: "Z", category: "other", unit: "m2", attributes: [] }, variants),
    ).toBeNull();
    const ks = (extra: Record<string, string>) => ({
      sku: "K",
      category: "granite",
      unit: "m2",
      attributes: attrs({ stone_type: "kok_saroy", ...extra }),
    });
    expect(pedestalFor(ks({ finish: "polished" }), variants)).toBe("ks");
    expect(pedestalFor(ks({ finish: "flamed" }), variants)).toBe("ksFlamed");
    expect(pedestalFor(ks({ grade: "b", finish: "flamed" }), variants)).toBe("grade");
  });

  it("nom bo'yicha moslash, B nav va termo — ochroq (filter)", () => {
    const byName = {
      sku: "X",
      attributes: [{ key: "stone_type", value: "Ko'k saroy", raw: "x" }],
    };
    expect(stoneSurface(byName, variants).kind).toBe("ks");
    const b = stoneSurface(
      {
        sku: "B",
        unit: "m2",
        attributes: attrs({ stone_type: "kok_saroy", grade: "b", finish: "flamed" }),
      },
      variants,
    );
    expect(b.gloss).toBe(false);
    expect(b.filter).toContain("brightness");
  });
});

describe("suratlar", () => {
  it("srcset ikki kenglikda, hero telefonda 1200 px", () => {
    expect(photoSrcSet("export")).toBe(
      "/media/story/export-800.webp 800w, /media/story/export-1376.webp 1376w",
    );
    expect(photoSrcSet("craftsman")).toBe(
      "/media/story/craftsman-800.webp 800w, /media/story/craftsman-1376.webp 1376w",
    );
    expect(photoSrc("craftsman")).toBe("/media/story/craftsman-800.webp");
    expect(photoSrc("export", 1376)).toBe("/media/story/export-1376.webp");
    expect(photoSrc("export", 999)).toBe("/media/story/export-800.webp");
    expect(photoWidth("craftsman")).toBe(1376);
    expect(HERO_SIZES).toContain("(max-width: 767px)");
  });
});

describe("ishlov (PBR)", () => {
  it("ishlovlar orasida silliq o'tish", () => {
    const polished = finishPreset("polished");
    const flamed = finishPreset("flamed");
    expect(mixParams(polished, flamed, 0)).toEqual(polished);
    const end = mixParams(polished, flamed, 1);
    expect(end.roughness).toBeCloseTo(flamed.roughness);
    expect(end.clearcoat).toBeCloseTo(flamed.clearcoat);
    const half = mixParams(polished, flamed, 0.5);
    expect(half.roughness).toBeCloseTo((polished.roughness + flamed.roughness) / 2);
  });

  it("noma'lum ishlov — arralangan", () => {
    expect(finishPreset("x")).toEqual(finishPreset("sawn"));
    expect(finishPreset("polished").roughness).toBeLessThan(finishPreset("honed").roughness);
  });
});

describe("hikoya kontenti va kalkulyator", () => {
  it("bosqichlar soni doim lug'atdagidek, matn almashtiriladi", () => {
    const story = storyBlock(
      { "home.story": { title: "Yangi", items: [{ title: "Kon!" }, 5] } },
      "uz",
      uz,
    );
    expect(story.title).toBe("Yangi");
    expect(story.stages).toHaveLength(uz.story.stages.length);
    expect(story.stages[0]).toEqual({ title: "Kon!", text: uz.story.stages[0]?.text });
    expect(story.stages[1]).toEqual(uz.story.stages[1]);
  });

  it("har tilda har bosqich kadri uchun alt matn bor", () => {
    for (const lang of LOCALES) {
      const dict = getDictionary(lang);
      expect(dict.story.alts).toHaveLength(dict.story.stages.length);
      dict.story.alts.forEach((alt) => expect(alt.trim().length).toBeGreaterThan(5));
      expect(dict.products.featuredAlt).toContain("{name}");
      expect(dict.products.sampleAlt).toContain("{name}");
    }
  });

  it("maydon normallashtiriladi", () => {
    expect(normalizeArea(" 12,5 ")).toBe("12.5");
    expect(normalizeArea("1 200")).toBe("1200");
    expect(normalizeArea("1 200,5")).toBe("1200.5");
    expect(normalizeArea("1000000")).toBe("1000000");
    expect(normalizeArea("0")).toBeNull();
    expect(normalizeArea("0,0")).toBeNull();
    expect(normalizeArea("-5")).toBeNull();
    expect(normalizeArea("")).toBeNull();
    expect(normalizeArea("abc")).toBeNull();
    expect(normalizeArea("12.5.1")).toBeNull();
    expect(normalizeArea("1,234.5")).toBeNull();
    expect(normalizeArea("1000001")).toBeNull(); // API chegarasidan katta
  });

  it("noto'g'ri maydon — so'rov yuborilmaydi, alohida holat qaytadi", async () => {
    expect(await requestCalculation({ area: "0", thickness: "3" })).toEqual({
      status: "invalid_area",
    });
    expect(await requestCalculation({ area: "yuz", thickness: "3" })).toEqual({
      status: "invalid_area",
    });
  });

  it("mashina kodi lug'atdagi nomga o'giriladi, notanish kod o'zicha qoladi", () => {
    for (const lang of LOCALES) {
      const names = getDictionary(lang).calculator.vehicleNames;
      expect(vehicleLabel("kamaz", names)).toBe(names.kamaz);
      expect(vehicleLabel("KAMAZ", names)).toBe(names.kamaz);
      expect(vehicleLabel("isuzu", names)).toBe(names.isuzu);
      expect(vehicleLabel("fura", names)).toBe(names.fura);
      // Tenant o'zi qo'shgan mashina turi — kodi ko'rsatiladi
      expect(vehicleLabel("gazel", names)).toBe("gazel");
      expect(vehicleLabel(null, names)).toBeNull();
      expect(vehicleLabel("  ", names)).toBeNull();
    }
    expect(vehicleLabel("kamaz", getDictionary("en").calculator.vehicleNames)).not.toBe("kamaz");
  });

  it("narx yo'qligining sababi: mahsulot tanlanmagan yoki narx so'rov bo'yicha", () => {
    expect(missingPriceReason("")).toBe("choose_product");
    expect(missingPriceReason(null)).toBe("choose_product");
    expect(missingPriceReason("  ")).toBe("choose_product");
    expect(missingPriceReason("GR-KS-3")).toBe("on_request");
  });
});
