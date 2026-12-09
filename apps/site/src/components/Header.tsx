import Link from "next/link";

import type { Dictionary } from "@/lib/i18n";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/lib/i18n/locales";

import { DetailsMenu } from "./DetailsMenu";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ThemeToggle } from "./ThemeToggle";
import { SmartImage } from "./SmartImage";

export function Header({
  lang,
  dict,
  name,
  logoUrl,
  modules,
}: {
  lang: Locale;
  dict: Dictionary;
  name: string;
  logoUrl?: string;
  modules: string[];
}) {
  // Katalog — alohida sahifa (Next <Link>); qolganlari bosh sahifa bo'limlariga havola
  const links: { href: string; label: string; route?: boolean }[] = [
    { href: `/${lang}/products`, label: dict.nav.products, route: true },
    ...(modules.includes("stone_tools")
      ? [{ href: `/${lang}#calculator`, label: dict.nav.calculator }]
      : []),
    ...(modules.includes("export") ? [{ href: `/${lang}#export`, label: dict.nav.export }] : []),
    ...(modules.includes("partners")
      ? [{ href: `/${lang}#partners`, label: dict.nav.partners }]
      : []),
    { href: `/${lang}#faq`, label: dict.nav.faq },
    { href: `/${lang}#contacts`, label: dict.nav.contacts },
  ];
  const locales = LOCALES.map((code) => ({ code, name: LOCALE_NAMES[code] }));

  // Telefonda backdrop-blur yo'q: o'zgaruvchan film ustida har kadrda xiralashtirish — qimmat
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-graphite text-white lg:bg-graphite/95 lg:backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href={`/${lang}`} className="flex min-w-0 items-center gap-2 font-bold">
          {logoUrl ? (
            // Optimizator orqali: yuklangan fayl katta bo'lsa ham sarlavhaga kichik WebP/AVIF
            <span className="relative h-10 w-14 shrink-0">
              <SmartImage src={logoUrl} alt="" sizes="56px" priority fit="contain" />
            </span>
          ) : (
            <span aria-hidden className="granite size-8 rounded" />
          )}
          <span className="truncate">{name}</span>
        </Link>
        <nav aria-label={dict.nav.menu} className="hidden items-center gap-5 text-sm lg:flex">
          {links.map((link) => {
            const className = "text-white/80 hover:text-white";
            return link.route ? (
              <Link key={link.href} href={link.href} className={className}>
                {link.label}
              </Link>
            ) : (
              <a key={link.href} href={link.href} className={className}>
                {link.label}
              </a>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle labels={dict.theme} />
          <LanguageSwitcher current={lang} locales={locales} label={dict.nav.language} />
          {/* Mobil menyu: havola tanlanganda, tashqariga bosilganda va Escape bilan yopiladi */}
          <DetailsMenu
            className="relative lg:hidden"
            summary={dict.nav.menu}
            summaryClassName="flex h-10 cursor-pointer list-none items-center rounded-md border border-white/20 px-3 text-sm [&::-webkit-details-marker]:hidden"
          >
            <nav
              aria-label={dict.nav.menu}
              className="absolute right-0 mt-2 flex w-56 flex-col rounded-lg bg-surface p-2 text-stone-ink shadow-xl ring-1 ring-black/5"
            >
              {links.map((link) => {
                const className = "rounded px-3 py-2.5 hover:bg-stone-soft";
                return link.route ? (
                  <Link key={link.href} href={link.href} className={className}>
                    {link.label}
                  </Link>
                ) : (
                  <a key={link.href} href={link.href} className={className}>
                    {link.label}
                  </a>
                );
              })}
            </nav>
          </DetailsMenu>
        </div>
      </div>
    </header>
  );
}
