/**
 * So'rovlarni to'plab yuboruvchi yuklovchi: qisqa vaqt ichida so'ralgan ID'lar bitta so'rovga
 * birlashadi (jadvaldagi har bir katak alohida GET yubormaydi).
 *
 * `fetchMany` javobida topilmagan ID uchun `fetchOne` chaqiriladi — `ids` filtrini qo'llamaydigan
 * yoki yozuvni boshqa qoidada ko'rsatadigan endpointlarda ham natija to'g'ri bo'ladi.
 */
export interface Batcher<T> {
  load(id: string): Promise<T>;
}

export function createBatcher<T extends { id: string }>(options: {
  fetchMany: (ids: string[]) => Promise<T[]>;
  fetchOne: (id: string) => Promise<T>;
  /** To'plash oynasi (ms). */
  delay?: number;
  /** Bitta so'rovdagi eng ko'p ID. */
  maxBatch?: number;
}): Batcher<T> {
  const { fetchMany, fetchOne, delay = 10, maxBatch = 100 } = options;
  type Waiter = { resolve: (value: T) => void; reject: (error: unknown) => void };
  let pending = new Map<string, Waiter[]>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const settle = (waiters: Waiter[], id: string) => {
    fetchOne(id).then(
      (value) => waiters.forEach((w) => w.resolve(value)),
      (error) => waiters.forEach((w) => w.reject(error)),
    );
  };

  const flush = () => {
    timer = null;
    const batch = pending;
    pending = new Map();
    const ids = [...batch.keys()];
    for (let i = 0; i < ids.length; i += maxBatch) {
      const chunk = ids.slice(i, i + maxBatch);
      if (chunk.length === 1) {
        const id = chunk[0] as string;
        settle(batch.get(id) ?? [], id);
        continue;
      }
      fetchMany(chunk).then(
        (rows) => {
          const found = new Map(rows.map((row) => [row.id, row]));
          for (const id of chunk) {
            const waiters = batch.get(id) ?? [];
            const row = found.get(id);
            if (row) waiters.forEach((w) => w.resolve(row));
            else settle(waiters, id);
          }
        },
        // To'plam so'rovi o'tmasa (masalan, endpoint `ids` ni bilmaydi) — bittalab
        () => chunk.forEach((id) => settle(batch.get(id) ?? [], id)),
      );
    }
  };

  return {
    load(id: string) {
      return new Promise<T>((resolve, reject) => {
        const waiters = pending.get(id);
        if (waiters) waiters.push({ resolve, reject });
        else pending.set(id, [{ resolve, reject }]);
        if (timer === null) timer = setTimeout(flush, delay);
      });
    },
  };
}
