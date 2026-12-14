import type { MessageKey } from "../i18n";

/** API bilan bir xil: `PasswordChangeIn.new_password` kamida 10 belgi. */
export const MIN_PASSWORD_LENGTH = 10;

export interface PasswordForm {
  current: string;
  next: string;
  repeat: string;
}

/**
 * Parol formasidagi birinchi muammo (yuborishdan oldin), bo'lmasa `null`.
 * Parol bor bo'lsa hozirgisi majburiy — server ham shuni talab qiladi.
 */
export function passwordProblem(form: PasswordForm, hasPassword: boolean): MessageKey | null {
  if (hasPassword && !form.current) return "profile.err_current";
  if (form.next.length < MIN_PASSWORD_LENGTH) return "profile.err_short";
  if (form.next !== form.repeat) return "profile.err_mismatch";
  if (hasPassword && form.next === form.current) return "profile.err_same";
  return null;
}
