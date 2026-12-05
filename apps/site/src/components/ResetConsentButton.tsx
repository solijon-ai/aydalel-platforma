"use client";

import { writeConsent } from "@/lib/browser";

/**
 * Rozilikni qaytarib olish / o'zgartirish: cookie o'chiriladi va sahifa qayta yuklanadi —
 * allaqachon yuklangan reklama skriptlari (Pixel, Google Tag) shu bilan to'xtaydi; qayta
 * yuklangan sahifada banner yana chiqadi.
 */
export function ResetConsentButton({
  label,
  className = "btn w-fit border border-stone-mid/40",
}: {
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        writeConsent(null);
        window.location.reload();
      }}
    >
      {label}
    </button>
  );
}
