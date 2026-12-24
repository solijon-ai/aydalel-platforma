import Link from "next/link";

import type { Dictionary } from "@/lib/i18n";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/lib/i18n/locales";
import { navLinks } from "@/lib/nav";

import { DetailsMenu } from "./DetailsMenu";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ThemeToggle } from "./ThemeToggle";
import { SmartImage } from "./SmartImage";
import { TelegramBotLink, TelegramIcon } from "./TelegramBotLink";

export function Header({
  lang,
  dict,
  name,
  logoUrl,
  modules,
  clientBot = null,
}: {
  lang: Locale;
  dict: Dictionary;
  name: string;
  logoUrl?: string;
  modules: string[];
  /** Mijozlar boti nomi: bo'lsa — "Telegram bot" tugmasi (saytdan botga yo'naltirish). */
  clientBot?: string | null;
}) {
  const links = navLinks(lang, dict, modules);
  const locales = LOCALES.map((code) => ({ code, name: LOCALE_NAMES[code] }));

  // Telefonda backdrop-blur yo'q: o'zgaruvchan film ustida har kadrda xiralashtirish — qimmat
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-graphite text-white lg:bg-graphite/95 lg:backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-3 sm:gap-4 sm:px-6">
        <Link
          href={`/${lang}`}
          className="flex min-w-0 items-center gap-2 text-[15px] font-bold sm:text-base"
        >
          {logoUrl ? (
            // Optimizator orqali: yuklangan fayl katta bo'lsa ham sarlavhaga kichik WebP/AVIF
            <span className="relative h-10 w-14 shrink-0">
              <SmartImage src={logoUrl} alt="" sizes="56px" priority fit="contain" />
            </span>
          ) : (
            <span aria-hidden className="granite size-8 shrink-0 rounded" />
          )}
          <span className="truncate">{name}</span>
        </Link>
        <nav
          aria-label={dict.nav.menu}
          className="hidden items-center gap-4 text-sm whitespace-nowrap lg:flex xl:gap-6"
        >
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
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {clientBot ? (
            <TelegramBotLink
              username={clientBot}
              title={dict.nav.telegramBotHint}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#16679a] px-3 text-sm font-semibold text-white transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:px-4"
            >
              <TelegramIcon />
              <span className="sr-only sm:not-sr-only">{dict.nav.telegramBot}</span>
            </TelegramBotLink>
          ) : null}
          <ThemeToggle labels={dict.theme} />
          <LanguageSwitcher current={lang} locales={locales} label={dict.nav.language} />
          {/* Mobil menyu: havola tanlanganda, tashqariga bosilganda va Escape bilan yopiladi */}
          <DetailsMenu
            className="group relative lg:hidden"
            summaryLabel={dict.nav.menu}
            // Uch chiziq (yopiq) ↔ X (ochiq): `details[open]` holatidan, JS'siz ham
            summary={
              <svg
                viewBox="0 0 24 24"
                aria-hidden
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
              >
                <path d="M4 7h16M4 12h16M4 17h16" className="group-open:hidden" />
                <path d="M6 6l12 12M18 6 6 18" className="hidden group-open:block" />
              </svg>
            }
            summaryClassName="inline-flex size-10 cursor-pointer list-none items-center justify-center rounded-md border border-white/20 text-white/85 transition hover:bg-white/10 hover:text-white group-open:bg-white/10 [&::-webkit-details-marker]:hidden"
          >
            <nav
              aria-label={dict.nav.menu}
              className="absolute right-0 mt-2 flex w-[min(16rem,calc(100vw-1.5rem))] flex-col rounded-xl bg-surface p-2 text-stone-ink shadow-xl ring-1 ring-black/5"
            >
              {links.map((link) => {
                const className = "rounded-lg px-3 py-3 font-medium hover:bg-stone-soft";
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
