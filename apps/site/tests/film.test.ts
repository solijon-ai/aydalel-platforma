import { describe, expect, it } from "vitest";

import {
  coverRect,
  densityStep,
  filmFrameSrc,
  frameAt,
  FILM_TIER_STEP,
  filmAutoStart,
  filmTier,
  HOUSE_FILM,
  loadOrder,
  markerOpacity,
  markerPoint,
  nearestLoaded,
  pickWidth,
  sketchCount,
  remap,
  stageRect,
  viewerAutoLoad,
} from "@/lib/film";

describe("scroll film", () => {
  it("kadr manzili: 1 dan, uch xonali", () => {
    expect(filmFrameSrc("float", 1280, 0)).toBe("/media/film/float/1280/001.webp");
    expect(filmFrameSrc("float", 960, 41)).toBe("/media/film/float/960/042.webp");
  });

  it("kenglik tanlash: ekranga yetadigan eng kichigi", () => {
    expect(pickWidth([960, 1280], 375, 2)).toBe(960);
    expect(pickWidth([960, 1280], 1440, 1)).toBe(1280);
    expect(pickWidth([960, 1280], 2560, 2)).toBe(1280);
  });

  it("scroll → kadr o'rni chegaralarda", () => {
    expect(frameAt(-1, 100)).toBe(0);
    expect(frameAt(0.5, 101)).toBe(50);
    expect(frameAt(2, 100)).toBe(99);
    expect(frameAt(0.5, 1)).toBe(0);
  });

  it("yuklash tartibi: avval siyrak eskiz, keyin hammasi, takrorsiz", () => {
    const order = loadOrder(20);
    expect(order.slice(0, 3)).toEqual([0, 8, 16]);
    expect(new Set(order).size).toBe(20);
    expect([...order].sort((a, b) => a - b)).toEqual([...Array(20).keys()]);
    expect(loadOrder(0)).toEqual([]);
  });

  it("eskiz bosqichi oxirgi kadrni ham o'z ichiga oladi (yakuniy holat aniq)", () => {
    expect(loadOrder(20).slice(0, sketchCount(20))).toEqual([0, 8, 16, 19]);
    expect(sketchCount(17)).toBe(3); // 0, 8, 16 — oxirgisi allaqachon eskizda
    expect(loadOrder(17).slice(0, 3)).toEqual([0, 8, 16]);
    expect(sketchCount(291)).toBe(38);
    expect(sketchCount(0)).toBe(0);
  });

  it("zichlik darajasi: lite — har 2-kadr, sketch — faqat eskiz", () => {
    const lite = loadOrder(291, FILM_TIER_STEP.lite);
    expect(lite).toHaveLength(146);
    expect(lite.every((i) => i % 2 === 0)).toBe(true);
    const sketch = loadOrder(291, FILM_TIER_STEP.sketch);
    expect(sketch).toHaveLength(sketchCount(291));
    expect(sketch.at(-1)).toBe(290);
    expect(loadOrder(291, FILM_TIER_STEP.full)).toHaveLength(291);
  });

  it("qurilma darajasi: tejash/sekin tarmoq/harakatni kamaytirish — eskiz; kuchsiz telefon — lite", () => {
    expect(filmTier({})).toBe("full");
    expect(filmTier({ cores: 4, narrow: false })).toBe("full"); // 4 yadroli kompyuter
    expect(filmTier({ saveData: true })).toBe("sketch");
    expect(filmTier({ reducedMotion: true })).toBe("sketch");
    expect(filmTier({ effectiveType: "2g" })).toBe("sketch");
    expect(filmTier({ effectiveType: "3g" })).toBe("lite");
    expect(filmTier({ memoryGb: 4 })).toBe("lite");
    expect(filmTier({ cores: 4, narrow: true })).toBe("lite");
    // Kuchli telefon ham — `lite` (decode va trafik ikki baravar kam)
    expect(filmTier({ cores: 8, narrow: true, memoryGb: 8, effectiveType: "4g" })).toBe("lite");
  });

  it("aloqa tezligi (downlink): '4g' ko'rsatilsa ham sekin aloqa eskiz/lite oladi", () => {
    // O'lchovda ko'rilgan holat: effectiveType "4g", downlink 0,45 Mbit/s
    expect(filmTier({ effectiveType: "4g", downlinkMbps: 0.45 })).toBe("sketch");
    expect(filmTier({ effectiveType: "4g", downlinkMbps: 1.5 })).toBe("lite");
    expect(filmTier({ effectiveType: "4g", downlinkMbps: 10 })).toBe("full");
    // Noma'lum yoki noto'g'ri qiymat — e'tiborga olinmaydi
    expect(filmTier({ downlinkMbps: 0 })).toBe("full");
    expect(filmTier({ downlinkMbps: Number.NaN })).toBe("full");
    expect(viewerAutoLoad({ downlinkMbps: 1.5 })).toBe(false);
  });

  it("jimlikda film o'zi yuklanmaydi — faqat kompyuterda yaxshi aloqada (eskiz)", () => {
    expect(filmAutoStart("full")).toBe(true);
    expect(filmAutoStart("lite")).toBe(false);
    expect(filmAutoStart("sketch")).toBe(false);
  });

  it("eng yaqin yuklangan kadr", () => {
    const loaded = [true, false, false, false, true, false];
    expect(nearestLoaded(loaded, 1)).toBe(0);
    expect(nearestLoaded(loaded, 3)).toBe(4);
    expect(nearestLoaded(loaded, 5.4)).toBe(4);
    expect(nearestLoaded([false, false], 1)).toBe(-1);
  });

  it("cover: tor ekranda markaz (yoki fokus) bo'yicha kesiladi", () => {
    const wide = coverRect(1280, 720, 1920, 1080);
    expect(wide).toEqual({ sx: 0, sy: 0, sw: 1280, sh: 720 });
    const phone = coverRect(1280, 720, 375, 812);
    expect(phone.sh).toBeCloseTo(720);
    expect(phone.sw).toBeCloseTo((375 / 812) * 720);
    expect(phone.sx).toBeCloseTo((1280 - phone.sw) / 2);
    expect(coverRect(1280, 720, 375, 812, 0).sx).toBe(0);
  });
});

describe("scroll → film xaritasi (remap)", () => {
  const tl = [
    [0, 0],
    [0.5, 0.2],
    [1, 1],
  ] as const;
  it("nuqtalar orasida chiziqli, chegaradan tashqarida qisiladi", () => {
    expect(remap(0.25, tl)).toBeCloseTo(0.1);
    expect(remap(0.75, tl)).toBeCloseTo(0.6);
    expect(remap(-1, tl)).toBe(0);
    expect(remap(2, tl)).toBe(1);
  });
  it("xaritasiz — o'zgarmaydi", () => {
    expect(remap(0.3)).toBe(0.3);
  });
});

describe("sahna rejimi (stageRect)", () => {
  it("keng ekranda to'ldiradi va o'ngga suradi", () => {
    const r = stageRect(1920, 1080, 1920, 1080, 0.1);
    expect(r.dw).toBe(1920);
    expect(r.dh).toBe(1080);
    expect(r.dx).toBeCloseTo(192);
    expect(r.dy).toBe(0);
  });

  it("keng ekranda kichraytirish: markaz saqlanadi, kadr ekrandan kichik", () => {
    const r = stageRect(1920, 1080, 1920, 1080, 0, 0.12, 0.64, 0.8);
    expect(r.dw).toBeCloseTo(1536);
    expect(r.dx + r.dw / 2).toBeCloseTo(960);
    expect(r.dy + r.dh / 2).toBeCloseTo(540);
  });

  it("telefonda markaziy qism eniga sig'adi va kadr yuqoriga ko'tariladi", () => {
    const r = stageRect(1920, 1080, 390, 800, 0.1, 0.1, 0.64);
    expect(r.dw).toBeCloseTo(390 / 0.64);
    expect(r.dx).toBeCloseTo((390 - 390 / 0.64) / 2);
    expect(r.dy).toBeCloseTo((800 - r.dh) / 2 - 80);
    // Juda tor-baland ekranda ham kadr balandligi ekranning 60% idan oshmaydi
    expect(stageRect(1920, 1080, 390, 500).dh).toBeLessThanOrEqual(300.0001);
  });
});

describe("3D ko'rgichni yuklash qoidasi", () => {
  it("kuchli qurilmada o'zi yuklanadi", () => {
    expect(viewerAutoLoad({ cores: 8, memoryGb: 8, effectiveType: "4g" })).toBe(true);
    expect(viewerAutoLoad({})).toBe(true);
  });

  it("kuchsiz qurilma yoki sekin tarmoqda — rasm va tugma (o'zi yuklanmaydi)", () => {
    expect(viewerAutoLoad({ narrow: true, cores: 4 })).toBe(false);
    // Kuchli telefon ham — tugma bilan (three.js'ni o'zi yuklash scroll'ni qotiradi)
    expect(viewerAutoLoad({ narrow: true, cores: 8, memoryGb: 8 })).toBe(false);
    expect(viewerAutoLoad({ memoryGb: 4 })).toBe(false);
    expect(viewerAutoLoad({ effectiveType: "3g" })).toBe(false);
    expect(viewerAutoLoad({ effectiveType: "2g" })).toBe(false);
    expect(viewerAutoLoad({ saveData: true, cores: 8 })).toBe(false);
    expect(viewerAutoLoad({ reducedMotion: true })).toBe(false);
  });
});

describe("film yorliqlari (texnika nomlari)", () => {
  it("kamera yaqinlashuvida nuqta markazdan uzoqlashadi, markaz joyida qoladi", () => {
    expect(markerPoint(0.5, 0.5, 0.1, 1)).toEqual({ x: 0.5, y: 0.5 });
    expect(markerPoint(0.3, 0.7, 0, 1)).toEqual({ x: 0.3, y: 0.7 });
    const p = markerPoint(0.3, 0.7, 0.1, 1);
    expect(p.x).toBeCloseTo(0.28);
    expect(p.y).toBeCloseTo(0.72);
    // f chegaradan chiqsa — qisiladi
    expect(markerPoint(0.3, 0.7, 0.1, 5)).toEqual(p);
  });

  it("shaffoflik: oraliq ichida 1, tashqarida 0, chetlarida yumshoq", () => {
    expect(markerOpacity(0.5, 0.4, 0.6)).toBe(1);
    expect(markerOpacity(0.3, 0.4, 0.6)).toBe(0);
    expect(markerOpacity(0.7, 0.4, 0.6)).toBe(0);
    expect(markerOpacity(0.406, 0.4, 0.6)).toBeCloseTo(0.5);
  });

  it("uy filmi yorliqlari kadr ichida va vaqt oralig'i to'g'ri", () => {
    const markers = HOUSE_FILM.markers;
    expect(markers.length).toBeGreaterThan(0);
    for (const m of markers) {
      expect(m.x).toBeGreaterThan(0);
      expect(m.x).toBeLessThan(1);
      expect(m.y).toBeGreaterThan(0);
      expect(m.y).toBeLessThan(1);
      expect(m.from).toBeLessThan(m.to);
    }
  });
});

describe("densityStep (haqiqiy aloqa tezligi bo'yicha zichlik)", () => {
  it("tez aloqada — qurilma darajasi o'zgarmaydi", () => {
    expect(densityStep(2000, 1)).toBe(1);
    expect(densityStep(null, 1)).toBe(1);
  });

  it("sekin aloqada — har 2- yoki 4-kadr", () => {
    expect(densityStep(200, 1)).toBe(2);
    expect(densityStep(60, 1)).toBe(4);
  });

  it("qurilma darajasidan zichroq bo'lmaydi; tanlangan qadam loadOrder prefiksi", () => {
    expect(densityStep(200, 8)).toBe(8);
    const full = loadOrder(291, 1);
    const half = loadOrder(291, densityStep(200, 1));
    expect(full.slice(0, half.length)).toEqual(half);
  });
});
