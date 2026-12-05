import Link from "next/link";
import type { ReactNode } from "react";

import type { Product, SiteProfile } from "@/lib/api";
import { heroBlock, projectsBlock, type SiteSettings } from "@/lib/content";
import { footerCategories, footerPhones, footerSocials } from "@/lib/footer";
import type { Dictionary } from "@/lib/i18n";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/lib/i18n/locales";
import { hasModule } from "@/lib/site";
import { MY_HOME_ANCHOR } from "@/lib/siteDefaults";
import { yardOptions } from "@/lib/yardOptions";

import { BrandLogo } from "./BrandLogo";
import { FooterLanguages } from "./FooterLanguages";
import { ResetConsentButton } from "./ResetConsentButton";

interface NavItem {
  href: string;
  label: string;
  /** Alohida sahifa (Next <Link>); aks holda bosh sahifa bo'limiga oddiy havola. */
  route?: boolean;
}

const linkClass =
  "rounded-sm text-white/65 transition hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light";

function NavLink({ item }: { item: NavItem }) {
  return item.route ? (
    <Link href={item.href} className={linkClass}>
      {item.label}
    </Link>
  ) : (
    <a href={item.href} className={linkClass}>
      {item.label}
    </a>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-light">
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function LinkList({ items }: { items: NavItem[] }) {
  return (
    <ul className="grid gap-2.5">
      {items.map((item) => (
        <li key={item.href}>
          <NavLink item={item} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Sayt pastki qismi: brend va qisqa tavsif, ustunlar (mahsulot kategoriyalari, kompaniya
 * bo'limlari, mijozlarga, aloqa), til tanlash, maxfiylik va cookie sozlamalari, yuqoriga qaytish.
 * Aloqa ma'lumotlari faqat kompaniya sozlamasidan (API) — bo'sh maydon ko'rsatilmaydi; o'chirilgan
 * modul bo'limiga havola chiqmaydi.
 */
export function Footer({
  lang,
  dict,
  name,
  settings,
  profile,
  catalog,
}: {
  lang: Locale;
  dict: Dictionary;
  name: string;
  settings: SiteSettings;
  profile: SiteProfile | null;
  catalog: Product[];
}) {
  const year = new Date().getFullYear();
  const home = `/${lang}`;
  const content = profile?.content ?? {};
  const tagline = heroBlock(content, lang, dict).subtitle.trim();
  const categories = footerCategories(catalog, dict);
  const phones = footerPhones(settings);
  const socials = footerSocials(settings);
  const hasProjects = projectsBlock(content, lang, dict, settings.projects).items.length > 0;
  const hasYard = yardOptions(catalog, profile?.currency ?? "USD").pavers.length > 0;

  const products: NavItem[] = [
    ...categories.map((c) => ({
      href: `${home}/products#${c.anchor}`,
      label: c.label,
      route: true,
    })),
    { href: `${home}/products`, label: dict.products.all, route: true },
  ];
  const company: NavItem[] = [
    { href: `${home}#story`, label: dict.story.eyebrow },
    ...(hasProjects ? [{ href: `${home}#projects`, label: dict.nav.projects }] : []),
    ...(hasModule(profile, "modular_houses")
      ? [{ href: `${home}#houses`, label: dict.nav.houses }]
      : []),
    ...(hasModule(profile, "export") ? [{ href: `${home}#export`, label: dict.nav.export }] : []),
    ...(hasModule(profile, "partners")
      ? [{ href: `${home}#partners`, label: dict.nav.partners }]
      : []),
    { href: `${home}#faq`, label: dict.nav.faq },
  ];
  const customers: NavItem[] = [
    { href: `${home}#calculator`, label: dict.nav.calculator },
    ...(hasYard ? [{ href: `${home}#${MY_HOME_ANCHOR}`, label: dict.obyekt.myHome }] : []),
    ...(hasModule(profile, "furniture")
      ? [{ href: `${home}/mebel`, label: dict.obyekt.myFurniture, route: true }]
      : []),
    { href: `${home}#price-form`, label: dict.contacts.formTitle },
    ...(hasModule(profile, "export")
      ? [{ href: `${home}#export`, label: dict.export.sample }]
      : []),
  ];
  const address = settings.address?.trim();
  const hours = settings.hours?.trim();
  const email = settings.email?.trim();
  const hasContacts = Boolean(phones.length || email || address || hours);

  return (
    <footer className="bg-ink pb-24 text-sm text-white/70 sm:pb-8" data-configurator-hide>
      <div className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 sm:pt-20">
        <div
          className={`grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:gap-10 ${
            hasContacts
              ? "lg:grid-cols-[minmax(0,1.35fr)_repeat(4,minmax(0,1fr))]"
              : "lg:grid-cols-[minmax(0,1.35fr)_repeat(3,minmax(0,1fr))]"
          }`}
        >
          <div className="col-span-2 max-w-sm sm:col-span-3 lg:col-span-1">
            <Link
              href={home}
              className="inline-flex items-center gap-2 text-base font-semibold text-white hover:text-white/90"
            >
              <BrandLogo logoUrl={settings.logoUrl} />
              {name}
            </Link>
            {tagline ? <p className="mt-4 leading-relaxed text-white/60">{tagline}</p> : null}
            {socials.length ? (
              <ul className="mt-6 flex flex-wrap gap-2" aria-label={dict.contacts.messengers}>
                {socials.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white/80 transition hover:border-accent-light hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <nav aria-label={dict.nav.products}>
            <Column title={dict.nav.products}>
              <LinkList items={products} />
            </Column>
          </nav>
          <nav aria-label={dict.footer.company}>
            <Column title={dict.footer.company}>
              <LinkList items={company} />
            </Column>
          </nav>
          <nav aria-label={dict.footer.customers}>
            <Column title={dict.footer.customers}>
              <LinkList items={customers} />
            </Column>
          </nav>
          {hasContacts ? (
            <div className="col-span-2 sm:col-span-1">
              <Column title={dict.nav.contacts}>
                <address className="grid gap-4 not-italic">
                  {phones.length ? (
                    <div>
                      <p className="sr-only">{dict.contacts.phones}</p>
                      <ul className="grid gap-1.5">
                        {phones.map((phone) => (
                          <li key={phone.href}>
                            <a
                              href={phone.href}
                              className={`${linkClass} whitespace-nowrap font-medium text-white`}
                            >
                              {phone.label}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {email ? (
                    <a href={`mailto:${email}`} className={`${linkClass} break-all`}>
                      {email}
                    </a>
                  ) : null}
                  {address ? (
                    <div>
                      <p className="text-xs text-white/45">{dict.contacts.address}</p>
                      <p className="mt-0.5 text-white/70">{address}</p>
                    </div>
                  ) : null}
                  {hours ? (
                    <div>
                      <p className="text-xs text-white/45">{dict.contacts.hours}</p>
                      <p className="mt-0.5 text-white/70">{hours}</p>
                    </div>
                  ) : null}
                </address>
              </Column>
            </div>
          ) : null}
        </div>

        {/* Katta nom — sahifa oxiridagi bezak (bir qatorga sig'adi) */}
        <p
          data-wordmark
          aria-hidden
          className="display mt-16 whitespace-nowrap text-white/[0.07] sm:mt-20"
          style={{
            fontSize: `min(11rem, calc((min(100vw, 72rem) - 3rem) / ${(name.length * 0.72).toFixed(2)}))`,
          }}
        >
          {name}
        </p>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <p className="text-white/55">
            © {year} {settings.legalName ?? name}. {dict.footer.rights}
          </p>
          <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
            <FooterLanguages
              current={lang}
              label={dict.nav.language}
              locales={LOCALES.map((code) => ({ code, name: LOCALE_NAMES[code] }))}
            />
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link href={`${home}/privacy`} className={linkClass}>
                {dict.footer.privacy}
              </Link>
              <ResetConsentButton
                label={dict.footer.cookies}
                className={`${linkClass} cursor-pointer`}
              />
              <a href="#main" className={`${linkClass} inline-flex items-center gap-1.5`}>
                {dict.footer.backToTop}
                <span aria-hidden>↑</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
