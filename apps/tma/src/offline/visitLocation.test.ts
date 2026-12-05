import { describe, expect, it, vi } from "vitest";
import type { VisitIn } from "../api/types";
import { payloadLocationSource, round6, visitLocation } from "./visitLocation";
import {
  MemoryStore,
  VisitQueue,
  type QueuedVisit,
  type QueueOwner,
  type SendVisit,
} from "./visitQueue";

const SITE = "55555555-0000-4000-8000-000000000005";

describe("visitLocation", () => {
  it("GPS bor — koordinata (6 kasr) va aniqlik; obyekt ham biriktiriladi", () => {
    expect(visitLocation({ lat: 40.12345678, lng: 65.1, accuracy: 12.6 }, SITE)).toEqual({
      location_source: "gps",
      lat: 40.123457,
      lng: 65.1,
      accuracy_m: 13,
      site_object_id: SITE,
    });
    expect(visitLocation({ lat: 1, lng: 2, accuracy: null }, null).accuracy_m).toBeNull();
  });

  it("GPS yo'q, obyekt tanlangan — `object`: koordinata yuborilmaydi (server obyektdan oladi)", () => {
    expect(visitLocation(null, SITE)).toEqual({
      location_source: "object",
      lat: null,
      lng: null,
      accuracy_m: null,
      site_object_id: SITE,
    });
  });

  it("GPS ham, obyekt ham yo'q — `none`", () => {
    expect(visitLocation(null, null)).toEqual({
      location_source: "none",
      lat: null,
      lng: null,
      accuracy_m: null,
      site_object_id: null,
    });
  });

  it("round6", () => {
    expect(round6(41.3111119)).toBe(41.311112);
  });
});

const base: Omit<VisitIn, "client_ref"> = {
  result: "met",
  photo_keys: [],
  visited_at: "2026-11-24T10:00:00.000Z",
};

describe("payloadLocationSource", () => {
  it("yangi yozuv — maydonning o'zi", () => {
    expect(payloadLocationSource({ ...base, client_ref: "a", location_source: "none" })).toBe(
      "none",
    );
  });

  it("eski yozuv (maydonsiz): koordinata bor — gps, yo'q — obyekt yoki none", () => {
    expect(payloadLocationSource({ ...base, client_ref: "a", lat: 40, lng: 65 })).toBe("gps");
    expect(payloadLocationSource({ ...base, client_ref: "a", site_object_id: SITE })).toBe(
      "object",
    );
    expect(payloadLocationSource({ ...base, client_ref: "a" })).toBe("none");
  });
});

describe("oflayn navbat bilan moslik", () => {
  const OWNER: QueueOwner = {
    tenant_id: "aaaaaaaa-0000-4000-8000-000000000001",
    membership_id: "11111111-0000-4000-8000-000000000001",
  };

  it("eski versiyada navbatga yozilgan (location_source'siz) tashrif o'zgarishsiz yuboriladi", async () => {
    const store = new MemoryStore();
    const legacy: QueuedVisit = {
      client_ref: "99999999-9999-4999-8999-999999999999",
      payload: {
        ...base,
        client_ref: "99999999-9999-4999-8999-999999999999",
        site_object_id: SITE,
        lat: 40.1,
        lng: 65.3,
      },
      owner: OWNER,
      no_gps: true,
      status: "pending",
      attempts: 0,
      next_attempt_at: 0,
      last_error: null,
      created_at: 1,
    };
    await store.put(legacy);
    const send = vi.fn<SendVisit>(async () => ({}));
    const q = new VisitQueue(store, send, { currentOwner: () => OWNER });
    expect(await q.sync({ force: true })).toEqual({ sent: 1, failed: 0, remaining: 0 });
    expect(send).toHaveBeenCalledWith(legacy.payload, OWNER);
    expect(send.mock.calls[0]![0]).not.toHaveProperty("location_source");
  });

  it("joylashuvsiz yangi tashrif navbatga tushadi va manbasi bilan yuboriladi", async () => {
    const send = vi.fn<SendVisit>(async () => ({}));
    const q = new VisitQueue(new MemoryStore(), send, { currentOwner: () => OWNER });
    await q.enqueue({ ...base, ...visitLocation(null, null) }, OWNER, { noGps: true });
    await q.sync({ force: true });
    expect(send.mock.calls[0]![0]).toMatchObject({
      location_source: "none",
      lat: null,
      lng: null,
    });
  });
});
