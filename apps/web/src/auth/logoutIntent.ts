/**
 * Foydalanuvchi o'zi "Chiqish"ni bosganini belgilaydi: bu holda kirish sahifasiga `next`
 * qo'shilmaydi (keyingi kirgan odam oldingi foydalanuvchining sahifasiga tushmasin).
 * Sessiya o'zi tugaganda esa `next` saqlanadi — foydalanuvchi ishini davom ettiradi.
 */
let manual = false;

export function markManualLogout(): void {
  manual = true;
}

let expired = false;

/** Sessiya o'zi tugadi (refresh ham o'tmadi) — kirish sahifasida shu haqda aytiladi. */
export function markSessionExpired(): void {
  expired = true;
}

export function consumeSessionExpired(): boolean {
  const value = expired;
  expired = false;
  return value;
}

export function consumeManualLogout(): boolean {
  const value = manual;
  manual = false;
  return value;
}
