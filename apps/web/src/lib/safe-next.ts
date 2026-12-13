/**
 * Kirishdan keyingi manzil faqat shu panel ichida: `/\\evil.com`, `/%09/evil.com` kabi
 * brauzer boshqa saytga aylantiradigan yo'llar rad etiladi (ochiq yo'naltirish → fishing).
 */
export function safeNext(value: string | null): string | null {
  if (!value || !/^\/(?![\/\\])/.test(value) || /[\u0000-\u001f\u007f\\]/.test(value)) {
    return null;
  }
  try {
    const base = "https://panel.invalid";
    const url = new URL(value, base);
    if (url.origin !== base || url.pathname.startsWith("/login")) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}
