"use client";

import Link from "next/link";
import { writeConsent } from "@/lib/browser";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";
import { useConsent } from "@/lib/useConsent";

/** Cookie roziligi (GDPR): reklama skriptlari faqat "Roziman" bosilgandan keyin yuklanadi. */
export function ConsentBanner({ lang, labels }: { lang: Locale; labels: Dictionary["consent"] }) {
  const consent = useConsent();
  if (consent !== null) return null;
  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label={labels.more}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-stone-mid/20 bg-surface p-4 shadow-[0_-8px_24px_rgb(0_0_0/0.08)]"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-stone-dark">
          {labels.text}{" "}
          <Link href={`/${lang}/privacy`} className="underline">
            {labels.more}
          </Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            className="btn border border-stone-mid/40 text-sm"
            onClick={() => writeConsent("denied")}
          >
            {labels.decline}
          </button>
          <button
            type="button"
            className="btn-primary text-sm"
            onClick={() => writeConsent("granted")}
          >
            {labels.accept}
          </button>
        </div>
      </div>
    </div>
  );
}
