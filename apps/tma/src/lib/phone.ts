// Telefon raqamini yuborishdan oldin tekshirish va E.164 ko'rinishiga keltirish.
// Qoidalar backend bilan bir xil (`platform_core/phones.py`): raqamdan boshqa belgilar olib
// tashlanadi, mahalliy raqamga kompaniyaning mamlakat kodi qo'shiladi. Farqi — bu yerda xato
// jim o'tkazilmaydi: forma foydalanuvchiga nima noto'g'riligini ko'rsatadi.

export type PhoneError = "invalid_chars" | "too_short" | "too_long" | "need_country_code";

export type PhoneCheck = { ok: true; value: string | null } | { ok: false; error: PhoneError };

/** Mahalliy raqam uzunligi (mamlakat kodisiz); ro'yxatda yo'q kod uchun — 9. */
const NATIONAL_LENGTH: Record<string, number> = {
  "998": 9,
  "7": 10,
  "90": 10,
  "86": 11,
  "1": 10,
  "44": 10,
  "49": 11,
};
const DEFAULT_NATIONAL_LENGTH = 9;
const MIN_DIGITS = 7;
const MAX_DIGITS = 15;

/** Sozlamadagi mamlakat kodi ("998", "+998", 998) → "998"; yaroqsiz bo'lsa null. */
export function cleanCountryCode(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const digits = String(value).replace(/\D/g, "");
  return /^[1-9]\d{0,3}$/.test(digits) ? digits : null;
}

function checkLength(digits: string): PhoneError | null {
  if (digits.length < MIN_DIGITS) return "too_short";
  if (digits.length > MAX_DIGITS) return "too_long";
  return digits.startsWith("0") ? "invalid_chars" : null;
}

/**
 * `"+998 (90) 123-45-67"`, `"90 123 45 67"`, `"998901234567"` → `"+998901234567"`.
 *
 * - bo'sh qiymat yoki faqat kod (`"+998"`) → `value: null` (telefon majburiy emas);
 * - `countryCode` berilmagan (sozlamani o'qib bo'lmadi) bo'lsa mahalliy raqam qabul qilinmaydi —
 *   to'liq raqam so'raladi (`need_country_code`).
 */
export function normalizePhone(input: string, countryCode?: string | null): PhoneCheck {
  const text = input.trim();
  if (!text) return { ok: true, value: null };
  if (!/^\+?[\d\s().-]*$/.test(text)) return { ok: false, error: "invalid_chars" };
  let digits = text.replace(/\D/g, "");
  let international = text.startsWith("+");
  if (!international && digits.startsWith("00")) {
    digits = digits.slice(2);
    international = true;
  }
  const cc = cleanCountryCode(countryCode);
  // Formadagi tayyor prefiks ("+998") o'zgartirilmagan — telefon kiritilmagan hisoblanadi.
  if (!digits || (international && cc !== null && digits === cc)) return { ok: true, value: null };

  if (!international) {
    if (cc === null) {
      // Kodni bilmaymiz: qisqa (mahalliy) raqamga o'zimiz kod qo'sha olmaymiz.
      if (digits.length <= 10) return { ok: false, error: "need_country_code" };
    } else {
      const national = NATIONAL_LENGTH[cc] ?? DEFAULT_NATIONAL_LENGTH;
      if (digits.length === national) digits = cc + digits;
      else if (digits.length === national + 1 && digits.startsWith("8")) {
        digits = cc + digits.slice(1);
      } else if (digits.length < national) return { ok: false, error: "too_short" };
      else if (digits.length < cc.length + national) {
        // Mahalliydan uzun, lekin to'liq raqamga yetmaydi — boshqa davlat bo'lsa "+" bilan yozilsin.
        return { ok: false, error: "need_country_code" };
      }
    }
  }
  const error = checkLength(digits);
  return error ? { ok: false, error } : { ok: true, value: `+${digits}` };
}
