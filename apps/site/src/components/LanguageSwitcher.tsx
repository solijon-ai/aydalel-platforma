"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";

import { rememberLocale } from "@/lib/browser";
import { localizeUrl, type Locale } from "@/lib/i18n/locales";

import { DetailsMenu } from "./DetailsMenu";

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
  // So'rov satri (UTM, click ID) va #bo'lim til almashganda saqlanadi. Menyu ochilganda o'qiladi:
  // `useSearchParams` statik sahifalarni dinamikka aylantirardi, hash esa serverda umuman yo'q.
  const [suffix, setSuffix] = useState({ search: "", hash: "" });

  return (
    <DetailsMenu
      className="relative"
      summary={current}
      summaryLabel={`${label}: ${locales.find((l) => l.code === current)?.name ?? current}`}
      summaryClassName="inline-flex h-10 min-w-10 cursor-pointer list-none items-center justify-center rounded-md border border-white/20 px-2.5 text-sm font-medium uppercase text-white/85 transition hover:bg-white/10 hover:text-white [&::-webkit-details-marker]:hidden"
      onOpen={() => setSuffix({ search: window.location.search, hash: window.location.hash })}
    >
      <ul className="absolute right-0 z-50 mt-2 w-40 rounded-lg bg-surface p-1 text-sm text-stone-ink shadow-xl">
        {locales.map((locale) => (
          <li key={locale.code}>
            <a
              href={localizeUrl(pathname, locale.code, suffix.search, suffix.hash)}
              hrefLang={locale.code}
              lang={locale.code}
              aria-current={locale.code === current ? "true" : undefined}
              onClick={(event) => {
                rememberLocale(locale.code);
                // Menyu ochilgandan keyin manzil o'zgargan bo'lsa ham joriy qiymat ketadi
                event.currentTarget.href = localizeUrl(
                  pathname,
                  locale.code,
                  window.location.search,
                  window.location.hash,
                );
              }}
              className="block rounded px-3 py-2.5 hover:bg-stone-soft aria-[current=true]:font-semibold"
            >
              {locale.name}
            </a>
          </li>
        ))}
      </ul>
    </DetailsMenu>
  );
}
