/**
 * Ruxsatlar va modullar (`GET /me`). Frontend faqat yashiradi — tekshiruv backendda.
 */

export type Scope = "own" | "team" | "all";

const RANK: Record<Scope, number> = { own: 1, team: 2, all: 3 };

export interface AccessInfo {
  permissions: Record<string, string>;
  enabledModules: readonly string[];
  /** Platforma admini (super admin) — tenant rollariga bog'liq emas, serverda tayinlanadi. */
  platformAdmin?: boolean;
  /** Kompaniya tarif (obuna) asosida ishlaydi; yo'q bo'lsa — shartnoma/qo'lda kelishilgan rejim. */
  hasSubscription?: boolean;
  /** Menyuda ko'rsatilmaydigan bo'limlar (rol bo'yicha sozlanadi) — ruxsatga ta'siri yo'q. */
  hiddenSections?: readonly string[];
}

export function scopeOf(access: AccessInfo, permission: string): Scope | null {
  const value = access.permissions[permission];
  return value === "own" || value === "team" || value === "all" ? value : null;
}

export function can(access: AccessInfo, permission: string, atLeast: Scope = "own"): boolean {
  const scope = scopeOf(access, permission);
  return scope !== null && RANK[scope] >= RANK[atLeast];
}

export function canAny(access: AccessInfo, permissions: readonly string[]): boolean {
  return permissions.some((p) => can(access, p));
}

export function hasModule(access: AccessInfo, module: string): boolean {
  return access.enabledModules.includes(module);
}

/** Asosiy modullar doim yoqilgan (CLAUDE.md 11). */
export const CORE_MODULES: readonly string[] = [
  "platform",
  "crm",
  "inbox",
  "ai_assistant",
  "kpi",
  "finance",
  "analytics",
];

export function moduleEnabled(access: AccessInfo, module: string | undefined): boolean {
  if (!module) return true;
  return CORE_MODULES.includes(module) || hasModule(access, module);
}

/** Marja/tannarx maydonlari faqat shu ruxsat bilan keladi. */
export const MARGIN_PERMISSION = "finance.view_margin";
