import { describe, expect, it } from "vitest";

import { normalizeArea } from "@/lib/calculator";
import { storyBlock, viewerBlock } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import {
  createRng,
  granitePlan,
  hashString,
  mixHex,
  paletteFrom,
  pavingLayout,
  stoneLook,
  storyFrame,
} from "@/lib/stone";

const uz = getDictionary("uz");

describe("barqaror tasodif va granit rejasi", () => {
  it("bir xil seed — bir xil ketma-ketlik, qiymatlar [0, 1) ichida", () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 50 }, a);
    expect(Array.from({ length: 50 }, b)).toEqual(seqA);
    expect(seqA.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(Array.from({ length: 5 }, createRng(43))).not.toEqual(seqA.slice(0, 5));
  });

  it("granit rejasi deterministik, donalar tekstura ichida boshlanadi", () => {
    const spec = { seed: 7, size: 128, grain: 3, palette: paletteFrom("#6e7f8d", "#2a323b") };
    const first = granitePlan(spec);
    expect(granitePlan(spec)).toEqual(first);
    expect(first.grains.length).toBeGreaterThan(500);
    for (const grain of first.grains.slice(0, 200)) {
      expect(grain.points.length % 2).toBe(0);
      expect(grain.alpha).toBeGreaterThan(0);
      expect(grain.alpha).toBeLessThanOrEqual(1);
    }
    expect(granitePlan({ ...spec, seed: 8 })).not.toEqual(first);
  });

  it("rang aralashtirish va xesh", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixHex("#123456", "#ffffff", 0)).toBe("#123456");
    expect(hashString("KS-3-P")).toBe(hashString("KS-3-P"));
    expect(hashString("KS-3-P")).not.toBe(hashString("KS-2-F"));
  });
});

describe("mahsulot → tosh ko'rinishi", () => {
  const variants = viewerBlock({}, "uz", uz).variants;

  it("stone_type kodi yoki nomi bo'yicha variant", () => {
    const byCode = stoneLook(
      { sku: "A", attributes: [{ key: "stone_type", value: "Ko'k saroy", raw: "kok_saroy" }] },
      variants,
    );
    expect(byCode.color).toBe(variants[0]?.color);
    const byName = stoneLook(
      { sku: "B", attributes: [{ key: "stone_type", value: "Black Diamond", raw: "x" }] },
      variants,
    );
    expect(byName.color).toBe(variants[1]?.color);
  });

  it("B nav ochroq, noma'lum — neytral", () => {
    const a = stoneLook(
      { sku: "A", attributes: [{ key: "stone_type", value: "", raw: "kok_saroy" }] },
      variants,
    );
    const b = stoneLook(
      {
        sku: "A",
        attributes: [
          { key: "stone_type", value: "", raw: "kok_saroy" },
          { key: "grade", value: "B nav", raw: "b" },
        ],
      },
      variants,
    );
    expect(b.color).not.toBe(a.color);
    expect(stoneLook({ sku: "Z", attributes: [] }, variants).color).toBe("#9a978f");
  });
});

describe("hikoya bosqichlari (scroll → sahna)", () => {
  it("chegaralar va bosqich markazlari", () => {
    expect(storyFrame(-1, 5)).toEqual({ x: 0, s: 0, index: 0 });
    expect(storyFrame(2, 5)).toEqual({ x: 4, s: 4, index: 4 });
    // 3-bosqich markazi: (2 + 0.5) / 5
    const mid = storyFrame(0.5, 5);
    expect(mid.x).toBeCloseTo(2);
    expect(mid.s).toBeCloseTo(2);
    expect(mid.index).toBe(2);
  });

  it("bosqich o'rtasida sahna to'xtab turadi, o'tishda monoton", () => {
    const near = storyFrame((2.15 + 0.5) / 5, 5);
    expect(near.s).toBe(2);
    let previous = -1;
    for (let p = 0; p <= 1; p += 0.01) {
      const { s } = storyFrame(p, 5);
      expect(s).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = s;
    }
  });

  it("reduced motion — faqat butun bosqichlar", () => {
    const frame = storyFrame(0.37, 5, true);
    expect(Number.isInteger(frame.s)).toBe(true);
    expect(frame.s).toBe(frame.index);
    expect(frame.x).toBe(frame.index);
  });
});

describe("yotqizish sxemasi", () => {
  it("yugurik sxema maydonni to'liq qoplaydi", () => {
    const tiles = pavingLayout(6, 10, 60, 30, 4, 6);
    const area = tiles.reduce((sum, t) => sum + t.w * t.h, 0);
    expect(area).toBe(6 * 60 * 10 * 30);
    // juft qatorlar 6 ta, toq qatorlar 7 ta (chetlari yarim plitka)
    expect(tiles.length).toBe(5 * 6 + 5 * 7);
    expect(tiles.some((t) => t.inner)).toBe(true);
    expect(tiles.some((t) => !t.inner)).toBe(true);
    expect(tiles.every((t) => t.order >= 0 && t.order <= 1)).toBe(true);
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

  it("maydon normallashtiriladi", () => {
    expect(normalizeArea(" 12,5 ")).toBe("12.5");
    expect(normalizeArea("0")).toBeNull();
    expect(normalizeArea("abc")).toBeNull();
  });
});
