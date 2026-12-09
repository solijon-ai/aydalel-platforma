"use client";

import Link from "next/link";
import { useParams } from "next/navigation";

import { ERROR_LABELS } from "@/lib/i18n/dictionaries/errors";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/i18n/locales";

/** Joriy yo'ldagi til (`/ru/...` → `ru`); xatolik sahifalari props olmaydi, shuning uchun hook. */
function useLocale(): Locale {
  const lang = useParams<{ lang?: string }>()?.lang;
  return isLocale(lang) ? lang : DEFAULT_LOCALE;
}

/** 404: tashrifchi tilida umumiy "sahifa topilmadi" va bosh sahifaga havola. */
export function NotFoundView() {
  const lang = useLocale();
  const labels = ERROR_LABELS[lang];
  return (
    <div className="section text-center">
      <p className="font-display text-7xl font-semibold tracking-tight text-accent-dark sm:text-8xl">
        404
      </p>
      <h1 className="section-title mt-4">{labels.notFoundTitle}</h1>
      <p className="section-subtitle mx-auto">{labels.notFoundText}</p>
      <Link href={`/${lang}`} className="btn-primary mt-8">
        {labels.home}
      </Link>
    </div>
  );
}

/** Render xatosi: sayt qobig'i (sarlavha, footer) joyida qoladi, o'rtada — xabar va qayta urinish. */
export function ErrorView({ retry }: { retry: () => void }) {
  const lang = useLocale();
  const labels = ERROR_LABELS[lang];
  return (
    <div role="alert" className="section text-center">
      <h1 className="section-title">{labels.errorTitle}</h1>
      <p className="section-subtitle mx-auto">{labels.errorText}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => retry()} className="btn-primary">
          {labels.retry}
        </button>
        {/* To'liq yuklash: xato holatidan aniq chiqish uchun */}
        <a href={`/${lang}`} className="btn border border-stone-mid/40">
          {labels.home}
        </a>
      </div>
    </div>
  );
}
