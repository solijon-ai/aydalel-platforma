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

import { ApiError } from "../api/client";
import type { VisitIn } from "../api/types";
import { uuid } from "../lib/uuid";
import { tx, VISITS_STORE } from "./idb";

export interface QueuedVisit {
  client_ref: string;
  payload: VisitIn;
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

export type SendVisit = (payload: VisitIn) => Promise<unknown>;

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

export class VisitQueue {
  private syncing: Promise<SyncResult> | null = null;
  private listeners = new Set<() => void>();

  constructor(
    private readonly store: QueueStore,
    private readonly send: SendVisit,
    private readonly now: () => number = Date.now,
    private readonly photos: PhotoSync = NO_PHOTOS,
  ) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  /** Navbatga qo'shish. Shu `client_ref` allaqachon bo'lsa — mavjud yozuv qaytadi (takror yo'q). */
  async enqueue(draft: VisitDraft): Promise<QueuedVisit> {
    const client_ref = draft.client_ref ?? uuid();
    const existing = await this.store.get(client_ref);
    if (existing) return existing;
    const item: QueuedVisit = {
      client_ref,
      payload: { ...draft, client_ref },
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
      try {
        const payload = await this.uploadPhotos(item);
        await this.send(payload);
        await this.store.delete(item.client_ref);
        sent += 1;
      } catch (e) {
        // Yuklangan rasmlar kaliti navbatda yangilangan — eski nusxa ustidan yozilmasin.
        const current = (await this.store.get(item.client_ref)) ?? item;
        if (e instanceof ApiError && e.status === 409) {
          // Server bu client_ref'ni allaqachon qabul qilgan.
          await this.store.delete(item.client_ref);
          sent += 1;
          continue;
        }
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
    const remaining = (await this.store.all()).length;
    if (sent || failed || items.length) this.emit();
    return { sent, failed, remaining };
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
