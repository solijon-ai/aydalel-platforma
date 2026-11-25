import { describe, expect, it } from "vitest";

import { normalizeArea } from "@/lib/calculator";
import { storyBlock, viewerBlock } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n/locales";
import { HERO_SIZES, pedestalFor, photoSrc, photoSrcSet, photoWidth } from "@/lib/media";
import {
  cinemaFrame,
  clamp,
  easeInOut,
  finishAt,
  finishPreset,
  graniteLook,
  layerState,
  luminance,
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
    expect(photoSrcSet("quarry")).toBe(
      "/media/story/quarry-1200.webp 1200w, /media/story/quarry-2400.webp 2400w",
    );
    expect(photoSrcSet("house")).toBe(
      "/media/story/house-800.webp 800w, /media/story/house-1376.webp 1376w",
    );
    expect(photoSrc("hero-granite")).toBe("/media/story/hero-granite-1200.webp");
    expect(photoSrc("export", 999)).toBe("/media/story/export-800.webp");
    expect(photoWidth("finishes")).toBe(1376);
    expect(HERO_SIZES).toContain("(max-width: 767px)");
  });
});

describe("kino sahnasi (scroll → kadr)", () => {
  const weights = [1, 1, 2, 1.5, 1];

  it("chegaralar", () => {
    expect(cinemaFrame(-1, weights)).toEqual({ stage: 0, dwell: 0, wipe: 0, index: 0 });
    const end = cinemaFrame(2, weights);
    expect(end.stage).toBe(4);
    expect(end.dwell).toBe(1);
    expect(end.wipe).toBe(0);
    expect(cinemaFrame(0.5, [])).toEqual({ stage: 0, dwell: 0, wipe: 0, index: 0 });
  });

  it("bosqich + parda uzluksiz va monoton", () => {
    let previous = 0;
    for (let p = 0; p <= 1.0001; p += 0.002) {
      const f = cinemaFrame(p, weights, 0.6);
      const position = f.stage + (f.wipe > 0 ? f.wipe : 0);
      expect(position).toBeGreaterThanOrEqual(previous - 1e-9);
      expect(position - previous).toBeLessThan(0.2);
      previous = position;
      expect(f.index === f.stage || f.index === f.stage + 1).toBe(true);
    }
  });

  it("o'tish paytida turish tugagan, matn yarmidan keyin almashadi", () => {
    // jami = 6.5 + 4 × 0.6 = 8.9; 1-o'tishning o'rtasi: 1 + 0.3
    const f = cinemaFrame(1.3 / 8.9, weights, 0.6);
    expect(f.stage).toBe(0);
    expect(f.dwell).toBe(1);
    expect(f.wipe).toBeCloseTo(0.5, 5);
    const later = cinemaFrame(1.45 / 8.9, weights, 0.6);
    expect(later.index).toBe(1);
  });

  it("reduced motion — faqat butun bosqichlar", () => {
    for (let p = 0; p <= 1; p += 0.05) {
      const f = cinemaFrame(p, weights, 0.6, true);
      expect(f.wipe).toBe(0);
      expect(f.dwell).toBe(0);
      expect(f.index).toBe(f.stage);
    }
  });

  it("qatlam holati: kirish pardasi, itarilish, qorayish", () => {
    const entering = layerState({ stage: 1, dwell: 1, wipe: 0.25, index: 1 }, 2, 3);
    expect(entering).toMatchObject({ visible: true, reveal: 0.25 });
    expect(entering.scale).toBeGreaterThan(1);
    expect(layerState({ stage: 0, dwell: 1, wipe: 0, index: 0 }, 2, 3).visible).toBe(false);
    expect(layerState({ stage: 2, dwell: 0.5, wipe: 0, index: 2 }, 2, 3)).toMatchObject({
      reveal: 1,
      scale: 1,
      dim: 0,
    });
    const leaving = layerState({ stage: 3, dwell: 1, wipe: 0.5, index: 4 }, 2, 3, false);
    expect(leaving.dim).toBeCloseTo(0.35);
    expect(leaving.scale).toBeCloseTo(1.04);
    expect(layerState({ stage: 4, dwell: 0, wipe: 0, index: 4 }, 2, 3).visible).toBe(false);
  });
});

describe("ishlov (PBR)", () => {
  it("silliqlangan → termo → matlangan", () => {
    const start = finishAt(0);
    expect(start.index).toBe(0);
    expect(start.params.roughness).toBeCloseTo(0.06);
    expect(start.params.clearcoat).toBe(1);
    const middle = finishAt(0.5);
    expect(middle.index).toBe(1);
    expect(middle.params.roughness).toBeCloseTo(0.85);
    expect(middle.params.clearcoat).toBe(0);
    const end = finishAt(1);
    expect(end.index).toBe(2);
    expect(end.params.roughness).toBeCloseTo(0.45);
    let previous = 0;
    for (let t = 0; t <= 0.5; t += 0.01) {
      const r = finishAt(t).params.roughness;
      expect(r).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = r;
    }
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
    expect(normalizeArea("0")).toBeNull();
    expect(normalizeArea("abc")).toBeNull();
  });
});
