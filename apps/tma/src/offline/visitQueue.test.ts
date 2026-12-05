import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import type { VisitIn } from "../api/types";
import { resetDbForTests } from "./idb";
import {
  backoffMs,
  IdbStore,
  MemoryStore,
  ownerState,
  VisitQueue,
  type PhotoSync,
  type QueuedVisit,
  type QueueOwner,
  type QueueStore,
  type SendVisit,
  type VisitDraft,
} from "./visitQueue";

const OWNER: QueueOwner = {
  tenant_id: "aaaaaaaa-0000-4000-8000-000000000001",
  membership_id: "11111111-0000-4000-8000-000000000001",
};
const OTHER_TENANT: QueueOwner = {
  tenant_id: "bbbbbbbb-0000-4000-8000-000000000002",
  membership_id: "22222222-0000-4000-8000-000000000002",
};
const OTHER_ACCOUNT: QueueOwner = {
  tenant_id: OWNER.tenant_id,
  membership_id: "33333333-0000-4000-8000-000000000003",
};

/** Testlar uchun: egasi ko'rsatilmasa — joriy sessiya egasi (OWNER). */
class TestQueue extends VisitQueue {
  override enqueue(d: VisitDraft, owner: QueueOwner = OWNER, meta?: { noGps?: boolean }) {
    return super.enqueue(d, owner, meta);
  }
}

function makeQueue(
  store: QueueStore,
  send: SendVisit,
  now: () => number = Date.now,
  photos?: PhotoSync,
  currentOwner: () => QueueOwner | null = () => OWNER,
) {
  return new TestQueue(store, send, { now, photos, currentOwner });
}

const draft = (over: Partial<VisitDraft> = {}): VisitDraft => ({
  lat: 40.1,
  lng: 65.3,
  result: "met",
  photo_keys: [],
  visited_at: "2026-11-24T10:00:00.000Z",
  ...over,
});

/** Server: client_ref bo'yicha takrorni tashlaydi (backend shartnomasi kabi). */
function fakeServer() {
  const saved = new Map<string, VisitIn>();
  const send = vi.fn(async (p: VisitIn) => {
    if (!saved.has(p.client_ref)) saved.set(p.client_ref, p);
    return { id: p.client_ref };
  });
  return { saved, send };
}

const stores: [string, () => QueueStore][] = [
  ["MemoryStore", () => new MemoryStore()],
  ["IdbStore", () => new IdbStore()],
];

afterEach(async () => {
  await resetDbForTests();
  indexedDB.deleteDatabase("tma-offline");
});

describe.each(stores)("VisitQueue (%s)", (_name, makeStore) => {
  it("enqueue client_ref beradi va saqlaydi", async () => {
    const q = makeQueue(makeStore(), vi.fn());
    const item = await q.enqueue(draft());
    expect(item.client_ref).toMatch(/^[0-9a-f-]{36}$/);
    expect(item.payload.client_ref).toBe(item.client_ref);
    expect(await q.list()).toHaveLength(1);
  });

  it("bir xil client_ref ikki marta qo'shilsa — bitta yozuv (dedupe)", async () => {
    const q = makeQueue(makeStore(), vi.fn());
    await q.enqueue(draft({ client_ref: "11111111-1111-4111-8111-111111111111" }));
    await q.enqueue(draft({ client_ref: "11111111-1111-4111-8111-111111111111", notes: "x" }));
    const items = await q.list();
    expect(items).toHaveLength(1);
    expect(items[0]!.payload.notes).toBeUndefined();
  });

  it("sync muvaffaqiyatli yuborilganlarni navbatdan o'chiradi", async () => {
    const server = fakeServer();
    const q = makeQueue(makeStore(), server.send);
    await q.enqueue(draft());
    await q.enqueue(draft({ result: "offer" }));
    const r = await q.sync();
    expect(r).toEqual({ sent: 2, failed: 0, remaining: 0 });
    expect(server.saved.size).toBe(2);
    expect(await q.list()).toHaveLength(0);
  });

  it("tarmoq xatosida saqlanib qoladi, kutish vaqti qo'yiladi va keyin yuboriladi", async () => {
    let now = 1_000_000;
    const server = fakeServer();
    let online = false;
    const send = vi.fn(async (p: VisitIn) => {
      if (!online) throw new ApiError(0, "network", "");
      return server.send(p);
    });
    const q = makeQueue(makeStore(), send, () => now);
    await q.enqueue(draft());
    await q.enqueue(draft());

    const r1 = await q.sync();
    expect(r1.sent).toBe(0);
    expect(r1.remaining).toBe(2);
    // Tarmoq yo'q — birinchi xatodan keyin qolganlari urinilmaydi.
    expect(send).toHaveBeenCalledTimes(1);
    const [first] = await q.list();
    expect(first!.attempts).toBe(1);
    expect(first!.next_attempt_at).toBe(now + backoffMs(1));

    online = true;
    // Kutish muddati tugamagan: birinchisi o'tkazib yuboriladi, ikkinchisi yuboriladi.
    const r2 = await q.sync();
    expect(r2.sent).toBe(1);

    now += backoffMs(1) + 1;
    const r3 = await q.sync();
    expect(r3).toEqual({ sent: 1, failed: 0, remaining: 0 });
    expect(server.saved.size).toBe(2);
  });

  it("force: kutish muddatiga qaramay darhol yuboradi", async () => {
    const now = 5_000;
    let fail = true;
    const send = vi.fn(async () => {
      if (fail) throw new ApiError(503, "http.503", "");
      return {};
    });
    const q = makeQueue(makeStore(), send, () => now);
    await q.enqueue(draft());
    await q.sync();
    fail = false;
    expect((await q.sync()).sent).toBe(0);
    expect((await q.sync({ force: true })).sent).toBe(1);
  });

  it("404 (endpoint hali yo'q) — qayta urinadi, xato deb belgilamaydi", async () => {
    const q = makeQueue(
      makeStore(),
      vi.fn(async () => {
        throw new ApiError(404, "error.not_found", "");
      }),
    );
    await q.enqueue(draft());
    const r = await q.sync();
    expect(r.failed).toBe(0);
    const [item] = await q.list();
    expect(item!.status).toBe("pending");
    expect(item!.last_error).toBe("error.not_found");
  });

  it("422 — 'failed' holatiga o'tadi; retry bilan qayta navbatga", async () => {
    let invalid = true;
    const q = makeQueue(
      makeStore(),
      vi.fn(async () => {
        if (invalid) throw new ApiError(422, "validation.invalid", "");
        return {};
      }),
    );
    const item = await q.enqueue(draft());
    expect((await q.sync()).failed).toBe(1);
    expect((await q.list())[0]!.status).toBe("failed");
    // failed yozuv avtomatik qayta yuborilmaydi
    expect((await q.sync({ force: true })).sent).toBe(0);

    invalid = false;
    await q.retry(item.client_ref);
    expect((await q.sync()).sent).toBe(1);
    expect(await q.list()).toHaveLength(0);
  });

  it("409 — haqiqiy ziddiyat: o'chirilmaydi, xato bilan 'failed' bo'ladi", async () => {
    const q = makeQueue(
      makeStore(),
      vi.fn(async () => {
        throw new ApiError(409, "visits.conflict", "");
      }),
    );
    const item = await q.enqueue(draft());
    expect(await q.sync()).toEqual({ sent: 0, failed: 1, remaining: 1 });
    const [queued] = await q.list();
    expect(queued).toMatchObject({
      client_ref: item.client_ref,
      status: "failed",
      last_error: "visits.conflict",
    });
    // Avtomatik qayta yuborilmaydi.
    expect((await q.sync({ force: true })).sent).toBe(0);
  });

  it("parallel sync chaqiruvlari bitta yuborishga birlashadi (takror yo'q)", async () => {
    const server = fakeServer();
    const q = makeQueue(makeStore(), server.send);
    await q.enqueue(draft());
    const [a, b] = await Promise.all([q.sync(), q.sync()]);
    expect(a).toBe(b);
    expect(server.send).toHaveBeenCalledTimes(1);
  });

  it("javob yo'qolsa (yuborildi, lekin tasdiq kelmadi) qayta yuborish serverda takror yaratmaydi", async () => {
    const server = fakeServer();
    let dropResponse = true;
    const send = vi.fn(async (p: VisitIn) => {
      await server.send(p);
      if (dropResponse) throw new ApiError(0, "network", "");
      return {};
    });
    const q = makeQueue(makeStore(), send);
    await q.enqueue(draft());
    await q.sync();
    dropResponse = false;
    await q.sync({ force: true });
    expect(send).toHaveBeenCalledTimes(2);
    expect(server.saved.size).toBe(1);
    expect(await q.list()).toHaveLength(0);
  });

  it("discard yozuvni o'chiradi va obunachilarga xabar beradi", async () => {
    const q = makeQueue(makeStore(), vi.fn());
    const listener = vi.fn();
    q.subscribe(listener);
    const item = await q.enqueue(draft());
    await q.discard(item.client_ref);
    expect(await q.list()).toHaveLength(0);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

/** Soxta rasm ombori: qurilmadagi nusxalar va serverga yuklanganlar. */
function fakePhotos(local: string[]) {
  const onDevice = new Set(local);
  const uploaded: string[] = [];
  const sync: PhotoSync = {
    upload: vi.fn(async (key: string) => {
      if (!onDevice.has(key)) return null;
      uploaded.push(key);
      return `tenants/t1/visit_photo/${key.slice(6)}`;
    }),
    remove: vi.fn(async (key: string) => {
      onDevice.delete(key);
    }),
  };
  return { onDevice, uploaded, sync };
}

describe.each(stores)("VisitQueue rasmlari (%s)", (_name, makeStore) => {
  it("mahalliy rasmlar yuklanadi va tashrifga serverdagi kalit ketadi", async () => {
    const server = fakeServer();
    const photos = fakePhotos(["local/a.jpg", "local/b.jpg"]);
    const queue = makeQueue(makeStore(), server.send, Date.now, photos.sync);
    const item = await queue.enqueue(draft({ photo_keys: ["local/a.jpg", "local/b.jpg"] }));
    expect(await queue.sync()).toMatchObject({ sent: 1, remaining: 0 });
    expect(server.saved.get(item.client_ref)?.photo_keys).toEqual([
      "tenants/t1/visit_photo/a.jpg",
      "tenants/t1/visit_photo/b.jpg",
    ]);
    // Yuklangach qurilmada nusxa qolmaydi.
    expect(photos.onDevice.size).toBe(0);
  });

  it("yuklash uzilsa — yuklangan rasm qayta yuklanmaydi, tashrif keyin to'liq ketadi", async () => {
    const server = fakeServer();
    const photos = fakePhotos(["local/a.jpg", "local/b.jpg"]);
    let offline = true;
    const upload = vi.fn(async (key: string) => {
      if (key === "local/b.jpg" && offline) throw new ApiError(0, "network", "");
      return photos.sync.upload(key);
    });
    let now = 1_000;
    const queue = makeQueue(makeStore(), server.send, () => now, {
      upload,
      remove: photos.sync.remove,
    });
    const item = await queue.enqueue(draft({ photo_keys: ["local/a.jpg", "local/b.jpg"] }));
    expect(await queue.sync()).toMatchObject({ sent: 0, remaining: 1 });
    expect(server.send).not.toHaveBeenCalled();
    const [queued] = await queue.list();
    expect(queued?.payload.photo_keys).toEqual(["tenants/t1/visit_photo/a.jpg", "local/b.jpg"]);
    expect(queued?.attempts).toBe(1);

    offline = false;
    now += backoffMs(1) + 1;
    expect(await queue.sync()).toMatchObject({ sent: 1, remaining: 0 });
    expect(photos.uploaded).toEqual(["local/a.jpg", "local/b.jpg"]);
    expect(server.saved.get(item.client_ref)?.photo_keys).toEqual([
      "tenants/t1/visit_photo/a.jpg",
      "tenants/t1/visit_photo/b.jpg",
    ]);
  });

  it("qurilmada nusxasi qolmagan rasm tashlab ketiladi — mahalliy kalit serverga ketmaydi", async () => {
    const server = fakeServer();
    const photos = fakePhotos(["local/a.jpg"]);
    const queue = makeQueue(makeStore(), server.send, Date.now, photos.sync);
    const item = await queue.enqueue(draft({ photo_keys: ["local/a.jpg", "local/lost.jpg"] }));
    await queue.sync();
    expect(server.saved.get(item.client_ref)?.photo_keys).toEqual(["tenants/t1/visit_photo/a.jpg"]);
  });

  it("rasm turi rad etilsa (422) tashrif 'failed' bo'ladi, rasm qurilmada qoladi", async () => {
    const server = fakeServer();
    const photos = fakePhotos(["local/a.jpg"]);
    const queue = makeQueue(makeStore(), server.send, Date.now, {
      upload: async () => {
        throw new ApiError(422, "files.bad_type", "");
      },
      remove: photos.sync.remove,
    });
    await queue.enqueue(draft({ photo_keys: ["local/a.jpg"] }));
    expect(await queue.sync()).toMatchObject({ sent: 0, failed: 1 });
    const [queued] = await queue.list();
    expect(queued).toMatchObject({ status: "failed", last_error: "files.bad_type" });
    expect(photos.onDevice.has("local/a.jpg")).toBe(true);
  });

  it("discard yuborilmagan tashrifning mahalliy rasmlarini ham o'chiradi", async () => {
    const photos = fakePhotos(["local/a.jpg"]);
    const queue = makeQueue(makeStore(), fakeServer().send, Date.now, photos.sync);
    const item = await queue.enqueue(
      draft({ photo_keys: ["local/a.jpg", "tenants/t1/visit_photo/x.jpg"] }),
    );
    await queue.discard(item.client_ref);
    expect(photos.onDevice.size).toBe(0);
    expect(photos.sync.remove).toHaveBeenCalledTimes(1);
  });
});

describe.each(stores)("VisitQueue egasi (%s)", (_name, makeStore) => {
  it("yozuvga kompaniya va a'zolik yoziladi", async () => {
    const q = makeQueue(makeStore(), vi.fn());
    const item = await q.enqueue(draft(), OTHER_TENANT, { noGps: true });
    expect(item.owner).toEqual(OTHER_TENANT);
    expect(item.no_gps).toBe(true);
    expect((await q.list())[0]!.owner).toEqual(OTHER_TENANT);
  });

  it("faqat joriy sessiya egasiniki yuboriladi; boshqa kompaniya/akkauntniki kutadi", async () => {
    const server = fakeServer();
    let current: QueueOwner | null = OWNER;
    const q = makeQueue(makeStore(), server.send, Date.now, undefined, () => current);
    const mine = await q.enqueue(draft());
    const otherTenant = await q.enqueue(draft(), OTHER_TENANT);
    const otherAccount = await q.enqueue(draft(), OTHER_ACCOUNT);

    expect(await q.sync()).toEqual({ sent: 1, failed: 0, remaining: 0 });
    expect([...server.saved.keys()]).toEqual([mine.client_ref]);
    expect(server.send).toHaveBeenCalledWith(expect.anything(), OWNER);
    const left = (await q.list()).map((v) => v.client_ref).sort();
    expect(left).toEqual([otherTenant.client_ref, otherAccount.client_ref].sort());

    // Boshqa kompaniyaga kirildi — endi uning tashrifi ketadi, xuddi o'sha egasi bilan.
    current = OTHER_TENANT;
    expect(await q.sync()).toEqual({ sent: 1, failed: 0, remaining: 0 });
    expect(server.send).toHaveBeenLastCalledWith(
      expect.objectContaining({ client_ref: otherTenant.client_ref }),
      OTHER_TENANT,
    );
    expect((await q.list()).map((v) => v.client_ref)).toEqual([otherAccount.client_ref]);
  });

  it("sessiya yo'q (oflayn) — hech narsa yuborilmaydi", async () => {
    const server = fakeServer();
    const q = makeQueue(makeStore(), server.send, Date.now, undefined, () => null);
    await q.enqueue(draft());
    expect(await q.sync({ force: true })).toEqual({ sent: 0, failed: 0, remaining: 0 });
    expect(server.send).not.toHaveBeenCalled();
    expect(await q.list()).toHaveLength(1);
  });

  it("egasi yo'q eski yozuv tasdiqsiz yuborilmaydi; claim'dan keyin joriy egaga ketadi", async () => {
    const server = fakeServer();
    const store = makeStore();
    const legacy: QueuedVisit = {
      client_ref: "99999999-9999-4999-8999-999999999999",
      payload: { ...draft(), client_ref: "99999999-9999-4999-8999-999999999999" },
      status: "pending",
      attempts: 0,
      next_attempt_at: 0,
      last_error: null,
      created_at: 1,
    };
    await store.put(legacy);
    const q = makeQueue(store, server.send);
    expect(await q.sync({ force: true })).toMatchObject({ sent: 0 });
    expect(server.send).not.toHaveBeenCalled();
    expect(ownerState((await q.list())[0]!, OWNER)).toBe("unknown");

    expect(await q.claim(legacy.client_ref, OWNER)).toBe(true);
    expect(await q.sync()).toEqual({ sent: 1, failed: 0, remaining: 0 });
    expect(server.saved.has(legacy.client_ref)).toBe(true);
  });

  it("egasi bor yozuvni claim bilan boshqaga o'tkazib bo'lmaydi", async () => {
    const q = makeQueue(makeStore(), vi.fn());
    const item = await q.enqueue(draft(), OTHER_TENANT);
    expect(await q.claim(item.client_ref, OWNER)).toBe(false);
    expect((await q.list())[0]!.owner).toEqual(OTHER_TENANT);
  });
});

describe("ownerState", () => {
  const base = (owner?: QueueOwner | null): QueuedVisit => ({
    client_ref: "r",
    payload: { ...draft(), client_ref: "r" },
    owner,
    status: "pending",
    attempts: 0,
    next_attempt_at: 0,
    last_error: null,
    created_at: 0,
  });
  it("mine / other / unknown", () => {
    expect(ownerState(base(OWNER), OWNER)).toBe("mine");
    expect(ownerState(base(OTHER_TENANT), OWNER)).toBe("other");
    expect(ownerState(base(OTHER_ACCOUNT), OWNER)).toBe("other");
    expect(ownerState(base(OWNER), null)).toBe("other");
    expect(ownerState(base(undefined), OWNER)).toBe("unknown");
    expect(ownerState(base(null), OWNER)).toBe("unknown");
  });
});

describe("backoffMs", () => {
  it("eksponensial o'sadi va 30 daqiqada to'xtaydi", () => {
    expect(backoffMs(1)).toBe(15_000);
    expect(backoffMs(2)).toBe(30_000);
    expect(backoffMs(3)).toBe(60_000);
    expect(backoffMs(50)).toBe(30 * 60_000);
  });
});
