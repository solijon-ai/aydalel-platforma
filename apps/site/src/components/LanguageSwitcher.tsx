"use client";

import { usePathname } from "next/navigation";

import { rememberLocale } from "@/lib/browser";
import { localizePath, type Locale } from "@/lib/i18n/locales";

export function LanguageSwitcher({
  current,
  locales,
  label,
}: {
  current: Locale;
  locales: { code: Locale; name: string }[];
  label: string;
}) {
  const pathname = usePathname() || `/${current}`;

  return (
    <details className="relative">
      <summary
        aria-label={label}
        className="cursor-pointer list-none rounded-md border border-white/20 px-3 py-1.5 text-sm uppercase"
      >
        {current}
      </summary>
      <ul className="absolute right-0 z-50 mt-2 w-40 rounded-lg bg-surface p-1 text-sm text-stone-ink shadow-xl">
        {locales.map((locale) => (
          <li key={locale.code}>
            <a
              href={localizePath(pathname, locale.code)}
              hrefLang={locale.code}
              lang={locale.code}
              aria-current={locale.code === current ? "true" : undefined}
              onClick={() => rememberLocale(locale.code)}
              className="block rounded px-3 py-2 hover:bg-stone-soft aria-[current=true]:font-semibold"
            >
              {locale.name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
