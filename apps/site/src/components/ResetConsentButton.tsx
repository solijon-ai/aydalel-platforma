"use client";

import { writeConsent } from "@/lib/browser";

/** Rozilikni qaytarib olish / o'zgartirish: cookie o'chiriladi va banner qayta chiqadi. */
export function ResetConsentButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="btn w-fit border border-stone-mid/40"
      onClick={() => writeConsent(null)}
    >
      {label}
    </button>
  );
}
