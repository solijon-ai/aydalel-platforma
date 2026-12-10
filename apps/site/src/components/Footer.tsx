import Link from "next/link";

import { telLink, whatsappLink, type SiteSettings } from "@/lib/content";
import type { Dictionary } from "@/lib/i18n";
import { getLandings } from "@/lib/i18n/landings";
import type { Locale } from "@/lib/i18n/locales";
import { LANDING_CODES, landingPath } from "@/lib/landings";
import { navLinks } from "@/lib/nav";

/**
 * Footer: narx so'rash qatori → to'rt ustun (kompaniya, mahsulotlar, bo'limlar, aloqa) → katta nom
 * (bezak) → huquqlar. Kontaktlar panel sozlamalaridan; bo'sh maydon chiqmaydi.
 */
export function Footer({
  lang,
  dict,
  name,
  settings,
  modules,
}: {
  lang: Locale;
  dict: Dictionary;
  name: string;
  settings: SiteSettings;
  modules: string[];
}) {
  const year = new Date().getFullYear();
  const landings = getLandings(lang);
  const wa = whatsappLink(settings.whatsapp);
  const messengers = [
    wa ? { href: wa, label: "WhatsApp" } : null,
    settings.telegramUrl ? { href: settings.telegramUrl, label: "Telegram" } : null,
    settings.instagramUrl ? { href: settings.instagramUrl, label: "Instagram" } : null,
    settings.facebookUrl ? { href: settings.facebookUrl, label: "Facebook" } : null,
    settings.youtubeUrl ? { href: settings.youtubeUrl, label: "YouTube" } : null,
  ].filter((m): m is { href: string; label: string } => m !== null);
  const priceHref = modules.includes("stone_tools") ? `/${lang}#calculator` : `/${lang}#price-form`;
  const heading = "mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-white/45";
  const link = "transition hover:text-white";

  return (
    <footer className="bg-ink pb-24 text-sm text-white/70 sm:pb-8" data-configurator-hide>
      <div className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-20">
        {/* Narx so'rash qatori */}
        <div className="flex flex-col gap-6 rounded-3xl bg-white/[0.04] p-6 ring-1 ring-white/10 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <p className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              {dict.footer.ctaTitle}
            </p>
            <p className="mt-2 leading-relaxed">{dict.footer.ctaText}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href={priceHref} className="btn-primary">
              {dict.hero.ctaPrice}
            </a>
            {wa ? (
              <a
                href={wa}
                target="_blank"
                rel="noopener"
                className="btn border border-white/25 text-white hover:border-white/60"
              >
                {dict.hero.ctaWhatsapp}
              </a>
            ) : null}
          </div>
        </div>

        <div className="grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1.2fr] lg:gap-8">
          <div>
            <Link href={`/${lang}`} className="font-display text-xl font-semibold text-white">
              {name}
            </Link>
            <p className="mt-3 max-w-xs leading-relaxed">{dict.contacts.subtitle}</p>
            {messengers.length ? (
              <ul className="mt-5 flex flex-wrap gap-2">
                {messengers.map((m) => (
                  <li key={m.label}>
                    <a
                      href={m.href}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex rounded-full border border-white/15 px-3 py-1.5 text-xs font-medium text-white/80 transition hover:border-white/40 hover:text-white"
                    >
                      {m.label}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <nav aria-label={dict.nav.products}>
            <p className={heading}>{dict.nav.products}</p>
            <ul className="grid gap-2.5">
              {LANDING_CODES.map((code) => (
                <li key={code}>
                  <Link href={`/${lang}${landingPath(code, lang)}`} className={link}>
                    {landings[code].nav}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label={dict.footer.sections}>
            <p className={heading}>{dict.footer.sections}</p>
            <ul className="grid gap-2.5">
              {navLinks(lang, dict, modules).map((item) => (
                <li key={item.href}>
                  {item.route ? (
                    <Link href={item.href} className={link}>
                      {item.label}
                    </Link>
                  ) : (
                    <a href={item.href} className={link}>
                      {item.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <p className={heading}>{dict.nav.contacts}</p>
            <dl className="grid gap-3">
              {settings.phones.length ? (
                <div>
                  <dt className="sr-only">{dict.contacts.phones}</dt>
                  {settings.phones.map((phone) => (
                    <dd key={phone}>
                      <a
                        href={telLink(phone)}
                        className="font-display text-lg font-semibold text-white transition hover:text-accent-light"
                      >
                        {phone}
                      </a>
                    </dd>
                  ))}
                </div>
              ) : null}
              {settings.email ? (
                <div>
                  <dt className="sr-only">{dict.contacts.email}</dt>
                  <dd>
                    <a href={`mailto:${settings.email}`} className={link}>
                      {settings.email}
                    </a>
                  </dd>
                </div>
              ) : null}
              {settings.address ? (
                <div>
                  <dt className="sr-only">{dict.contacts.address}</dt>
                  <dd className="leading-relaxed">{settings.address}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-white/45">{dict.contacts.hours}</dt>
                <dd>{settings.hours ?? dict.contacts.always}</dd>
              </div>
            </dl>
            <a
              href={`/${lang}#contacts`}
              className="mt-4 inline-block text-accent-light transition hover:text-white"
            >
              {dict.contacts.formTitle} →
            </a>
          </div>
        </div>
      </div>

      {/* Katta nom — faqat bezak */}
      <div className="mx-auto max-w-6xl overflow-hidden px-4 sm:px-6">
        <p
          data-wordmark
          aria-hidden
          className="display whitespace-nowrap text-white/[0.07]"
          // Nom uzunligidan qat'i nazar bir qatorga sig'adi (harf o'rtacha ~0,72em keng)
          style={{
            fontSize: `min(13rem, calc((min(100vw, 72rem) - 3rem) / ${(name.length * 0.72).toFixed(2)}))`,
          }}
        >
          {name}
        </p>
      </div>

      <div className="mx-auto flex max-w-6xl flex-col gap-3 border-t border-white/10 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          © {year} {settings.legalName ?? name}. {dict.footer.rights}
        </p>
        <Link href={`/${lang}/privacy`} className={link}>
          {dict.footer.privacy}
        </Link>
      </div>
    </footer>
  );
}
