import { describe, expect, it } from "vitest";

import {
  coverRect,
  filmFrameSrc,
  frameAt,
  loadOrder,
  nearestLoaded,
  pickWidth,
  remap,
  stageRect,
} from "@/lib/film";

describe("scroll film", () => {
  it("kadr manzili: 1 dan, uch xonali", () => {
    expect(filmFrameSrc("stone", 1280, 0)).toBe("/media/film/stone/1280/001.webp");
    expect(filmFrameSrc("stone", 960, 41)).toBe("/media/film/stone/960/042.webp");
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
