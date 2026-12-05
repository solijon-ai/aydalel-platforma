// Dala tashriflari oflayn navbati (CLAUDE.md 7.10: "oflayn rejimda ham saqlanadi").
//
// Har bir tashrif qurilmada yaratilgan `client_ref` (UUID) bilan saqlanadi. Server shu
// kalit bo'yicha takrorni tashlab yuboradi, shuning uchun qayta yuborish xavfsiz.
// Tarmoq/5xx/404 (endpoint hali yo'q) — keyinroq qayta urinish (eksponensial kutish);
// 400/403/422 — "xato" holatiga o'tadi, foydalanuvchi qayta urinishi yoki o'chirishi mumkin.
//
// Rasmlar: formada qurilmaga saqlanadi (`local/...`). Yuborishdan oldin har biri serverga
// yuklanadi va kaliti almashtiriladi; har yuklashdan keyin navbat yozuvi yangilanadi —
// uzilib qolsa keyingi urinish qolgan rasmdan davom etadi (takror yuklash yo'q).
//
// Egasi: har bir yozuvda kompaniya (`tenant_id`) va a'zolik (`membership_id`) saqlanadi. Faqat
// joriy sessiya egasiniki yuboriladi — kompaniya yoki Telegram akkaunt almashsa, boshqalarniki
// o'z egasi kirguncha kutadi (boshqa kompaniyaga tushib qolmaydi). Egasi yozilmagan eski
// yozuvlar (oldingi versiya) avtomatik yuborilmaydi: foydalanuvchi "shu kompaniyaga yuborish"ni
// tasdiqlaydi (`claim`) yoki o'chiradi.

import { ApiError } from "../api/client";
import type { VisitIn } from "../api/types";
import { uuid } from "../lib/uuid";
import { tx, VISITS_STORE } from "./idb";

export interface QueueOwner {
  tenant_id: string;
  membership_id: string;
}

export interface QueuedVisit {
  client_ref: string;
  payload: VisitIn;
  /** Eski versiyada yozilgan yozuvlarda yo'q — egasi noma'lum. */
  owner?: QueueOwner | null;
  /** Koordinata GPS'dan emas, tanlangan obyektdan olingan (faqat qurilmada). */
  no_gps?: boolean;
  status: "pending" | "failed";
  attempts: number;
  next_attempt_at: number;
  last_error: string | null;
  created_at: number;
}

export interface QueueStore {
  get(ref: string): Promise<QueuedVisit | undefined>;
  put(item: QueuedVisit): Promise<void>;
  delete(ref: string): Promise<void>;
  all(): Promise<QueuedVisit[]>;
}

export class MemoryStore implements QueueStore {
  private items = new Map<string, QueuedVisit>();

  async get(ref: string) {
    const v = this.items.get(ref);
    return v ? structuredClone(v) : undefined;
  }

  async put(item: QueuedVisit) {
    this.items.set(item.client_ref, structuredClone(item));
  }

  async delete(ref: string) {
    this.items.delete(ref);
  }

  async all() {
    return [...this.items.values()].map((v) => structuredClone(v));
  }
}

export class IdbStore implements QueueStore {
  async get(ref: string) {
    return tx<QueuedVisit | undefined>(VISITS_STORE, "readonly", (s) => s.get(ref));
  }

  async put(item: QueuedVisit) {
    await tx(VISITS_STORE, "readwrite", (s) => s.put(item));
  }

  async delete(ref: string) {
    await tx(VISITS_STORE, "readwrite", (s) => s.delete(ref));
  }

  async all() {
    return tx<QueuedVisit[]>(VISITS_STORE, "readonly", (s) => s.getAll());
  }
}

/** `owner` — yozuv egasi; yuboruvchi joriy sessiya aynan shu ega ekanini tekshiradi. */
export type SendVisit = (payload: VisitIn, owner: QueueOwner) => Promise<unknown>;

export function sameOwner(a: QueueOwner | null | undefined, b: QueueOwner | null | undefined) {
  return Boolean(a && b && a.tenant_id === b.tenant_id && a.membership_id === b.membership_id);
}

export type OwnerState = "mine" | "other" | "unknown";

export function ownerState(item: QueuedVisit, current: QueueOwner | null): OwnerState {
  if (!item.owner) return "unknown";
  return sameOwner(item.owner, current) ? "mine" : "other";
}

/** Mahalliy rasmlar bilan ishlash (IndexedDB + `/files`); testda soxta bilan almashtiriladi. */
export interface PhotoSync {
  /** Serverdagi kalit; qurilmada nusxa qolmagan bo'lsa `null`. */
  upload(localKey: string): Promise<string | null>;
  remove(localKey: string): Promise<void>;
}

const NO_PHOTOS: PhotoSync = { upload: async () => null, remove: async () => undefined };

export function isLocalPhoto(key: string): boolean {
  return key.startsWith("local/");
}

export interface SyncResult {
  sent: number;
  failed: number;
  remaining: number;
}

const BASE_DELAY = 15_000;
const MAX_DELAY = 30 * 60_000;

export function backoffMs(attempts: number): number {
  return Math.min(MAX_DELAY, BASE_DELAY * 2 ** Math.max(0, attempts - 1));
}

/** Qayta urinsa bo'ladigan xatomi (tarmoq, server, endpoint hali yo'q, limit). */
export function isRetriable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  const s = error.status;
  return s === 0 || s === 401 || s === 404 || s === 408 || s === 425 || s === 429 || s >= 500;
}

export type VisitDraft = Omit<VisitIn, "client_ref"> & { client_ref?: string };

export interface VisitQueueOptions {
  now?: () => number;
  photos?: PhotoSync;
  /** Joriy sessiya egasi (sessiya yo'q — `null`, hech narsa yuborilmaydi). */
  currentOwner?: () => QueueOwner | null;
}

export class VisitQueue {
  private syncing: Promise<SyncResult> | null = null;
  private listeners = new Set<() => void>();
  private readonly now: () => number;
  private readonly photos: PhotoSync;
  private readonly currentOwner: () => QueueOwner | null;

  constructor(
    private readonly store: QueueStore,
    private readonly send: SendVisit,
    options: VisitQueueOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.photos = options.photos ?? NO_PHOTOS;
    this.currentOwner = options.currentOwner ?? (() => null);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  /**
   * Navbatga qo'shish. Shu `client_ref` allaqachon bo'lsa — mavjud yozuv qaytadi (takror yo'q).
   * `owner` — formani to'ldirgan xodim (oflayn rejimda ham saqlangan profildan ma'lum).
   */
  async enqueue(
    draft: VisitDraft,
    owner: QueueOwner,
    meta: { noGps?: boolean } = {},
  ): Promise<QueuedVisit> {
    const client_ref = draft.client_ref ?? uuid();
    const existing = await this.store.get(client_ref);
    if (existing) return existing;
    const item: QueuedVisit = {
      client_ref,
      payload: { ...draft, client_ref },
      owner: { tenant_id: owner.tenant_id, membership_id: owner.membership_id },
      ...(meta.noGps ? { no_gps: true } : {}),
      status: "pending",
      attempts: 0,
      next_attempt_at: 0,
      last_error: null,
      created_at: this.now(),
    };
    await this.store.put(item);
    this.emit();
    return item;
  }

  async list(): Promise<QueuedVisit[]> {
    const items = await this.store.all();
    return items.sort((a, b) => a.created_at - b.created_at);
  }

  /** Muddati kelgan yozuvlarni yuborish. Parallel chaqiruvlar bitta yuborishga birlashadi. */
  sync(options: { force?: boolean } = {}): Promise<SyncResult> {
    if (!this.syncing) {
      this.syncing = this.runSync(Boolean(options.force)).finally(() => {
        this.syncing = null;
      });
    }
    return this.syncing;
  }

  private async runSync(force: boolean): Promise<SyncResult> {
    let sent = 0;
    let failed = 0;
    const items = await this.list();
    for (const item of items) {
      if (item.status !== "pending") continue;
      if (!force && item.next_attempt_at > this.now()) continue;
      // Faqat joriy sessiya egasiniki (har yozuvdan oldin qayta tekshiriladi: kompaniya
      // sinxronlash o'rtasida almashishi mumkin). Egasi noma'lum — tasdiqsiz yuborilmaydi.
      const owner = item.owner;
      if (!owner || !sameOwner(owner, this.currentOwner())) continue;
      try {
        const payload = await this.uploadPhotos(item);
        await this.send(payload, owner);
        await this.store.delete(item.client_ref);
        sent += 1;
      } catch (e) {
        // Yuklangan rasmlar kaliti navbatda yangilangan — eski nusxa ustidan yozilmasin.
        const current = (await this.store.get(item.client_ref)) ?? item;
        // Eslatma: takroriy client_ref'ga server 200 qaytaradi; 409 — haqiqiy ziddiyat,
        // shuning uchun boshqa rad javoblari kabi "xato" holatiga o'tadi (o'chirilmaydi).
        const code = e instanceof ApiError ? e.code : "network";
        if (isRetriable(e)) {
          const attempts = current.attempts + 1;
          await this.store.put({
            ...current,
            attempts,
            next_attempt_at: this.now() + backoffMs(attempts),
            last_error: code,
          });
          // Tarmoq yo'q — qolganlarini ham hozir yuborib bo'lmaydi.
          if (e instanceof ApiError ? e.isNetwork : true) break;
        } else {
          await this.store.put({ ...current, status: "failed", last_error: code });
          failed += 1;
        }
      }
    }
    const owner = this.currentOwner();
    const remaining = (await this.store.all()).filter((v) => sameOwner(v.owner, owner)).length;
    if (sent || failed || items.length) this.emit();
    return { sent, failed, remaining };
  }

  /** Shu yozuv hali navbatdami (yuborilmaganmi). */
  async has(ref: string): Promise<boolean> {
    return (await this.store.get(ref)) !== undefined;
  }

  /**
   * Egasi noma'lum (eski) yozuvni joriy egaga biriktirish — faqat foydalanuvchi tasdiqlaganda.
   * Egasi bor yozuvni boshqasiga o'tkazib bo'lmaydi.
   */
  async claim(ref: string, owner: QueueOwner): Promise<boolean> {
    const item = await this.store.get(ref);
    if (!item || item.owner) return false;
    await this.store.put({
      ...item,
      owner: { tenant_id: owner.tenant_id, membership_id: owner.membership_id },
      status: "pending",
      next_attempt_at: 0,
    });
    this.emit();
    return true;
  }

  /** Mahalliy rasmlarni serverga yuklab, kalitlarini almashtiradi (har qadam saqlanadi). */
  private async uploadPhotos(item: QueuedVisit): Promise<VisitIn> {
    let payload = item.payload;
    for (const key of payload.photo_keys ?? []) {
      if (!isLocalPhoto(key)) continue;
      const remote = await this.photos.upload(key);
      payload = {
        ...payload,
        photo_keys: (payload.photo_keys ?? []).flatMap((k) =>
          k === key ? (remote ? [remote] : []) : [k],
        ),
      };
      await this.store.put({ ...item, payload });
      await this.photos.remove(key).catch(() => undefined);
    }
    return payload;
  }

  async retry(ref: string): Promise<void> {
    const item = await this.store.get(ref);
    if (!item) return;
    await this.store.put({ ...item, status: "pending", next_attempt_at: 0 });
    this.emit();
  }

  async discard(ref: string): Promise<void> {
    const item = await this.store.get(ref);
    await this.store.delete(ref);
    // Yuborilmagan tashrifning rasmlari qurilmada qolib ketmasin.
    for (const key of item?.payload.photo_keys ?? []) {
      if (isLocalPhoto(key)) await this.photos.remove(key).catch(() => undefined);
    }
    this.emit();
  }
}
