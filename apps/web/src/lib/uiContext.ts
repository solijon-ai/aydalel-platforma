/**
 * Joriy interfeys tili va tenant vaqt zonasi — sof yordamchilar (son va sana kiritish) uchun.
 * `I18nProvider` tilni, `AuthProvider` vaqt zonasini shu yerga yozadi; komponentlar har chaqiruvga
 * parametr uzatishi shart emas.
 */
let uiLang: "uz" | "ru" | "en" = "uz";
let tenantTimeZone: string | undefined;

export function setUiLang(lang: "uz" | "ru" | "en"): void {
  uiLang = lang;
}

export function getUiLang(): "uz" | "ru" | "en" {
  return uiLang;
}

export function setTenantTimeZone(timeZone: string | null | undefined): void {
  tenantTimeZone = timeZone || undefined;
}

export function getTenantTimeZone(): string | undefined {
  return tenantTimeZone;
}
