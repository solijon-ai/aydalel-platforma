import { describe, expect, it } from "vitest";

import {
  bell,
  chapterAt,
  CHAPTERS,
  JOURNEY_END,
  mixHex,
  staggered,
  timelineAt,
} from "@/lib/journey";

describe("tosh sayohati: scroll → vaqt o'qi", () => {
  const anchors = [0, 500, 1300, 2100, 2900, 3700, 4300];

  it("langarlarda butun qiymat, oralig'ida chiziqli", () => {
    expect(timelineAt(-50, anchors)).toBe(0);
    expect(timelineAt(0, anchors)).toBe(0);
    expect(timelineAt(250, anchors)).toBeCloseTo(0.5);
    expect(timelineAt(500, anchors)).toBe(1);
    expect(timelineAt(1700, anchors)).toBeCloseTo(2.5);
    expect(timelineAt(4300, anchors)).toBe(JOURNEY_END);
    expect(timelineAt(9999, anchors)).toBe(JOURNEY_END);
    expect(timelineAt(10, [])).toBe(0);
  });

  it("uzluksiz va monoton (sakrashsiz)", () => {
    let previous = 0;
    for (let y = -100; y <= 4500; y += 7) {
      const t = timelineAt(y, anchors);
      expect(t).toBeGreaterThanOrEqual(previous);
      expect(t - previous).toBeLessThan(0.02);
      previous = t;
    }
  });

  it("bir xil langarlar (bo'sh bo'lim) — sakrash xatosiz", () => {
    expect(timelineAt(100, [0, 100, 100, 200])).toBe(1);
    expect(timelineAt(150, [0, 100, 100, 200])).toBeCloseTo(2.5);
  });

  it("navbat bilan harakat: kechikish va tartib", () => {
    expect(staggered(1, 1, 2, 0, 0.1)).toBe(0);
    expect(staggered(2, 1, 2, 0, 0.1)).toBe(1);
    expect(staggered(2, 1, 2, 3, 0.1)).toBeLessThan(1);
    expect(staggered(1.5, 1, 2, 0, 0.1)).toBeGreaterThan(staggered(1.5, 1, 2, 2, 0.1));
  });

  it("qo'ng'iroqsimon oyna: plato va so'nish", () => {
    expect(bell(2, 2, 0.3, 0.5)).toBe(1);
    expect(bell(2.3, 2, 0.3, 0.5)).toBe(1);
    expect(bell(2.55, 2, 0.3, 0.5)).toBeCloseTo(0.5);
    expect(bell(3, 2, 0.3, 0.5)).toBe(0);
  });

  it("faol bosqich", () => {
    expect(chapterAt(0)).toBe(0);
    expect(chapterAt(0.6)).toBe(1);
    expect(chapterAt(2.4)).toBe(2);
    expect(chapterAt(5.9)).toBe(CHAPTERS);
  });

  it("fon rangi qorong'idan kremga", () => {
    expect(mixHex("#121417", "#efe8dd", 0)).toBe("#121417");
    expect(mixHex("#121417", "#efe8dd", 1)).toBe("#efe8dd");
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixHex("#000000", "#ffffff", 3)).toBe("#ffffff");
  });
});
