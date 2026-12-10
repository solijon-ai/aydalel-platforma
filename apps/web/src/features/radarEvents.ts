/** Ko'rgazmalar ro'yxati: tartib va to'ldirilmagan ma'lumotlar (sof funksiyalar, testlanadi). */

export interface EventLike {
  starts_on?: string | null;
  status?: string | null;
  registration_deadline?: string | null;
  compensation_deadline?: string | null;
  budget?: string | null;
  checklist?: unknown;
}

/**
 * Standart tartib: eng yaqin bo'lajak ko'rgazma birinchi (sana o'sishi bo'yicha), o'tganlari
 * oxirida (eng yangisi oldin). Server yozuvlarni qo'shilish tartibida beradi — 2028 tepada
 * chiqib qolmasin.
 */
export function orderEvents<T extends EventLike>(rows: readonly T[], today: string): T[] {
  const upcoming = rows
    .filter((r) => (r.starts_on ?? "") >= today)
    .sort((a, b) => (a.starts_on ?? "").localeCompare(b.starts_on ?? ""));
  const past = rows
    .filter((r) => (r.starts_on ?? "") < today)
    .sort((a, b) => (b.starts_on ?? "").localeCompare(a.starts_on ?? ""));
  return [...upcoming, ...past];
}

export type MissingEventInfo = "registration" | "compensation" | "budget" | "checklist";

/**
 * Bo'lajak (rejadagi yoki ro'yxatdan o'tilgan) ko'rgazmada nima kiritilmagan. Ro'yxatdan o'tish
 * va kompensatsiya muddatisiz ular bo'yicha eslatma kelmaydi; byudjet va tayyorgarlik
 * ro'yxatisiz tayyorgarlikni kuzatib bo'lmaydi. O'tgan, rad etilgan yoki yakunlanganlari — bo'sh.
 */
export function missingEventInfo(row: EventLike, today: string): MissingEventInfo[] {
  if ((row.starts_on ?? "") < today) return [];
  if (row.status && row.status !== "planned" && row.status !== "registered") return [];
  const missing: MissingEventInfo[] = [];
  if (!row.registration_deadline && row.status !== "registered") missing.push("registration");
  if (!row.compensation_deadline) missing.push("compensation");
  if (!row.budget) missing.push("budget");
  if (!Array.isArray(row.checklist) || row.checklist.length === 0) missing.push("checklist");
  return missing;
}
