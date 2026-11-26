"use client";

import Link from "next/link";
import { writeConsent } from "@/lib/browser";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";
import { useConsent } from "@/lib/useConsent";

/**
 * Cookie roziligi (GDPR): reklama skriptlari faqat "Roziman" bosilgandan keyin yuklanadi.
 * Modal emas (sahifani to'smaydi), shuning uchun `dialog` emas — nomlangan bo'lim (`region`).
 * Layout'da sarlavhadan oldin turadi: klaviatura bilan sahifaning boshida, "mazmunga o'tish"
 * havolasidan keyin darhol yetib boriladi (ko'rinishda — pastda, `fixed`).
 * Telefonda ixcham: kichik matn va yonma-yon ikki tugma — birinchi ekrandagi chaqiriq tugmasi
 * banner ostida qolib ketmaydi.
 */
export function ConsentBanner({ lang, labels }: { lang: Locale; labels: Dictionary["consent"] }) {
  const consent = useConsent();
  if (consent !== null) return null;
  return (
    <section
      aria-label={labels.label}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-stone-mid/20 bg-surface px-3 py-2.5 shadow-[0_-8px_24px_rgb(0_0_0/0.08)] sm:p-4"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <p className="text-xs leading-snug text-stone-dark sm:text-sm">
          {labels.text}{" "}
          <Link href={`/${lang}/privacy`} className="underline">
            {labels.more}
          </Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            className="btn flex-1 border border-stone-mid/40 px-3 py-2.5 text-sm sm:flex-none"
            onClick={() => writeConsent("denied")}
          >
            {labels.decline}
          </button>
          <button
            type="button"
            className="btn-primary flex-1 px-3 py-2.5 text-sm sm:flex-none"
            onClick={() => writeConsent("granted")}
          >
            {labels.accept}
          </button>
        </div>
      </div>
    </section>
  );
}
