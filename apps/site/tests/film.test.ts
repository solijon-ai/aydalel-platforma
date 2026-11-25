import { describe, expect, it } from "vitest";

import { coverRect, filmFrameSrc, frameAt, loadOrder, nearestLoaded, pickWidth } from "@/lib/film";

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
