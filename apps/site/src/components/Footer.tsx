import Link from "next/link";

import { telLink, type SiteSettings } from "@/lib/content";
import type { Dictionary } from "@/lib/i18n";
import { getLandings } from "@/lib/i18n/landings";
import type { Locale } from "@/lib/i18n/locales";
import { LANDING_CODES, landingPath } from "@/lib/landings";

export function Footer({
  lang,
  dict,
  name,
  settings,
}: {
  lang: Locale;
  dict: Dictionary;
  name: string;
  settings: SiteSettings;
}) {
  const year = new Date().getFullYear();
  const landings = getLandings(lang);
  return (
    <footer className="bg-ink pb-24 text-sm text-white/70 sm:pb-8" data-configurator-hide>
      <div className="mx-auto max-w-6xl overflow-hidden px-4 pt-16 sm:px-6 sm:pt-24">
        <p
          data-wordmark
          aria-hidden
          className="display whitespace-nowrap text-white/[0.09]"
          // Nom uzunligidan qat'i nazar bir qatorga sig'adi (harf o'rtacha ~0,72em keng)
          style={{
            fontSize: `min(13rem, calc((min(100vw, 72rem) - 3rem) / ${(name.length * 0.72).toFixed(2)}))`,
          }}
        >
          {name}
        </p>
      </div>
      <nav aria-label={dict.nav.products} className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {LANDING_CODES.map((code) => (
            <li key={code}>
              <Link href={`/${lang}${landingPath(code, lang)}`} className="hover:text-white">
                {landings[code].nav}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          © {year} {settings.legalName ?? name}. {dict.footer.rights}
        </p>
        <div className="flex flex-wrap gap-4">
          <Link href={`/${lang}/products`} className="hover:text-white">
            {dict.nav.products}
          </Link>
          {settings.phones[0] ? (
            <a href={telLink(settings.phones[0])} className="hover:text-white">
              {settings.phones[0]}
            </a>
          ) : null}
          <Link href={`/${lang}/privacy`} className="hover:text-white">
            {dict.footer.privacy}
          </Link>
        </div>
      </div>
    </footer>
  );
}
