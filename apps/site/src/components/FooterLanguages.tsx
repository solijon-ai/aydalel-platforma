"use client";

import { usePathname } from "next/navigation";

import { rememberLocale } from "@/lib/browser";
import { localizeUrl, type Locale } from "@/lib/i18n/locales";

/**
 * Footerdagi til tanlash: ochiladigan menyu emas, oddiy havolalar qatori (sahifa pastida menyu
 * ekrandan chiqib ketmaydi). Joriy sahifaning o'sha tildagi manzili; so'rov satri (UTM) va
 * #bo'lim bosilgan paytdagi qiymat bilan saqlanadi.
 */
export function FooterLanguages({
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
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-x-1 gap-y-1">
        {locales.map((locale) => (
          <li key={locale.code}>
            <a
              href={localizeUrl(pathname, locale.code)}
              hrefLang={locale.code}
              lang={locale.code}
              aria-current={locale.code === current ? "true" : undefined}
              onClick={(event) => {
                rememberLocale(locale.code);
                event.currentTarget.href = localizeUrl(
                  pathname,
                  locale.code,
                  window.location.search,
                  window.location.hash,
                );
              }}
              className="block rounded-full px-3 py-1.5 text-white/65 transition hover:bg-white/10 hover:text-white aria-[current=true]:bg-white/10 aria-[current=true]:text-white"
            >
              {locale.name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
