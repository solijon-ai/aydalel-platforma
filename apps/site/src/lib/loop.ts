/**
 * Uzluksiz lenta (mahsulotlar slayderi) matematikasi. Lenta: [oldingi nusxa][asl ro'yxat][nusxalar…];
 * siljish (offset) `[copyWidth, 2 × copyWidth)` oralig'ida aylanadi — asl ro'yxat boshi ekranning
 * chap chetida turganda siljish `copyWidth` ga teng. Nusxalar bir xil, shuning uchun bir nusxa
 * kengligiga sakrash ko'zga tashlanmaydi.
 */

/** Musbat qoldiq (`-1 mod 5 = 4`). */
export function mod(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

/** Siljishni `[copyWidth, 2 × copyWidth)` oralig'iga qaytaradi. */
export function wrapOffset(offset: number, copyWidth: number): number {
  if (!(copyWidth > 0) || !Number.isFinite(offset)) return offset;
  return copyWidth + mod(offset - copyWidth, copyWidth);
}

/**
 * Asl ro'yxatdan keyin nechta nusxa kerak: siljish eng katta bo'lganda ham (≈ 2 × copyWidth)
 * ekranning o'ng cheti bo'sh qolmasin.
 */
export function clonesAfter(viewportWidth: number, copyWidth: number): number {
  if (!(copyWidth > 0) || !(viewportWidth > 0)) return 1;
  return Math.min(Math.ceil(viewportWidth / copyWidth) + 1, 12);
}

/**
 * Fokuslangan kartani ko'rinadigan qilish uchun yangi siljish (`null` — karta allaqachon ko'rinib
 * turibdi). `left`/`width` — kartaning lenta ichidagi o'rni, `pad` — chetdan bo'sh joy.
 */
export function revealOffset(
  offset: number,
  viewportWidth: number,
  left: number,
  width: number,
  pad: number,
): number | null {
  const right = left + width;
  if (left - offset >= pad && right - offset <= viewportWidth - pad) return null;
  if (left - offset < pad || width + 2 * pad > viewportWidth) return left - pad;
  return right - viewportWidth + pad;
}

/** Tugma bosilganda: keyingi/oldingi karta chegarasiga (yarim karta qolib ketmaydi). */
export function stepOffset(offset: number, base: number, step: number, direction: 1 | -1): number {
  if (!(step > 0)) return offset;
  const index = Math.round((offset - base) / step);
  return base + (index + direction) * step;
}
