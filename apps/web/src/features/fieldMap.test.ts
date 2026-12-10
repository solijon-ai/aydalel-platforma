import { describe, expect, it } from "vitest";
import {
  boundsOf,
  DEFAULT_MAP_CENTER,
  fieldHints,
  mapCenterOf,
  statusColor,
  statusCounts,
  toMapPoints,
} from "./fieldMap";

describe("xarita markazi", () => {
  it("sozlamadagi joy, noto'g'ri qiymatda — standart", () => {
    expect(mapCenterOf({ map_center: { lat: 40.1, lng: 65.4, zoom: 11 } })).toEqual({
      lat: 40.1,
      lng: 65.4,
      zoom: 11,
    });
    expect(mapCenterOf({ map_center: { lat: "x", lng: 65 } })).toEqual(DEFAULT_MAP_CENTER);
    expect(mapCenterOf({ map_center: { lat: 95, lng: 65 } })).toEqual(DEFAULT_MAP_CENTER);
    expect(mapCenterOf(undefined)).toEqual(DEFAULT_MAP_CENTER);
    expect(mapCenterOf({ map_center: { lat: 40, lng: 65, zoom: 40 } }).zoom).toBe(18);
  });
});

describe("dala xaritasi yordamchilari", () => {
  it("koordinatasi noto'g'ri obyektlar tashlanadi", () => {
    const points = toMapPoints([
      { id: "a", lat: "40.1", lng: "65.3", status: "offer", name: "A" },
      { id: "b", lat: null, lng: "65", status: "new" },
      { id: "c", lat: "abc", lng: "65" },
      { id: "d", lat: "95", lng: "65" },
    ]);
    expect(points).toEqual([{ id: "a", lat: 40.1, lng: 65.3, status: "offer", name: "A" }]);
  });

  it("sanoq, chegaralar va rang", () => {
    const pts = [
      { lat: 40, lng: 65, status: "new" },
      { lat: 41, lng: 64, status: "offer" },
      { lat: 39.5, lng: 66, status: "new" },
    ];
    expect(statusCounts(pts)).toEqual({ new: 2, visited: 0, offer: 1, contract: 0 });
    expect(boundsOf(pts)).toEqual([
      [39.5, 64],
      [41, 66],
    ]);
    expect(boundsOf([])).toBeNull();
    expect(statusColor("unknown")).toBe(statusColor("new"));
  });

  it("tavsiyalar: yangi va shartnomasiz takliflar", () => {
    expect(fieldHints({ new: 3, visited: 1, offer: 2, contract: 0 }).map((h) => h.key)).toEqual([
      "page.fieldMap.hintNew",
      "page.fieldMap.hintOffer",
    ]);
    expect(fieldHints({ new: 0, visited: 1, offer: 0, contract: 2 })).toEqual([
      { key: "page.fieldMap.hintOk", count: 3 },
    ]);
  });
});
