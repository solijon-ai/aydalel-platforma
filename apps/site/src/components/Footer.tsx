import Link from "next/link";

import { telLink, type SiteSettings } from "@/lib/content";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";

import { BrandLogo } from "./BrandLogo";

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
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link
            href={`/${lang}`}
            className="flex items-center gap-2 font-semibold text-white hover:text-white/90"
          >
            <BrandLogo logoUrl={settings.logoUrl} />
            {name}
          </Link>
          <p>
            © {year} {settings.legalName ?? name}. {dict.footer.rights}
          </p>
        </div>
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
