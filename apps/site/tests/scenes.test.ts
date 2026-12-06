import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { filmFrameSrc, remap } from "@/lib/film";
import { ROOM_SCENES, scenePoint } from "@/lib/scenes";

const PUBLIC = join(__dirname, "..", "public");

describe("xona sahnasi: nuqta joylashuvi", () => {
  it("keng ekranda kadr to'liq eni bilan — nuqta nisbati saqlanadi", () => {
    // 1600×900 ekran = 16:9 kadr, kesilmaydi
    const p = scenePoint(0.5, 0.5, 16 / 9, { w: 1600, h: 900 });
    expect(p.left).toBeCloseTo(800);
    expect(p.top).toBeCloseTo(450);
    expect(p.visible).toBe(true);
    const corner = scenePoint(0.25, 0.75, 16 / 9, { w: 1600, h: 900 });
    expect(corner.left).toBeCloseTo(400);
    expect(corner.top).toBeCloseTo(675);
  });

  it("tik ekranda yon tomonlar kesiladi — chetdagi nuqta yashiriladi", () => {
    const box = { w: 375, h: 750 };
    const center = scenePoint(0.5, 0.5, 16 / 9, box);
    expect(center.left).toBeCloseTo(187.5);
    expect(center.top).toBeCloseTo(375);
    expect(center.visible).toBe(true);
    expect(scenePoint(0.86, 0.86, 16 / 9, box).visible).toBe(false);
    expect(scenePoint(0.1, 0.5, 16 / 9, box).visible).toBe(false);
  });

  it("tik ekranda focusX kadrning boshqa qismini ko'rsatadi", () => {
    const box = { w: 375, h: 750 };
    // Chapga surilgan: chapdagi nuqta ko'rinadi, o'ngdagisi — yo'q
    expect(scenePoint(0.2, 0.5, 16 / 9, box, 0.1).visible).toBe(true);
    expect(scenePoint(0.8, 0.5, 16 / 9, box, 0.1).visible).toBe(false);
  });

  it("yuqori va pastki chetga juda yaqin nuqtalar yashiriladi", () => {
    const box = { w: 1600, h: 900 };
    expect(scenePoint(0.5, 0.02, 16 / 9, box).visible).toBe(false);
    expect(scenePoint(0.5, 0.97, 16 / 9, box).visible).toBe(false);
  });
});

describe("xona sahnalari ta'rifi", () => {
  for (const [code, scene] of Object.entries(ROOM_SCENES)) {
    it(`${code}: kadrlar diskda bor`, () => {
      expect(existsSync(join(PUBLIC, scene.poster))).toBe(true);
      for (const clip of scene.clips) {
        for (const width of scene.widths) {
          expect(existsSync(join(PUBLIC, filmFrameSrc(clip.name, width, 0)))).toBe(true);
          expect(existsSync(join(PUBLIC, filmFrameSrc(clip.name, width, clip.frames - 1)))).toBe(
            true,
          );
          expect(existsSync(join(PUBLIC, filmFrameSrc(clip.name, width, clip.frames)))).toBe(false);
        }
      }
    });

    it(`${code}: nuqtalar film tugagach chiqadi, xona kartasi — oxirida`, () => {
      expect(remap(scene.revealAt, scene.timeline)).toBe(1);
      expect(scene.summaryAt).toBeGreaterThan(scene.revealAt);
      expect(scene.chapters.every((c, i, a) => i === 0 || c > (a[i - 1] ?? 0))).toBe(true);
      for (const spot of scene.hotspots) {
        expect(spot.x).toBeGreaterThan(0);
        expect(spot.x).toBeLessThan(1);
        expect(spot.y).toBeGreaterThan(0);
        expect(spot.y).toBeLessThan(1);
      }
      expect(new Set(scene.hotspots.map((h) => h.sku)).size).toBe(scene.hotspots.length);
    });
  }
});
