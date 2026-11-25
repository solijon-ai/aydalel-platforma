import Link from "next/link";

import { telLink, type SiteSettings } from "@/lib/content";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";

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
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          © {year} {settings.legalName ?? name}. {dict.footer.rights}
        </p>
        <div className="flex flex-wrap gap-4">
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
