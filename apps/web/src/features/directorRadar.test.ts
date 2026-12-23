import { describe, expect, it } from "vitest";
import { lotKind, radarPoints, ringDistance, type RadarLot } from "./directorRadar";

const lot = (over: Partial<RadarLot>): RadarLot => ({
  id: "1",
  title: "Lot",
  region: null,
  amount: "100.00",
  days_left: 5,
  score: 6,
  participating: false,
  ...over,
});

describe("directorRadar", () => {
  it("muddati yaqin lot markazga yaqin, 30 kundan uzog'i tashqi halqada", () => {
    const order = [0, 2, 3, 6, 7, 13, 14, 29, 30].map(ringDistance);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(ringDistance(3)).toBeCloseTo(0.32);
    expect(ringDistance(90)).toBe(1);
    expect(ringDistance(-2)).toBe(ringDistance(0));
  });

  it("nuqta turi: qatnashayotganimiz ustun, keyin baho", () => {
    expect(lotKind({ participating: true, score: 9 })).toBe("participating");
    expect(lotKind({ participating: false, score: 8 })).toBe("best");
    expect(lotKind({ participating: false, score: 7 })).toBe("new");
  });

  it("nuqta radar ichida; kattaligi summaga qarab, summasiz lot — eng kichik", () => {
    const points = radarPoints([
      lot({ id: "big", amount: "400.00", days_left: 40 }),
      lot({ id: "mid", amount: "100.00" }),
      lot({ id: "none", amount: null, days_left: 1 }),
    ]);
    expect(points.map((p) => p.lot.id)).toEqual(["none", "mid", "big"]);
    const size = Object.fromEntries(points.map((p) => [p.lot.id, p.size]));
    expect(size.none).toBeLessThan(size.mid!);
    expect(size.mid).toBeLessThan(size.big!);
    for (const p of points) {
      expect(Math.hypot(p.x - 50, p.y - 50)).toBeLessThanOrEqual(50.001);
    }
  });

  it("pastdagi halqa yozuvlari ustiga nuqta tushmaydi", () => {
    const points = radarPoints(Array.from({ length: 48 }, (_, i) => lot({ id: String(i) })));
    for (const p of points) expect(Math.abs(p.angle - 180)).toBeGreaterThanOrEqual(27.9);
  });

  it("lot bo'lmasa — bo'sh ro'yxat", () => {
    expect(radarPoints([])).toEqual([]);
  });
});
