/** Xodim taklif qilish oynasi uchun sof yordamchilar (tekshiruv, vaqtinchalik parol, rollar tartibi). */

export const MIN_PASSWORD_LENGTH = 10;

/** O'xshash belgilar (0/O, 1/l/I) chiqarib tashlangan — parolni og'zaki aytish va terish oson. */
const PASSWORD_ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Tasodifiy vaqtinchalik parol. `random` — test uchun almashtiriladi. */
export function generatePassword(
  length = 14,
  random: (buffer: Uint32Array) => Uint32Array = (buffer) => crypto.getRandomValues(buffer),
): string {
  const size = PASSWORD_ALPHABET.length;
  // Bir tekis taqsimot: chegaradan yuqori qiymatlar tashlab yuboriladi (modulo og'ishi bo'lmasin)
  const limit = Math.floor(0x1_0000_0000 / size) * size;
  let out = "";
  while (out.length < length) {
    for (const value of random(new Uint32Array(length))) {
      if (value >= limit) continue;
      out += PASSWORD_ALPHABET[value % size];
      if (out.length === length) break;
    }
  }
  return out;
}

export interface InviteDraft {
  email: string;
  phone: string;
  telegram: string;
  password: string;
}

export type InviteProblem =
  | "members.contactRequired"
  | "form.invalidInt"
  | "members.passwordRequired"
  | "members.passwordShort";

/**
 * Taklif formasidagi xato (bo'lmasa `null`).
 * - Kamida bitta kalit kerak; email, telefon va Telegram ID birga ham kiritilishi mumkin (bitta
 *   odamniki bo'lishi shart — buni server tekshiradi).
 * - Telegram ID siz (faqat email/telefon) qo'shilgan xodim parolsiz hech qayerdan kira olmaydi,
 *   shuning uchun vaqtinchalik parol majburiy.
 */
export function inviteProblem(draft: InviteDraft): InviteProblem | null {
  const email = draft.email.trim();
  const phone = draft.phone.trim();
  const telegram = draft.telegram.trim();
  if (!email && !phone && !telegram) return "members.contactRequired";
  if (telegram && !/^\d+$/.test(telegram)) return "form.invalidInt";
  if (!telegram && draft.password === "") return "members.passwordRequired";
  if (draft.password !== "" && draft.password.length < MIN_PASSWORD_LENGTH)
    return "members.passwordShort";
  return null;
}

/** Xodim rollari — ish tartibida; hamkor va mijoz (botdan foydalanadi) oxirida. */
const ROLE_ORDER = [
  "owner",
  "admin",
  "sales_head",
  "manager",
  "marketer",
  "accountant",
  "warehouse",
];
const ROLE_LAST = ["partner", "client"];

export function sortRoles<T extends { code: string }>(roles: readonly T[]): T[] {
  const rank = (code: string): number => {
    const known = ROLE_ORDER.indexOf(code);
    if (known !== -1) return known;
    const last = ROLE_LAST.indexOf(code);
    // Kompaniya o'zi yaratgan rollar — tizim rollaridan keyin, hamkor/mijozdan oldin
    return last === -1 ? ROLE_ORDER.length : ROLE_ORDER.length + 1 + last;
  };
  return [...roles].sort((a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code));
}
